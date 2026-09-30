function env(name){ return process.env[name] || globalThis.Netlify?.env?.get?.(name) || ''; }
const ORIGIN = env('AETHEX_PUBLIC_SITE_URL') || 'https://aethexflow.online';

function json(status, body){
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type':'application/json; charset=utf-8',
      'cache-control':'no-store',
      'access-control-allow-origin': ORIGIN,
      'access-control-allow-methods':'POST, OPTIONS',
      'access-control-allow-headers':'content-type, authorization',
      'x-content-type-options':'nosniff',
    }
  });
}

export default async function handler(req){
  if(req.method === 'OPTIONS') return json(204, {});
  if(req.method !== 'POST') return json(405, {ok:false,error:'Method not allowed'});
  const body = await req.json().catch(()=>null);
  const email = String(body?.email || '').trim().toLowerCase();
  const scope = String(body?.scope || 'full-account').slice(0, 80);
  const note = String(body?.note || '').slice(0, 1200);
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400,{ok:false,error:'Valid email required'});
  // No durable processing queue exists in this release. Fail closed, avoid PII logs and false receipt.
  return json(503, {ok:false,code:'DELETION_QUEUE_UNAVAILABLE',status:'not-submitted',message:'Automated deletion is unavailable. Send a request from your account address to privacy@aethexflow.online using the instructions on /data-deletion/. Do not assume deletion was submitted.'});
}

export const config = { path: ['/api/data-deletion-request'] };
