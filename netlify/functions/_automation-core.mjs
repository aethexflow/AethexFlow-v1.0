import { randomUUID } from 'node:crypto';

const REPEATS = new Set(['none', 'hourly', 'daily', 'weekly']);
const TERMINAL = new Set(['completed', 'failed', 'cancelled']);

export function cleanText(value, max = 6000) {
  return String(value || '').replace(/\u0000/g, '').trim().slice(0, max);
}

export function nextRecurring(from, repeat) {
  if (!REPEATS.has(repeat) || repeat === 'none') return null;
  const step = repeat === 'hourly' ? 3600000 : repeat === 'daily' ? 86400000 : 604800000;
  let next = new Date(from).getTime() + step;
  const now = Date.now();
  while (next <= now) next += step;
  return new Date(next).toISOString();
}

export function retryAt(attempt) {
  const minutes = Math.min(60, Math.max(1, 2 ** Math.max(0, Number(attempt) - 1)));
  return new Date(Date.now() + minutes * 60000).toISOString();
}

export function createJob(input, ownerKey) {
  const name = cleanText(input?.name, 80);
  const prompt = cleanText(input?.prompt, 6000);
  const scheduledAt = new Date(input?.scheduledAt || '').getTime();
  const repeat = REPEATS.has(input?.repeat) ? input.repeat : 'none';
  const maxAttempts = Math.max(1, Math.min(5, Number(input?.maxAttempts || 3)));
  if (!name || !prompt) throw Object.assign(new Error('Task name and prompt are required.'), { statusCode: 400 });
  if (!Number.isFinite(scheduledAt)) throw Object.assign(new Error('Choose a valid first run time.'), { statusCode: 400 });
  if (scheduledAt < Date.now() - 300000) throw Object.assign(new Error('First run cannot be in the past.'), { statusCode: 400 });
  const now = new Date().toISOString();
  return {
    schemaVersion: 'aethexflow.automation-job.v1', id: randomUUID(), ownerKey,
    name, prompt, provider: cleanText(input?.provider || 'aethex-auto', 40), repeat, maxAttempts,
    status: 'scheduled', enabled: true, cancelRequested: false,
    nextRunAt: new Date(scheduledAt).toISOString(), createdAt: now, updatedAt: now,
    attempts: 0, runCount: 0, lastRunAt: null, lastResult: '', lastError: '', unread: false,
    history: [], runToken: null,
  };
}

export function queueJob(job) {
  return { ...job, status: 'queued', runToken: randomUUID(), updatedAt: new Date().toISOString() };
}

export function publicJob(job) {
  const { ownerKey, runToken, ...safe } = job;
  return safe;
}

export function canDelete(job) { return TERMINAL.has(job?.status); }
export function isDue(job, now = Date.now()) {
  return Boolean(job?.enabled && job?.status === 'scheduled' && job?.nextRunAt && new Date(job.nextRunAt).getTime() <= now);
}
