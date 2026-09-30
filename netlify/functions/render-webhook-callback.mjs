import { getStore } from '@netlify/blobs';
import { guarded, jsonResponse, verifyHmacSignature } from './_http-guard.mjs';
import { logEvent } from './_observability.mjs';

const STORE = 'aethex-render-jobs-v1';
const CALLBACK_SECRET = process.env.AETHEX_RENDER_CALLBACK_SECRET || process.env.AETHEX_LOCAL_COMPANION_KEY || '';
function store(){ return getStore({ name: STORE, consistency: 'strong' }); }
function now(){ return new Date().toISOString(); }

async function callback(req){
  if(req.method !== 'POST') return jsonResponse(req, 405, { ok:false, error:'Method not allowed.' });
  const raw = await req.text();
  const auth = req.headers.get('authorization') || '';
  if(CALLBACK_SECRET && auth !== `Bearer ${CALLBACK_SECRET}`){
    verifyHmacSignature({
      secret: CALLBACK_SECRET,
      body: raw,
      signature: req.headers.get('x-aethex-signature'),
      timestamp: req.headers.get('x-aethex-timestamp'),
    });
  }
  const body = JSON.parse(raw || '{}');
  const id = String(body.aethexJobId || body.jobId || body.id || '');
  if(!id) return jsonResponse(req, 400, { ok:false, error:'aethexJobId/jobId required.' });
  const existing = await store().get(id, { type:'json' }) || { id, createdAt: now() };
  const status = String(body.status || (body.error ? 'failed' : 'completed')).toLowerCase();
  const updated = {
    ...existing,
    queueJobId: body.queueJobId || existing.queueJobId || null,
    status,
    progress: typeof body.progress === 'number' ? body.progress : (status === 'completed' ? 100 : existing.progress || 0),
    stage: body.stage || status,
    result: body.result || existing.result || null,
    error: body.error || existing.error || null,
    updatedAt: now(),
  };
  await store().setJSON(id, updated);
  logEvent(status === 'failed' ? 'error' : 'info', 'Render callback received', { jobId:id, status });
  return jsonResponse(req, 200, { ok:true, jobId:id, status:updated.status });
}

export default async function handler(req){
  return guarded(req, callback, { bucket:'render-callback', limit:120, windowSeconds:60 });
}

export const config = { path: ['/api/render/callback'] };
