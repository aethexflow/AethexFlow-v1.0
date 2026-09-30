// Owner Fix Center registry.
// Rule: `ok:true` is returned ONLY when a real check or repair actually ran and succeeded.
// Items with no server-side implementation say so (ok:false + status) instead of pretending to succeed.
import { env } from '../_runtime-secrets.mjs';

export const fixes=[
  {id:'fix:library-local-reset',label:'Reset local Library fallback notice',type:'fix',runner:'frontend',risk:'low',requires_confirmation:false,rollback:'not_required',allowed_in_production:true},
  {id:'fix:sync-local-to-cloud-library',label:'Sync local Library to cloud after storage recovery',type:'fix',runner:'browser-to-api',risk:'medium',requires_confirmation:true,rollback:'snapshot_required',allowed_in_production:true},
  {id:'fix:supabase-storage-policy',label:'Repair Supabase storage bucket/policy (not automated)',type:'fix',runner:'manual',risk:'high',requires_confirmation:true,rollback:'manual_snapshot_required',allowed_in_production:true},
  {id:'fix:google-oauth-callback',label:'Verify Google OAuth callback config',type:'check',runner:'netlify-function',risk:'low',requires_confirmation:false,rollback:'not_required',allowed_in_production:true},
  {id:'fix:tool-registry',label:'Verify tool registry loads',type:'check',runner:'netlify-function',risk:'low',requires_confirmation:false,rollback:'not_required',allowed_in_production:true},
  {id:'fix:public-config',label:'Verify public runtime config loads',type:'check',runner:'netlify-function',risk:'low',requires_confirmation:false,rollback:'not_required',allowed_in_production:true}
];
export function getFix(id){return fixes.find(x=>x.id===id)}

async function have(name){
  if(env(name))return true;
  try{const v=await (await import('../_owner-secret-vault.mjs')).getRuntimeSecret(name);return Boolean(v)}catch{return false}
}
async function callJson(modulePath,url){
  const mod=await import(modulePath);
  if(typeof mod.default==='function'){const r=await mod.default(new Request(url),{});const text=await r.text();let body={};try{body=JSON.parse(text)}catch{}return {status:r.status,body}}
  const r=await mod.handler({httpMethod:'GET',headers:{},queryStringParameters:{},path:new URL(url).pathname,rawUrl:url},{});let body={};try{body=JSON.parse(r.body)}catch{}return {status:r.statusCode,body}
}

export async function runFix(id,{confirmed=false,input={}}={}){
  const fix=getFix(id);if(!fix){const err=new Error('Unknown fix id.');err.statusCode=404;throw err}
  if(fix.risk==='high'&&!confirmed)return {ok:false,dryRun:true,requires_confirmation:true,fix,message:'High-risk action requires explicit owner confirmation.'};
  if(id==='fix:library-local-reset'||id==='fix:sync-local-to-cloud-library')return {ok:false,fix,status:'client_action_required',message:'Nothing was changed on the server. This action only works from the browser that holds the local Library.'};
  if(id==='fix:supabase-storage-policy')return {ok:false,fix,status:'not_implemented',message:'No automatic repair exists. Nothing was changed. Run the "Probe Supabase" script to see the current state, then fix the bucket or policy in the Supabase dashboard.'};
  if(id==='fix:google-oauth-callback'){
    const site=(env('AETHEX_PUBLIC_SITE_URL')||env('URL')||'').replace(/\/$/,'');
    const idSet=await have('GOOGLE_CLIENT_ID'),secretSet=await have('GOOGLE_CLIENT_SECRET');
    const override=env('AETHEX_GOOGLE_REDIRECT_URI')||env('GOOGLE_REDIRECT_URI');
    const uris=override?[override]:site?[`${site}/api/account-google/callback`]:[];
    const problems=[];if(!idSet)problems.push('GOOGLE_CLIENT_ID is not set');if(!secretSet)problems.push('GOOGLE_CLIENT_SECRET is not set');if(!uris.length)problems.push('No site URL known: set AETHEX_PUBLIC_SITE_URL');
    return {ok:problems.length===0,fix,status:problems.length?'checked_with_problems':'checked',clientIdConfigured:idSet,clientSecretConfigured:secretSet,redirectUrisToRegister:uris,problems,message:problems.length?problems.join('; ')+'.':'Credentials are present. Register the redirect URI(s) listed here in Google Cloud Console exactly as written; this check cannot see what Google has registered.'};
  }
  if(id==='fix:tool-registry'){
    const r=await callJson('../tools-registry.js','https://aethex.local/api/tools/registry');
    const count=Array.isArray(r.body?.tools)?r.body.tools.length:Array.isArray(r.body?.items)?r.body.items.length:null;
    return {ok:r.status===200&&(count===null||count>0),fix,status:'checked',httpStatus:r.status,toolCount:count,message:r.status===200?`Registry endpoint responded${count!==null?` with ${count} tools`:''}. There is no server cache to rebuild; the data ships with the deploy.`:`Registry endpoint returned HTTP ${r.status}.`};
  }
  if(id==='fix:public-config'){
    const r=await callJson('../public-config.mjs','https://aethex.local/api/public-config');
    return {ok:r.status===200&&r.body?.ok===true,fix,status:'checked',httpStatus:r.status,message:r.status===200&&r.body?.ok?'Public runtime config loads correctly. Nothing needed rebuilding.':`Public config returned HTTP ${r.status}.`};
  }
  return {ok:false,fix,status:'not_implemented',message:'No runner exists for this fix. Nothing was executed.'};
}
