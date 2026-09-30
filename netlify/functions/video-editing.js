const capabilityRegistry = require('./ai-lib/capability-registry');
const { safety } = require('./_safety-cjs');
const { json, parseBody, authorize, methodGuard } = require('./ai-lib/http');

const OP_TYPES = new Set(['trim', 'resize', 'textOverlay', 'logoOverlay', 'volume', 'speed']);
const RATIOS = new Set(['16:9', '9:16', '1:1', '4:3', 'source']);
const FITS = new Set(['contain', 'cover']);
const POSITIONS = new Set(['top', 'center', 'bottom']);

function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }

function cleanOperation(raw) {
  const type = String(raw?.type || '').trim();
  if (!OP_TYPES.has(type)) throw Object.assign(new Error(`Unsupported operation type: ${type || '(missing)'}`), { statusCode: 422 });
  const op = { type };
  if (type === 'trim') {
    op.start = Math.max(0, num(raw.start, 0));
    if (raw.end !== undefined && raw.end !== null && raw.end !== '') op.end = Math.max(op.start, num(raw.end, op.start));
  } else if (type === 'resize') {
    op.ratio = RATIOS.has(raw.ratio) ? raw.ratio : 'source';
    op.fit = FITS.has(raw.fit) ? raw.fit : 'contain';
  } else if (type === 'textOverlay') {
    op.text = String(raw.text || '').slice(0, 200);
    if (!op.text.trim()) throw Object.assign(new Error('textOverlay requires non-empty text.'), { statusCode: 422 });
    op.position = POSITIONS.has(raw.position) ? raw.position : 'bottom';
  } else if (type === 'logoOverlay') {
    if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(raw.imageData || '')) throw Object.assign(new Error('logoOverlay requires an image data URL.'), { statusCode: 422 });
    if (String(raw.imageData).length > 6_000_000) throw Object.assign(new Error('Logo image is too large.'), { statusCode: 413 });
    op.imageData = raw.imageData;
  } else if (type === 'volume') {
    op.level = Math.max(0, Math.min(4, num(raw.level, 1)));
  } else if (type === 'speed') {
    op.rate = Math.max(0.25, Math.min(4, num(raw.rate, 1)));
  }
  return op;
}

function videoError(data, status) { return data?.error?.message || data?.error || data?.detail || data?.message || `Video engine HTTP ${status}`; }
function validProvider(v) { const p = String(v || '').trim().toLowerCase(); return ['aethex', 'custom'].includes(p) ? p : null; }
function providerOrder(runtimeMedia = {}) {
  const requested = [validProvider(process.env.AETHEX_VIDEO_PROVIDER), ...String(process.env.AETHEX_VIDEO_FALLBACKS || '').split(',').map(validProvider)].filter(Boolean);
  const auto = [];
  if (runtimeMedia.aethexVideoBaseUrl || process.env.AETHEX_VIDEO_BASE_URL) auto.push('aethex');
  if (runtimeMedia.customVideoBaseUrl || process.env.CUSTOM_VIDEO_BASE_URL) auto.push('custom');
  return [...new Set([...requested, ...auto, 'aethex'])];
}

function timeoutFetch(url, options = {}, ms = 55000) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

async function callEngine(provider, { sourceUrl, sourceData, clipUrls, operations, outputFormat, runtimeMedia = {}, runtimeSecrets = {} }) {
  const baseEnv = provider === 'custom' ? 'CUSTOM_VIDEO_BASE_URL' : 'AETHEX_VIDEO_BASE_URL';
  const keyEnv = provider === 'custom' ? 'CUSTOM_VIDEO_API_KEY' : 'AETHEX_VIDEO_API_KEY';
  const runtimeBase = provider === 'custom' ? runtimeMedia.customVideoBaseUrl : runtimeMedia.aethexVideoBaseUrl;
  const base = String(runtimeBase || process.env[baseEnv] || '').replace(/\/$/, '');
  if (!base) throw Object.assign(new Error(`${provider === 'custom' ? 'Custom' : 'Aethex self-hosted'} video engine is not configured.`), { code: 'PROVIDER_NOT_CONFIGURED' });
  const headers = { 'content-type': 'application/json' };
  const runtimeKey = provider === 'custom' ? runtimeSecrets.CUSTOM_VIDEO_API_KEY : runtimeSecrets.AETHEX_VIDEO_API_KEY;
  if (runtimeKey || process.env[keyEnv]) headers.authorization = `Bearer ${runtimeKey || process.env[keyEnv]}`;
  const r = await timeoutFetch(`${base}/v1/video/edit`, {
    method: 'POST', headers,
    body: JSON.stringify({ sourceUrl, sourceData, clipUrls, operations, outputFormat }),
  }, 50000);
  const raw = await r.text(); let d = {}; try { d = JSON.parse(raw); } catch {}
  if (!r.ok) throw new Error(videoError(d, r.status));
  if (!d.dataUrl) throw new Error('Video engine returned no result.');
  return { dataUrl: d.dataUrl, mime: d.mime || 'video/mp4', bytes: d.bytes || null, operationsApplied: d.operationsApplied || operations.map(o => o.type), provider };
}

exports.handler = async (event) => {
  const safetyState = await safety('ai');
  if (!safetyState.allowed) return json(503, { ok: false, code: 'AETHEX_SAFETY_STOP', error: `AethexFlow AI is ${safetyState.state}. Video editing is disabled.`, safety: safetyState });
  const guard = methodGuard(event, ['POST']); if (guard) return guard;
  const auth = authorize(event, ['ai']); if (!auth.ok) return json(auth.statusCode, { ok: false, error: auth.message });

  try {
    await capabilityRegistry.initialize(event);
    let ownerRuntime={};try{ownerRuntime=await import('./_owner-runtime-config.mjs').then(m=>m.getOwnerRuntimeConfig())}catch{};const runtimeMedia=ownerRuntime?.media||{};if(runtimeMedia.videoTools===false)return json(503,{ok:false,error:'Video tools are disabled by the owner.'});
    let runtimeSecrets={};try{runtimeSecrets=await import('./_owner-secret-vault.mjs').then(m=>m.getRuntimeSecrets(['AETHEX_VIDEO_API_KEY','CUSTOM_VIDEO_API_KEY']))}catch{};
    const body = parseBody(event);
    const sourceUrl = body.sourceUrl ? String(body.sourceUrl).slice(0, 2000) : undefined;
    const sourceData = body.sourceData ? String(body.sourceData) : undefined;
    const clipUrls = Array.isArray(body.clipUrls) ? body.clipUrls.map(u => String(u).slice(0, 2000)).slice(0, 12) : undefined;
    if (!sourceUrl && !sourceData && !(clipUrls && clipUrls.length > 1)) {
      return json(400, { ok: false, error: 'Provide sourceUrl, sourceData, or two or more clipUrls to concatenate.' });
    }
    if (sourceData && sourceData.length > 5_500_000) {
      return json(413, { ok: false, error: 'Inline video data is too large for the public server route. Use the browser-local export or pass a hosted sourceUrl.' });
    }
    const operations = Array.isArray(body.operations) ? body.operations.map(cleanOperation) : [];
    const outputFormat = body.outputFormat === 'mp4' ? 'mp4' : 'mp4';

    const errors = [];
    const capability='video.edit';
    const selected=await capabilityRegistry.route(capability,providerOrder(runtimeMedia).map(p=>'video:'+p),{AETHEX_VIDEO_BASE_URL:runtimeMedia.aethexVideoBaseUrl||process.env.AETHEX_VIDEO_BASE_URL,CUSTOM_VIDEO_BASE_URL:runtimeMedia.customVideoBaseUrl||process.env.CUSTOM_VIDEO_BASE_URL});
    for (const adapterId of selected) {
      const provider=adapterId.split(':')[1], started=Date.now();
      try {
        const out = await callEngine(provider, { sourceUrl, sourceData, clipUrls, operations, outputFormat, runtimeMedia, runtimeSecrets });
        if (typeof out.dataUrl === 'string' && out.dataUrl.length > 5_500_000) throw Object.assign(new Error('Rendered MP4 is too large for this public response path. Use Local Export.'), { statusCode: 413 });
        await capabilityRegistry.observe(adapterId,capability,{ok:true,latencyMs:Date.now()-started});
        return json(200, { ok: true, ...out, engine: 'Aethex Video Engine' });
      } catch (e) {
        await capabilityRegistry.observe(adapterId,capability,{ok:false,latencyMs:Date.now()-started});
        errors.push({ provider, error: String(e?.message || e) });
        if (e?.name === 'AbortError') errors[errors.length - 1].error = 'Video backend timed out.';
      }
    }
    return json(503, { ok: false, code: 'VIDEO_ENGINE_UNAVAILABLE', error: 'No configured video backend completed the request.', engine: 'Aethex Video Engine', attempts: errors });
  } catch (e) {
    console.error('Video editing error:', e?.message || e);
    return json(e?.statusCode || (e?.name === 'AbortError' ? 504 : 500), { ok: false, error: e?.name === 'AbortError' ? 'Video editing timed out.' : (e.message || 'Video editing failed.') });
  }
};
