import { env as runtimeEnv } from '../_runtime-secrets.mjs';
const env=runtimeEnv;
const present=(name)=>Boolean(env(name));
const safe=(id,label,status,severity='low',reason='',safe_hint='')=>({id,label,status,severity,reason,safe_hint,last_checked:new Date().toISOString()});
export const probes=[
  {id:'probe:public-config',label:'Public config',kind:'http',url:'/api/public-config'},
  {id:'probe:google-oauth',label:'Google OAuth',kind:'env',vars:['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'],hint:'Set Google OAuth credentials and callback URL.'},
  {id:'probe:supabase',label:'Supabase DB/Storage',kind:'env',vars:['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'],hint:'Set Supabase URL and service role only in server env.'},
  {id:'probe:library',label:'Library cloud mode',kind:'env',vars:['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'],hint:'If blocked, use local fallback then run sync-local-to-cloud after recovery.'},
  {id:'probe:ai-provider',label:'AI provider',kind:'anyenv',vars:['OPENAI_API_KEY','GEMINI_API_KEY','OPENROUTER_API_KEY','ANTHROPIC_API_KEY'],hint:'At least one provider key should be configured.'},
  {id:'probe:local-companion',label:'Local companion',kind:'env',vars:['AETHEX_LOCAL_COMPANION_KEY'],hint:'Use HMAC-signed polling; no inbound local ports required.'},
  {id:'probe:email',label:'Email provider',kind:'env',vars:['RESEND_API_KEY'],hint:'Set Resend key for verification and support emails.'},
  {id:'probe:update-storage',label:'Update private bucket',kind:'env',vars:['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'],hint:'ZIP updates should be stored in Supabase private bucket, not Netlify ephemeral disk.'},
];
export async function runProbe(p){
  if(p.kind==='env'){
    const missing=p.vars.filter(v=>!present(v));
    return safe(p.id,p.label,missing.length?'blocked':'ok',missing.length?'high':'low',missing.length?`missing:${missing.join(',')}`:'configured',p.hint);
  }
  if(p.kind==='anyenv'){
    const configured=p.vars.filter(v=>present(v));
    return safe(p.id,p.label,configured.length?'ok':'blocked',configured.length?'low':'high',configured.length?`configured:${configured.length}`:'no_provider_env',p.hint);
  }
  return safe(p.id,p.label,'not_checked','medium','runtime_probe_placeholder','Implement live HTTP check after deploy.');
}
export async function runAllProbes(){return Promise.all(probes.map(runProbe));}
