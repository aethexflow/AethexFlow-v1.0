import { enforceCapability } from './_safety-store.mjs';
import { createRequire } from 'node:module';
import { internalAuthorized } from './_automation-auth.mts';
import { nextRecurring, retryAt } from './_automation-core.mjs';
import { getJob, getJobRecordByKey, jobKey, putJob, putJobIfMatch } from './_automation-store.mts';

const require = createRequire(import.meta.url);
const { providerCandidates, runProvider } = require('./ai-lib/providers.js');
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const historyItem = (status, detail = '') => ({ status, at: new Date().toISOString(), detail: String(detail || '').slice(0, 500) });
const trimHistory = history => (Array.isArray(history) ? history : []).slice(-19);

async function execute(job) {
  const candidates = providerCandidates(job.provider || 'aethex-auto');
  if (!candidates.length) throw Object.assign(new Error('No configured AI provider is available for this automation.'), { statusCode: 503 });
  const errors = [];
  for (const provider of candidates) {
    try {
      const result = await runProvider(provider, {
        messages: [], prompt: job.prompt, attachments: [],
        toolContext: 'Durable scheduled AethexFlow automation. Return a self-contained result.',
        systemContext: 'This request runs unattended. Do not claim that browser, connector, purchase, publishing, deletion, or external write actions were performed.',
      });
      return { ...result, provider };
    } catch (error) { errors.push(`${provider}: ${error.message || 'failed'}`); }
  }
  throw Object.assign(new Error(`All configured AI providers failed. ${errors.join(' | ')}`.slice(0, 1000)), { statusCode: 502 });
}

export default async (req) => {
  const safetyState=await enforceCapability('automation'); if(!safetyState.allowed) return reply(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Automation worker is disabled.`});

  if (req.method !== 'POST') return reply(405, { ok: false, error: 'Method not allowed.' });
  if (!internalAuthorized(req)) return reply(401, { ok: false, error: 'Unauthorized automation worker request.' });
  let input;
  try { input = await req.json(); } catch { return reply(400, { ok: false, error: 'Invalid JSON body.' }); }
  const ownerKey = String(input?.ownerKey || ''); const id = String(input?.id || ''); const runToken = String(input?.runToken || '');
  if (!ownerKey || !id || !runToken) return reply(400, { ok: false, error: 'ownerKey, id and runToken are required.' });

  const key = jobKey(ownerKey, id); const record = await getJobRecordByKey(key); let job = record?.data;
  if (!job) return reply(404, { ok: false, error: 'Automation not found.' });
  if (job.status !== 'queued' || job.runToken !== runToken) return reply(202, { ok: true, skipped: true, reason: 'Job is no longer queued for this run.' });
  if (job.cancelRequested || !job.enabled) {
    job = { ...job, status: 'cancelled', enabled: false, runToken: null, updatedAt: new Date().toISOString(), history: [...trimHistory(job.history), historyItem('cancelled', 'Cancelled before execution.')] };
    await putJob(job); return reply(200, { ok: true, cancelled: true });
  }

  const startedAt = new Date().toISOString();
  job = { ...job, status: 'processing', attempts: Number(job.attempts || 0) + 1, lastRunAt: startedAt, updatedAt: startedAt, history: [...trimHistory(job.history), historyItem('processing', `Attempt ${Number(job.attempts || 0) + 1}`)] };
  const claim = await putJobIfMatch(key, job, record.etag);
  if (!claim.modified) return reply(202, { ok: true, skipped: true, reason: 'Another worker claimed this run.' });

  try {
    const result = await execute(job);
    const latest = await getJob(ownerKey, id);
    if (!latest || latest.runToken !== runToken || latest.cancelRequested) {
      if (latest) await putJob({ ...latest, status: 'cancelled', enabled: false, runToken: null, updatedAt: new Date().toISOString(), history: [...trimHistory(latest.history), historyItem('cancelled', 'Result discarded after cancellation.')] });
      return reply(200, { ok: true, cancelled: true, resultDiscarded: true });
    }
    const recurringAt = nextRecurring(latest.nextRunAt || startedAt, latest.repeat);
    const completedAt = new Date().toISOString();
    await putJob({
      ...latest, status: recurringAt ? 'scheduled' : 'completed', enabled: Boolean(recurringAt),
      nextRunAt: recurringAt, runToken: null, attempts: 0, runCount: Number(latest.runCount || 0) + 1,
      lastResult: String(result.text || '').slice(0, 12000), lastError: '', lastProvider: result.provider,
      lastModel: String(result.model || ''), unread: true, updatedAt: completedAt,
      history: [...trimHistory(latest.history), historyItem('completed', `${result.provider}${result.model ? ` / ${result.model}` : ''}`)],
    });
    return reply(200, { ok: true, completed: true });
  } catch (error) {
    const latest = await getJob(ownerKey, id);
    if (!latest) return reply(404, { ok: false, error: 'Automation disappeared during execution.' });
    if (latest.runToken !== runToken) return reply(202, { ok: true, skipped: true, reason: 'Run token changed.' });
    const attempts = Number(latest.attempts || 1); const willRetry = !latest.cancelRequested && attempts < Number(latest.maxAttempts || 3);
    const message = String(error.message || 'Automation failed.').slice(0, 1000);
    await putJob({
      ...latest, status: willRetry ? 'scheduled' : (latest.cancelRequested ? 'cancelled' : 'failed'), enabled: willRetry,
      nextRunAt: willRetry ? retryAt(attempts) : null, runToken: null, lastError: message, lastResult: '',
      unread: true, updatedAt: new Date().toISOString(),
      history: [...trimHistory(latest.history), historyItem(willRetry ? 'retry_scheduled' : 'failed', message)],
    });
    return reply(willRetry ? 202 : 500, { ok: false, retryScheduled: willRetry, error: message });
  }
};
