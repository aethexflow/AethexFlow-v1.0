import crypto from 'node:crypto';

const BASE = (process.env.AETHEX_CLOUD_BASE_URL || process.env.AETHEX_PUBLIC_SITE_URL || 'https://aethexflow.online').replace(/\/$/, '');
const KEY = process.env.AETHEX_LOCAL_COMPANION_KEY || '';
const ID = process.env.AETHEX_COMPANION_ID || `local-${crypto.randomUUID().slice(0,8)}`;
const INTERVAL = Math.max(10_000, Number(process.env.AETHEX_COMPANION_POLL_MS || 30000));

function sign(body){
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac('sha256', KEY).update(`${ts}.${body}`).digest('hex');
  return { 'X-Aethex-Timestamp': ts, 'X-Aethex-Signature': `sha256=${sig}` };
}

async function call(action, payload = {}){
  if(!KEY) throw new Error('AETHEX_LOCAL_COMPANION_KEY is required.');
  const body = JSON.stringify({ action, companionId: ID, ...payload });
  const res = await fetch(`${BASE}/api/local-companion/sync`, {
    method:'POST',
    headers:{ 'content-type':'application/json', 'authorization':`Bearer ${KEY}`, 'x-aethex-companion-id':ID, ...sign(body) },
    body,
  });
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error || `Cloud sync failed HTTP ${res.status}`);
  return data;
}

async function loop(){
  console.log(`[Aethex companion] polling ${BASE} as ${ID}`);
  await call('heartbeat', { capabilities:['render-poll','thumbnail-poll','local-files'] });
  while(true){
    try{
      const data = await call('poll');
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      if(jobs.length) console.log(`[Aethex companion] received ${jobs.length} cloud job(s).`);
      // This poller stores the cloud handshake. Actual rendering remains handled by the local queue/engines.
      // When a local job is completed, post action=result with {jobId,status,result,error}.
    }catch(error){
      console.error('[Aethex companion] poll failed:', error.message);
    }
    await new Promise(resolve=>setTimeout(resolve, INTERVAL));
  }
}

loop().catch(error=>{ console.error(error); process.exit(1); });
