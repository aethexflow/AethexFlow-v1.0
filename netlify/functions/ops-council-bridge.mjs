import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { env } from './_runtime-secrets.mjs';
import { writeAudit } from './shared/audit-log.mjs';
import {
  councilMode,
  publicCouncilConfig,
  safeEndpoint,
  sanitizeCouncil,
} from './_council-core.mjs';

function externalConfig(){
  const url=String(env('AETHEX_COUNCIL_API_URL')||'').trim();
  const key=String(env('AETHEX_COUNCIL_BRIDGE_KEY')||'').trim();
  return {configured:Boolean(url&&key&&safeEndpoint(url)), endpoint:safeEndpoint(url), url, key};
}
function blocked(req, reason, safe_hint){
  return jsonResponse(req,200,{ok:true,status:'BLOCKED',reason,safe_hint,configured:false});
}
async function callExternalCouncil(path, payload){
  const cfg=externalConfig();
  if(!cfg.configured){const err=new Error('External Council bridge is not configured.');err.statusCode=503;throw err;}
  const base=cfg.url.replace(/\/$/,'');
  const res=await fetch(`${base}${path}`,{
    method: payload?'POST':'GET',
    headers:{'content-type':'application/json','authorization':`Bearer ${cfg.key}`,'x-aethex-owner-bridge':'council'},
    body:payload?JSON.stringify(payload):undefined,
    signal:AbortSignal.timeout(Number(env('AETHEX_COUNCIL_TIMEOUT_MS')||12000))
  });
  const data=await res.json().catch(()=>({raw:''}));
  if(!res.ok){const err=new Error(`Council bridge returned HTTP ${res.status}`);err.statusCode=502;err.detail=data;throw err;}
  return data;
}
async function councilHealth(){
  const cfg=externalConfig();
  if(!cfg.configured) return {ok:true,status:'BLOCKED',mode:'external',reason:'private_council_not_connected',safe_hint:'Private Aethex Council is a separate project. Configure AETHEX_COUNCIL_API_URL (HTTPS) and AETHEX_COUNCIL_BRIDGE_KEY on the server to use the owner-only bridge.',configured:false};
  const result=await callExternalCouncil('/health');
  return {ok:true,status:'HEALTHY',mode:'external',endpoint:cfg.endpoint,result:sanitizeCouncil(result)};
}
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  if(req.method==='GET'){
    const health=await councilHealth();
    return jsonResponse(req,200,sanitizeCouncil({...health, config:publicCouncilConfig()}));
  }
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({}));
  const action=String(body.action||'health');
  if(action==='health'){
    const result=await councilHealth();
    await writeAudit({action:'council:health',risk:'low',status:result.status||'checked',input:{mode:councilMode()},output:{status:result?.status||'unknown'}});
    return jsonResponse(req,200,sanitizeCouncil(result));
  }
  if(action==='agents'){
    const health=await councilHealth();
    return jsonResponse(req,200,sanitizeCouncil({ok:true,status:health.status||'HEALTHY',agents:health.agents||health.result?.agents||[],mode:health.mode||councilMode()}));
  }
  if(action==='memory'){
    const health=await councilHealth();
    return jsonResponse(req,200,sanitizeCouncil({ok:true,status:health.status||'HEALTHY',memory:health.memory||health.result?.memory||null,mode:health.mode||councilMode()}));
  }
  if(action==='dispatch'){
    const prompt=String(body.prompt||'').trim();
    if(!prompt)return jsonResponse(req,400,{ok:false,error:'Prompt is required.'});
    const result=await callExternalCouncil('/dispatch',{prompt:prompt.slice(0,20000),metadata:{source:'owner-command-center',route:'/admin/council'}});
    await writeAudit({action:'council:dispatch',risk:'high',status:result.status||'dispatched',input:{chars:prompt.length,mode:councilMode()},output:{ok:result.ok!==false,status:result.status}});
    return jsonResponse(req,200,sanitizeCouncil(result));
  }
  if(action==='automation'){
    const result=await callExternalCouncil('/automation',{task:body.task||'health-check',payload:body.payload||{}});
    await writeAudit({action:'council:automation',risk:'medium',status:result.status||'accepted',input:{task:body.task||'health-check',mode:councilMode()},output:{ok:result.ok!==false}});
    return jsonResponse(req,200,sanitizeCouncil(result));
  }
  return jsonResponse(req,400,{ok:false,error:'Unsupported council bridge action.'});
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-council-bridge',limit:60,windowSeconds:60});}
export const config={path:['/api/ops/council/bridge']};
