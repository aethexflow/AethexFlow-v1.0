import crypto from 'node:crypto';
import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { env as runtimeEnv } from './_runtime-secrets.mjs';
import { writeAudit } from './shared/audit-log.mjs';

const env=runtimeEnv;
function supabaseReady(){return Boolean(env('SUPABASE_URL')&&env('SUPABASE_SERVICE_ROLE_KEY'));}
function updateBucket(){return env('AETHEX_UPDATE_BUCKET')||'aethex-updates-private';}
async function supabaseUpload(name,bytes,type='application/zip'){
  const base=env('SUPABASE_URL')?.replace(/\/$/,'');const key=env('SUPABASE_SERVICE_ROLE_KEY');
  if(!base||!key){const err=new Error('Supabase update storage is not configured.');err.statusCode=503;throw err;}
  const path=`updates/${new Date().toISOString().slice(0,10)}/${name}`;
  const r=await fetch(`${base}/storage/v1/object/${updateBucket()}/${path}`,{method:'POST',headers:{authorization:`Bearer ${key}`,apikey:key,'content-type':type,'x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(15000)});
  if(!r.ok){const err=new Error(`Supabase private update upload failed (${r.status}).`);err.statusCode=502;throw err;}
  return {bucket:updateBucket(),path,sha256:crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex')};
}
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  const u=new URL(req.url);const action=u.pathname.includes('/validate')?'validate':u.pathname.includes('/deploy')?'deploy':u.pathname.includes('/rollback')?'rollback':u.pathname.includes('/history')?'history':'upload';
  if(action==='history')return jsonResponse(req,200,{ok:true,items:[],note:'Update history is recorded in audit logs. Supabase manifest listing can be added after bucket is configured.'});
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  if(action==='validate'){
    const configured={supabase:supabaseReady()};
    return jsonResponse(req,200,{ok:true,configured,edgeCaseFix:'ZIPs must persist in Supabase private bucket; Netlify ephemeral disk is not used.'});
  }
  if(action==='deploy')return jsonResponse(req,409,{ok:false,code:'PRODUCTION_PUBLISHING_LOCKED',error:'Build-hook deploys are removed. Stage updates in the Owner Updates tab and promote them there; each Netlify production deploy costs 15 credits.'});
  if(action==='rollback'){
    const body=await req.json().catch(()=>({}));
    await writeAudit({action:'update:rollback',risk:'high',status:'manual_required',input:body,output:{reason:'Rollback requires known previous deploy id or Netlify API deployment runner.'}});
    return jsonResponse(req,409,{ok:false,manual_required:true,error:'Rollback runner requires previous deploy id/build hook wiring.'});
  }
  const bytes=Buffer.from(await req.arrayBuffer());
  if(bytes.length<64)return jsonResponse(req,400,{ok:false,error:'Upload body is empty or too small.'});
  if(bytes.length>Number(env('AETHEX_UPDATE_MAX_BYTES')||25_000_000))return jsonResponse(req,413,{ok:false,error:'Update package exceeds configured limit.'});
  const name=req.headers.get('x-aethex-update-name')||`aethex-update-${Date.now()}.zip`;
  const stored=await supabaseUpload(name.replace(/[^a-z0-9._-]/gi,'-'),bytes,req.headers.get('content-type')||'application/zip');
  await writeAudit({action:'update:upload',risk:'medium',status:'stored',input:{name,bytes:bytes.length},output:stored});
  return jsonResponse(req,201,{ok:true,stored});
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-update',limit:20,windowSeconds:60});}
export const config={path:['/api/ops/update/upload','/api/ops/update/validate','/api/ops/update/deploy','/api/ops/update/rollback','/api/ops/update/history']};
