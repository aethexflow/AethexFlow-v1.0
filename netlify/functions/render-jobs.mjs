import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { guarded, jsonResponse } from './_http-guard.mjs';
import { logEvent } from './_observability.mjs';

const STORE = 'aethex-render-jobs-v1';
const QUEUE_URL = (process.env.AETHEX_RENDER_QUEUE_URL || '').replace(/\/$/, '');
const QUEUE_KEY = process.env.AETHEX_RENDER_QUEUE_KEY || '';
const SITE_URL = (process.env.AETHEX_PUBLIC_SITE_URL || 'https://aethexflow.online').replace(/\/$/, '');

function store(){ return getStore({ name: STORE, consistency: 'strong' }); }
function now(){ return new Date().toISOString(); }
function publicJob(job){
  const { callbackSecret, ...safe } = job;
  return safe;
}
async function saveJob(job){ await store().setJSON(job.id, job); return job; }
async function getJob(id){ return store().get(id, { type:'json' }); }

function cleanKind(value){
  const kind = String(value || '').toLowerCase();
  if(!['video','thumbnail','image'].includes(kind)){
    const err = new Error('Unsupported render job kind.'); err.statusCode = 400; throw err;
  }
  return kind === 'image' ? 'thumbnail' : kind;
}

async function forwardToQueue(job){
  if(!QUEUE_URL) return { forwarded:false, reason:'AETHEX_RENDER_QUEUE_URL not configured' };
  const endpoint = job.kind === 'video' ? '/v1/jobs/video' : '/v1/jobs/thumbnail';
  const headers = { 'content-type':'application/json' };
  if(QUEUE_KEY) headers.authorization = `Bearer ${QUEUE_KEY}`;
  const callbackUrl = `${SITE_URL}/api/render/callback`;
  const payload = {
    ...job.payload,
    aethexJobId: job.id,
    callbackUrl,
    callbackSecretHint: 'AETHEX_RENDER_CALLBACK_SECRET',
  };
  const res = await fetch(`${QUEUE_URL}${endpoint}`, {
    method:'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(Number(process.env.AETHEX_RENDER_SUBMIT_TIMEOUT_MS || 8000)),
  });
  const data = await res.json().catch(()=>({ raw:'' }));
  if(!res.ok){
    const err = new Error(`Render queue submit failed: HTTP ${res.status}`); err.statusCode = 502; err.detail = data; throw err;
  }
  return { forwarded:true, queueJobId:data.jobId || data.id || null, queueStatus:data.status || 'queued' };
}

async function submit(req){
  if(req.method !== 'POST') return jsonResponse(req, 405, { ok:false, error:'Method not allowed.' });
  const body = await req.json().catch(()=>null);
  if(!body || typeof body !== 'object') return jsonResponse(req, 400, { ok:false, error:'Valid JSON body required.' });
  const kind = cleanKind(body.kind || body.type || body.jobType);
  const id = crypto.randomUUID();
  const job = {
    id,
    kind,
    status:'queued',
    progress:0,
    stage:'accepted',
    payload: body.payload && typeof body.payload === 'object' ? body.payload : body,
    createdAt: now(),
    updatedAt: now(),
    queueJobId:null,
    result:null,
    error:null,
  };
  await saveJob(job);
  try{
    const forwarded = await forwardToQueue(job);
    job.queueJobId = forwarded.queueJobId || null;
    job.stage = forwarded.forwarded ? 'submitted-to-render-queue' : 'waiting-for-local-companion';
    job.status = forwarded.forwarded ? 'queued' : 'pending-companion';
    job.updatedAt = now();
    await saveJob(job);
    return jsonResponse(req, 202, { ok:true, job:publicJob(job), callback:'/api/render/callback', delivery:forwarded });
  }catch(error){
    job.status = 'submit_failed';
    job.error = error?.message || 'Submit failed';
    job.updatedAt = now();
    await saveJob(job);
    logEvent('error', 'Render job forward failed', { jobId:id, error:job.error });
    return jsonResponse(req, 202, { ok:true, job:publicJob(job), warning:'Job stored but queue submission failed. Local companion can pick it up by polling.' });
  }
}

async function read(req){
  const u = new URL(req.url);
  const id = u.searchParams.get('id') || u.pathname.split('/').filter(Boolean).pop();
  if(!id || id === 'jobs') return jsonResponse(req, 400, { ok:false, error:'Job id required.' });
  const job = await getJob(id);
  if(!job) return jsonResponse(req, 404, { ok:false, error:'Job not found.' });
  return jsonResponse(req, 200, { ok:true, job:publicJob(job) });
}

async function renderJobs(req){
  if(req.method === 'GET') return read(req);
  return submit(req);
}

export default async function handler(req){
  return guarded(req, renderJobs, { bucket:'render-jobs', limit:40, windowSeconds:60 });
}

export const config = { path: ['/api/render/jobs', '/api/render/jobs/:id'] };
