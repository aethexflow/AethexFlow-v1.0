import { enforceCapability } from './_safety-store.mjs';
import { authenticate, automationSecret } from './_automation-auth.mts';
import { canDelete, createJob, publicJob, queueJob } from './_automation-core.mjs';
import { deleteJob, getJob, listOwnerJobs, putJob } from './_automation-store.mts';

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
async function trigger(context, job) {
  const secret = automationSecret(); const base = context?.site?.url || globalThis.Netlify?.env?.get?.('URL') || process.env.URL;
  if (!secret || !base) return false;
  const task = fetch(`${base}/.netlify/functions/automation-worker-background`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-aethex-automation-secret': secret }, body: JSON.stringify({ ownerKey: job.ownerKey, id: job.id, runToken: job.runToken }) });
  if (context?.waitUntil) context.waitUntil(task); else await task;
  return true;
}

export default async (req, context) => {
  const safetyState=await enforceCapability('automation'); if(!safetyState.allowed) return reply(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Automations are disabled by owner safety control.`});

  const auth = authenticate(req); if (!auth.ok) return reply(auth.status, { ok: false, error: auth.error });
  // Never accept customer jobs containing private prompts on the server. Owner-only operational jobs remain available.
  if(auth.mode==='licensed')return reply(403,{ok:false,code:'CUSTOMER_AUTOMATIONS_LOCAL_ONLY',error:'Personal task prompts stay on the customer device. Server-side durable jobs are disabled for customer accounts.'});
  const id = context?.params?.id || '';
  try {
    if (req.method === 'GET') {
      if (id) { const job = await getJob(auth.ownerKey, id); return job ? reply(200, { ok: true, job: publicJob(job) }) : reply(404, { ok: false, error: 'Automation not found.' }); }
      return reply(200, { ok: true, durable: true, jobs: (await listOwnerJobs(auth.ownerKey)).map(publicJob) });
    }
    if (req.method === 'POST' && !id) {
      const job = { ...createJob(await req.json(), auth.ownerKey), accessExpiresAt: auth.accessExpiresAt }; await putJob(job);
      return reply(201, { ok: true, durable: true, job: publicJob(job) });
    }
    if (req.method === 'PATCH' && id) {
      const job = await getJob(auth.ownerKey, id); if (!job) return reply(404, { ok: false, error: 'Automation not found.' });
      const body = await req.json(); const action = String(body.action || ''); const now = new Date().toISOString();
      if (action === 'cancel') { job.cancelRequested = true; job.enabled = false; if (job.status !== 'processing') job.status = 'cancelled'; }
      else if (action === 'pause') { if (job.status !== 'scheduled') return reply(409, { ok: false, error: 'Only scheduled jobs can be paused.' }); job.enabled = false; job.status = 'paused'; }
      else if (action === 'resume') { if (!['paused', 'failed'].includes(job.status)) return reply(409, { ok: false, error: 'Only paused or failed jobs can be resumed.' }); job.enabled = true; job.cancelRequested = false; job.status = 'scheduled'; job.nextRunAt = body.scheduledAt ? new Date(body.scheduledAt).toISOString() : now; job.attempts = 0; }
      else if (action === 'run_now' || action === 'retry') { if (job.status === 'processing') return reply(409, { ok: false, error: 'Job is already processing.' }); Object.assign(job, queueJob({ ...job, enabled: true, cancelRequested: false, nextRunAt: now, attempts: action === 'retry' ? 0 : job.attempts })); }
      else if (action === 'acknowledge') job.unread = false;
      else return reply(400, { ok: false, error: 'Unsupported automation action.' });
      job.accessExpiresAt = auth.accessExpiresAt; job.updatedAt = now; await putJob(job);
      const triggered = ['run_now', 'retry'].includes(action) ? await trigger(context, job) : false;
      return reply(200, { ok: true, job: publicJob(job), backgroundTriggered: triggered });
    }
    if (req.method === 'DELETE' && id) {
      const job = await getJob(auth.ownerKey, id); if (!job) return reply(404, { ok: false, error: 'Automation not found.' });
      if (!canDelete(job)) return reply(409, { ok: false, error: 'Cancel or finish the job before deleting it.' });
      await deleteJob(auth.ownerKey, id); return reply(200, { ok: true, deleted: true });
    }
    return reply(405, { ok: false, error: 'Method not allowed.' });
  } catch (error) { return reply(error.statusCode || 500, { ok: false, error: error.message || 'Automation request failed.' }); }
};

export const config = { path: ['/api/automation/jobs', '/api/automation/jobs/:id'] };
