import { enforceCapability } from './_safety-store.mjs';
import { automationSecret, internalAuthorized } from './_automation-auth.mts';
import { isDue, queueJob } from './_automation-core.mjs';
import { listAllJobs, putJobByKey, putJobIfMatch } from './_automation-store.mts';

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
function siteUrl(context) { return context?.site?.url || globalThis.Netlify?.env?.get?.('URL') || process.env.URL || ''; }

async function trigger(base, secret, job) {
  return fetch(`${base}/.netlify/functions/automation-worker-background`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-aethex-automation-secret': secret },
    body: JSON.stringify({ ownerKey: job.ownerKey, id: job.id, runToken: job.runToken }),
  });
}

export default async (req, context) => {
  const safetyState=await enforceCapability('automation'); if(!safetyState.allowed) return reply(200,{ok:true,skipped:true,reason:`Safety state ${safetyState.state}`});

  const scheduled = Boolean(context?.scheduledTime);
  if (!scheduled && !internalAuthorized(req)) return reply(401, { ok: false, error: 'Unauthorized scheduler request.' });
  const secret = automationSecret(); const base = siteUrl(context);
  if (!secret || !base) return reply(503, { ok: false, error: 'Automation scheduler is not configured.' });
  const all = await listAllJobs(); const now = Date.now(); const expired = all.filter(item => item.job.status === 'scheduled' && item.job.accessExpiresAt && new Date(item.job.accessExpiresAt).getTime() <= now);
  for (const item of expired) await putJobIfMatch(item.key, { ...item.job, status: 'paused', enabled: false, lastError: 'License reactivation is required before this schedule can continue.', updatedAt: new Date().toISOString() }, item.etag);
  const due = all.filter(item => isDue(item.job, now) && (!item.job.accessExpiresAt || new Date(item.job.accessExpiresAt).getTime() > now)).slice(0, 25); const queued = [];
  for (const item of due) {
    const job = queueJob(item.job); const claim = await putJobIfMatch(item.key, job, item.etag); if (!claim.modified) continue; queued.push(job.id);
    try { await trigger(base, secret, job); } catch (error) {
      await putJobByKey(item.key, { ...job, status: 'scheduled', runToken: null, lastError: `Worker dispatch failed: ${error.message || 'unknown error'}`.slice(0, 1000), updatedAt: new Date().toISOString() });
    }
  }
  return reply(200, { ok: true, scanned: all.length, queued: queued.length, jobIds: queued });
};

export const config = { schedule: '* * * * *' };
