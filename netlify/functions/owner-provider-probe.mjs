/** Owner-authenticated read-only credential probe; never forwards the secret. */
import {ownerAuthorized} from './_owner-auth-esm.mjs';
import {probeOwnerProvider,PROBES} from './_owner-provider-probe-core.mjs';
const out=(status,body)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default async function handler(req){
  if(!ownerAuthorized(req))return out(401,{ok:false,error:'Owner authentication required.'});
  if(req.method!=='POST')return out(405,{ok:false,error:'Use POST to request an explicit connection test.'});
  const origin=req.headers.get('origin'),site=(req.headers.get('sec-fetch-site')||'').toLowerCase();
  if(!origin||origin!==new URL(req.url).origin||(site&&site!=='same-origin'&&site!=='none'))return out(403,{ok:false,error:'Same-origin request required.'});
  let body;try{body=await req.json()}catch{return out(400,{ok:false,error:'Invalid JSON.'})}
  const provider=String(body?.provider||'').toLowerCase();
  if(!Object.hasOwn(PROBES,provider))return out(400,{ok:false,error:'Unsupported read-only credential probe.'});
  try{
    // Lazy-loaded only after owner authentication: unavailable vault fails closed.
    const {getRuntimeSecret}=await import('./_owner-secret-vault.mjs');
    return out(200,await probeOwnerProvider(provider,{readKey:getRuntimeSecret}));
  }catch(e){return out(e?.statusCode||503,{ok:false,error:e?.statusCode===400?e.message:'Credential probe unavailable.'})}
}
export const config={path:'/api/owner/provider-probe',rateLimit:{windowLimit:8,windowSize:60,aggregateBy:['ip','domain']}};
