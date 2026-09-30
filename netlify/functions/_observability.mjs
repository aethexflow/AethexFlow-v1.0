const DEFAULT_LEVEL = (process.env.AETHEX_LOG_LEVEL || process.env.LOG_LEVEL || 'info').toLowerCase();
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function redacted(value){
  if(value == null) return value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text
    .replace(/sk-[A-Za-z0-9_\-]{12,}/g, 'sk-…redacted')
    .replace(/hf_[A-Za-z0-9_\-]{12,}/g, 'hf_…redacted')
    .replace(/AIza[0-9A-Za-z_\-]{20,}/g, 'AIza…redacted')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer …redacted')
    .slice(0, 6000);
}

export function requestMeta(req){
  const u = new URL(req?.url || 'https://aethexflow.local/');
  return {
    method: req?.method || '',
    path: u.pathname,
    origin: req?.headers?.get?.('origin') || '',
    requestId: req?.headers?.get?.('x-nf-request-id') || req?.headers?.get?.('x-request-id') || '',
  };
}

export function logEvent(level, message, meta = {}){
  const wanted = LEVELS[DEFAULT_LEVEL] || LEVELS.info;
  const actual = LEVELS[level] || LEVELS.info;
  if(actual < wanted) return;
  const entry = {
    ts: new Date().toISOString(),
    service: 'aethexflow-netlify',
    level,
    message,
    ...meta,
  };
  const line = redacted(entry);
  if(level === 'error') console.error(line);
  else if(level === 'warn') console.warn(line);
  else console.log(line);
}

export function captureError(error, context = {}){
  const err = {
    name: error?.name || 'Error',
    message: error?.message || String(error || 'Unknown error'),
    statusCode: error?.statusCode || error?.status || null,
    stack: process.env.NODE_ENV === 'production' ? undefined : String(error?.stack || '').slice(0, 3000),
  };
  logEvent('error', 'Unhandled API error', { ...context, error: err });
}

process.on?.('unhandledRejection', (reason)=>captureError(reason, { processEvent: 'unhandledRejection' }));
process.on?.('uncaughtException', (error)=>captureError(error, { processEvent: 'uncaughtException' }));
