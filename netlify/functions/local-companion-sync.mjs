import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { guarded, jsonResponse, verifyHmacSignature } from './_http-guard.mjs';
import { logEvent } from './_observability.mjs';

const STORE = 'aethex-local-companion-v1';
const SECRET = process.env.AETHEX_LOCAL_COMPANION_KEY || '';
function store(){ return getStore({ name: STORE, consistency:'strong' }); }
function now(){ return new Date().toISOString(); }

function requireCompanionAuth(req, raw = ''){
  if(!SECRET){ const err = new Error('AETHEX_LOCAL_COMPANION_KEY is not configured.'); err.statusCode = 503; throw err; }
  const bearer = req.headers.get('authorization') || '';
  if(bearer === `Bearer ${SECRET}`) return true;
  verifyHmacSignature({
    secret: SECRET,
    body: raw,
    signature: req.headers.get('x-aethex-signature'),
    timestamp: req.headers.get('x-aethex-timestamp'),
  });
  return true;
}

async function sync(req){
  if(req.method !== 'POST') return jsonResponse(req, 405, { ok:false, error:'Method not allowed.' });
  const raw = await req.text();
  requireCompanionAuth(req, raw);
  const body = JSON.parse(raw || '{}');
  const companionId = String(body.companionId || req.headers.get('x-aethex-companion-id') || 'default').replace(/[^a-z0-9_-]/gi, '-').slice(0,64);
  const action = String(body.action || 'heartbeat');
  const key = `companion:${companionId}`;
  const current = await store().get(key, { type:'json' }) || { companionId, createdAt: now(), jobs: [] };

  if(action === 'heartbeat'){
    current.lastSeenAt = now();
    current.capabilities = Array.isArray(body.capabilities) ? body.capabilities.slice(0,50) : current.capabilities || [];
    current.status = 'online';
    await store().setJSON(key, current);
    return jsonResponse(req, 200, { ok:true, companionId, status:'registered' });
  }

  if(action === 'poll'){
    current.lastSeenAt = now();
    await store().setJSON(key, current);
    const renderStore = getStore({ name:'aethex-render-jobs-v1', consistency:'strong' });
    const listing = await renderStore.list({ prefix:'' });
    const jobs = [];
    for(const item of listing.blobs || []){
      const job = await renderStore.get(item.key, { type:'json' });
      if(job && ['pending-companion','submit_failed'].includes(job.status)) jobs.push({ id:job.id, kind:job.kind, payload:job.payload, status:job.status });
      if(jobs.length >= Number(process.env.AETHEX_COMPANION_POLL_LIMIT || 5)) break;
    }
    return jsonResponse(req, 200, { ok:true, companionId, jobs });
  }

  if(action === 'result'){
    const id = String(body.jobId || body.aethexJobId || '');
    if(!id) return jsonResponse(req, 400, { ok:false, error:'jobId required.' });
    const renderStore = getStore({ name:'aethex-render-jobs-v1', consistency:'strong' });
    const job = await renderStore.get(id, { type:'json' }) || { id, createdAt: now() };
    const updated = { ...job, status:String(body.status || 'completed'), progress:body.progress ?? 100, stage:body.stage || 'local-companion-result', result:body.result || null, error:body.error || null, updatedAt:now() };
    await renderStore.setJSON(id, updated);
    logEvent(updated.error ? 'error' : 'info', 'Local companion result stored', { companionId, jobId:id, status:updated.status });
    return jsonResponse(req, 200, { ok:true, jobId:id, status:updated.status });
  }

  return jsonResponse(req, 400, { ok:false, error:'Unsupported local companion sync action.' });
}

export default async function handler(req){
  return guarded(req, sync, { bucket:'local-companion-sync', limit:180, windowSeconds:60 });
}

export const config = { path: ['/api/local-companion/sync'] };
