// Owner Script Manager registry.
// Rule: `ok:true` is returned ONLY when a real check or action actually ran and succeeded.
// Anything that is not implemented or must happen in the browser says so (ok:false + a clear status).
import { env } from '../_runtime-secrets.mjs';

export const scripts=[
  {id:'probe:auth',label:'Probe auth/session',description:'Checks that owner password, session signing and recovery secrets are configured (never shows values).',type:'probe',runner:'netlify-function',risk:'low',requires_confirmation:false,allowed_in_production:true},
  {id:'probe:supabase',label:'Probe Supabase',description:'Makes a real request to Supabase REST and Storage with the server key and reports the HTTP result.',type:'probe',runner:'netlify-function',risk:'low',requires_confirmation:false,allowed_in_production:true},
  {id:'validate:update-zip',label:'Validate update ZIP',description:'Not runnable from here: ZIP validation runs automatically when you stage an update in the Updates tab.',type:'validator',runner:'updates-tab',risk:'low',requires_confirmation:false,allowed_in_production:true},
  {id:'fix:sync-local-to-cloud-library',label:'Sync local Library to cloud',description:'Browser action: the server cannot read your browser storage.',type:'fix',runner:'browser-to-api',risk:'medium',requires_confirmation:true,allowed_in_production:true},
  {id:'local:companion-heartbeat',label:'Local companion heartbeat',description:'Reads the last heartbeat each local companion recorded in the server store.',type:'local',runner:'netlify-function',risk:'low',requires_confirmation:false,allowed_in_production:true}
];
export function getScript(id){return scripts.find(x=>x.id===id)}

async function have(name){
  if(env(name))return true;
  try{const v=await (await import('../_owner-secret-vault.mjs')).getRuntimeSecret(name);return Boolean(v)}catch{return false}
}
async function timedFetch(url,init={}){
  const started=Date.now();
  try{const r=await fetch(url,{...init,signal:AbortSignal.timeout(8000)});return {status:r.status,ms:Date.now()-started}}
  catch(e){return {status:0,ms:Date.now()-started,error:String(e?.name==='TimeoutError'?'timed out after 8s':e?.message||e).slice(0,120)}}
}

async function probeAuth(script){
  const checks={
    ownerPasswordConfigured:await have('ADMIN_PASSWORD'),
    sessionSigningAvailable:Boolean(env('ADMIN_SESSION_SECRET')||env('AETHEX_MASTER_KEY')),
    masterKeyConfigured:Boolean(env('AETHEX_MASTER_KEY')),
    recoverySecretConfigured:Boolean(env('OWNER_RECOVERY_SECRET'))
  };
  const missing=Object.entries(checks).filter(([,v])=>!v).map(([k])=>k);
  return {ok:missing.length===0,script,status:missing.length?'checked_with_problems':'checked',checks,missing,message:missing.length?`Not configured: ${missing.join(', ')}.`:'All auth prerequisites are configured. This checks presence only, not that the password is correct.'};
}
async function probeSupabase(script){
  const base=env('SUPABASE_URL').replace(/\/$/,''),key=env('SUPABASE_SERVICE_ROLE_KEY')||env('SUPABASE_SECRET_KEY');
  if(!base||!key)return {ok:false,script,status:'not_configured',message:'SUPABASE_URL and a server key are not both set. Nothing was contacted.'};
  const headers={apikey:key,authorization:`Bearer ${key}`};
  const rest=await timedFetch(`${base}/rest/v1/`,{headers});
  const storage=await timedFetch(`${base}/storage/v1/bucket`,{headers});
  const good=(x)=>x.status>=200&&x.status<400;
  return {ok:good(rest)&&good(storage),script,status:'checked',rest,storage,message:`REST ${rest.status||'no response'}, Storage ${storage.status||'no response'}. This proves the server key can reach Supabase, not that any table policy or bucket is correct.`};
}
async function companionHeartbeat(script){
  try{
    const {getStore}=await import('@netlify/blobs');
    const store=getStore({name:'aethex-local-companion-v1',consistency:'strong'});
    const listing=await store.list({prefix:'companion:'});
    const rows=[];
    for(const b of listing.blobs||[]){const c=await store.get(b.key,{type:'json'});if(c)rows.push({companionId:c.companionId||b.key.replace('companion:',''),lastSeenAt:c.lastSeenAt||null,ageSeconds:c.lastSeenAt?Math.round((Date.now()-Date.parse(c.lastSeenAt))/1000):null,capabilities:(c.capabilities||[]).length})}
    if(!rows.length)return {ok:false,script,status:'no_heartbeat',companions:[],message:'No local companion has ever sent a heartbeat to this deployment.'};
    const recent=rows.filter(r=>r.ageSeconds!=null&&r.ageSeconds<=600);
    return {ok:recent.length>0,script,status:'checked',companions:rows,message:recent.length?`${recent.length} companion(s) seen in the last 10 minutes.`:'Companions exist but none has been seen in the last 10 minutes.'};
  }catch(e){return {ok:false,script,status:'check_failed',message:`Could not read the companion store: ${String(e?.message||e).slice(0,140)}`}}
}

export async function runScript(id,{dryRun=true,confirmed=false}={}){
  const script=getScript(id);if(!script){const err=new Error('Unknown script id.');err.statusCode=404;throw err}
  if(id==='probe:auth')return probeAuth(script);
  if(id==='probe:supabase')return probeSupabase(script);
  if(id==='local:companion-heartbeat')return companionHeartbeat(script);
  if(id==='validate:update-zip')return {ok:false,script,status:'not_runnable_here',message:'Nothing was validated. Stage a ZIP in the Updates tab; it is validated automatically (identity, structure, size, secrets, traversal).'};
  if(id==='fix:sync-local-to-cloud-library')return {ok:false,script,status:'client_action_required',message:'Nothing was synced. This must be started from the browser that holds the local Library.'};
  return {ok:false,script,status:'not_implemented',message:'No runner exists for this script. Nothing was executed.'};
}
