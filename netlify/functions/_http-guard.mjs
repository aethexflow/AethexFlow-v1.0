import crypto from 'node:crypto';
import { captureError, logEvent, requestMeta } from './_observability.mjs';

const buckets = new Map();
const DEFAULT_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const DEFAULT_HEADERS = 'Content-Type, Authorization, X-Aethex-Signature, X-Aethex-Timestamp, X-Aethex-Companion-Id, X-Requested-With';

function env(name, fallback = ''){ return process.env[name] || fallback; }

function publicOrigins(){
  const raw = [
    env('AETHEX_PUBLIC_SITE_URL'),
    'https://aethexflow.online',
    ...(env('AETHEX_ALLOWED_ORIGINS') || '').split(','),
  ].map(x=>String(x||'').trim().replace(/\/$/, '')).filter(Boolean);
  return [...new Set(raw)];
}

function isAllowedLocal(origin){
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin || '');
}

export function resolveAllowedOrigin(req){
  const origin = req?.headers?.get?.('origin') || '';
  if(!origin) return publicOrigins()[0] || 'https://aethexflow.online';
  const clean = String(origin).replace(/\/$/, '');
  if(publicOrigins().includes(clean)) return clean;
  if(env('NODE_ENV') !== 'production' && isAllowedLocal(clean)) return clean;
  return publicOrigins()[0] || 'https://aethexflow.online';
}

export function corsHeaders(req, extra = {}){
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': DEFAULT_HEADERS,
    'Access-Control-Allow-Methods': DEFAULT_METHODS,
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': extra['Cache-Control'] || extra['cache-control'] || 'no-store',
    ...extra,
  };
}

export function preflightResponse(req){
  if(req?.method !== 'OPTIONS') return null;
  return new Response('', { status: 204, headers: corsHeaders(req) });
}

export function withCors(req, response, extra = {}){
  const headers = new Headers(response.headers || {});
  for(const [key, value] of Object.entries(corsHeaders(req, extra))) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function jsonResponse(req, status, body, extra = {}){
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(req, { 'content-type': 'application/json; charset=utf-8', ...extra }),
  });
}

function clientIp(req){
  return req?.headers?.get?.('x-nf-client-connection-ip')
    || req?.headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim()
    || req?.headers?.get?.('client-ip')
    || 'unknown';
}

async function upstashCommand(command){
  const base = env('UPSTASH_REDIS_REST_URL').replace(/\/$/, '');
  const token = env('UPSTASH_REDIS_REST_TOKEN');
  if(!base || !token) return null;
  const res = await fetch(base, {
    method: 'POST',
    headers: { 'authorization': `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(1500),
  });
  if(!res.ok) throw new Error(`Upstash rate limit command failed: ${res.status}`);
  return res.json();
}

export async function enforceRateLimit(req, options = {}){
  const limit = Number(options.limit || env('AETHEX_RATE_LIMIT_REQUESTS', '80'));
  const windowSeconds = Number(options.windowSeconds || env('AETHEX_RATE_LIMIT_WINDOW_SECONDS', '60'));
  const bucket = String(options.bucket || new URL(req.url).pathname).replace(/[^a-z0-9:_-]/gi, '-').slice(0,80);
  const key = `rl:${bucket}:${clientIp(req)}`;
  const resetAt = Date.now() + windowSeconds * 1000;

  try{
    if(env('UPSTASH_REDIS_REST_URL') && env('UPSTASH_REDIS_REST_TOKEN')){
      const inc = await upstashCommand(['INCR', key]);
      const count = Number(inc?.result || 0);
      if(count === 1) await upstashCommand(['EXPIRE', key, String(windowSeconds)]);
      if(count > limit){
        const err = new Error('Too many requests. Please wait and retry.');
        err.statusCode = 429;
        err.rateHeaders = { 'Retry-After': String(windowSeconds), 'X-RateLimit-Limit': String(limit), 'X-RateLimit-Remaining': '0' };
        throw err;
      }
      return { 'X-RateLimit-Limit': String(limit), 'X-RateLimit-Remaining': String(Math.max(0, limit - count)) };
    }
  }catch(error){
    if(error?.statusCode === 429) throw error;
    logEvent('warn', 'Remote rate limit unavailable; using in-memory fallback', { error: error?.message });
  }

  const current = buckets.get(key);
  const state = current && current.resetAt > Date.now() ? current : { count: 0, resetAt };
  state.count += 1;
  buckets.set(key, state);
  if(state.count > limit){
    const retry = Math.max(1, Math.ceil((state.resetAt - Date.now()) / 1000));
    const err = new Error('Too many requests. Please wait and retry.');
    err.statusCode = 429;
    err.rateHeaders = { 'Retry-After': String(retry), 'X-RateLimit-Limit': String(limit), 'X-RateLimit-Remaining': '0' };
    throw err;
  }
  return {
    'X-RateLimit-Limit': String(limit),
    'X-RateLimit-Remaining': String(Math.max(0, limit - state.count)),
  };
}

export async function guarded(req, handler, options = {}){
  const preflight = preflightResponse(req);
  if(preflight) return preflight;
  let rateHeaders = {};
  try{
    rateHeaders = await enforceRateLimit(req, options.rateLimit || options);
    const response = await handler(req, { rateHeaders });
    return withCors(req, response, rateHeaders);
  }catch(error){
    captureError(error, { ...requestMeta(req), guard: options.bucket || options?.rateLimit?.bucket || 'api' });
    return jsonResponse(req, error?.statusCode || error?.status || 500, { ok:false, error:error?.message || 'Request failed.' }, error?.rateHeaders || rateHeaders);
  }
}

export function verifyHmacSignature({ secret, body, signature, timestamp, toleranceSeconds = 300 }){
  if(!secret){
    const err = new Error('Webhook signing secret is not configured.');
    err.statusCode = 503;
    throw err;
  }
  const ts = Number(timestamp || 0);
  if(!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > toleranceSeconds){
    const err = new Error('Invalid or expired request timestamp.');
    err.statusCode = 401;
    throw err;
  }
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  const provided = String(signature || '').replace(/^sha256=/i, '');
  const ok = provided.length === expected.length && crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if(!ok){
    const err = new Error('Invalid request signature.');
    err.statusCode = 401;
    throw err;
  }
  return true;
}
