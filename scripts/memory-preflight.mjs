// Run manually in a secured staging shell/CI. Never print credentials.
import {env,secret} from '../netlify/functions/_runtime-secrets.mjs';
import {configuration,memoryEnabled} from '../netlify/functions/_memory-core.mjs';
const exit=(message)=>{console.error(`MEMORY PREFLIGHT BLOCKED: ${message}`);process.exitCode=1};
try{
 if(!memoryEnabled())throw Error('Set AETHEX_MEMORY_MODE=online in your server environment.');
 const cfg=configuration();
 if(!secret('ACCOUNT_SESSION_SECRET','account-session'))throw Error('Account session secret is not configured.');
 if(!secret('ADMIN_SESSION_SECRET','owner-session'))throw Error('Owner session secret is not configured.');
 if(process.argv.includes('--live')){
  const headers={apikey:cfg.apiKey,accept:'application/json'};
  if(!cfg.apiKey.startsWith('sb_secret_'))headers.authorization=`Bearer ${cfg.apiKey}`;
  const url=`${cfg.base}/rest/v1/aethex_memory?select=id&limit=0`;
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error(`Supabase schema/permissions/API health failed (HTTP ${r.status}).`);
  console.log('MEMORY PREFLIGHT PASS — live Supabase table API reachable with server-only credentials. This does not prove all RLS/data isolation or backup/restore.');
 }else console.log('MEMORY PREFLIGHT PASS — environment structure only; add --live after creating private Supabase tables.');
}catch(e){exit(e.message||'Preflight failed. No secrets logged.')}
