import { getStore } from '@netlify/blobs';

const store = () => getStore({ name: 'aethex-automation-v1', consistency: 'strong' });
export const jobKey = (ownerKey, id) => `jobs/${ownerKey}/${id}.json`;

export async function getJob(ownerKey, id) { return store().get(jobKey(ownerKey, id), { type: 'json' }); }
export async function getJobByKey(key) { return store().get(key, { type: 'json' }); }
export async function getJobRecordByKey(key) { return store().getWithMetadata(key, { type: 'json', consistency: 'strong' }); }
export async function putJob(job) { await store().setJSON(jobKey(job.ownerKey, job.id), job); return job; }
export async function putJobByKey(key, job) { await store().setJSON(key, job); return job; }
export async function putJobIfMatch(key, job, etag) { return store().setJSON(key, job, { onlyIfMatch: etag }); }
export async function deleteJob(ownerKey, id) { await store().delete(jobKey(ownerKey, id)); }
export async function listOwnerJobs(ownerKey) {
  const { blobs } = await store().list({ prefix: `jobs/${ownerKey}/` });
  const jobs = await Promise.all((blobs || []).slice(0, 200).map(item => getJobByKey(item.key)));
  return jobs.filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
export async function listAllJobs() {
  const { blobs } = await store().list({ prefix: 'jobs/' });
  const jobs = await Promise.all((blobs || []).slice(0, 500).map(async item => { const record = await getJobRecordByKey(item.key); return { key: item.key, job: record?.data, etag: record?.etag }; }));
  return jobs.filter(item => item.job);
}
