import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { scripts, runScript } from './shared/script-registry.mjs';
import { writeAudit } from './shared/audit-log.mjs';
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  const u=new URL(req.url);
  if(req.method==='GET')return jsonResponse(req,200,{ok:true,items:scripts});
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({}));const id=String(body.id||u.searchParams.get('id')||'');const result=await runScript(id,{dryRun:body.dryRun!==false,confirmed:Boolean(body.confirm)});
  await writeAudit({action:id||'unknown-script',risk:result.script?.risk||'unknown',status:result.ok?'accepted':'blocked',input:body,output:result});
  return jsonResponse(req,result.ok?200:409,result);
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-scripts',limit:80,windowSeconds:60});}
export const config={path:['/api/ops/scripts','/api/ops/scripts/run','/api/ops/scripts/:id/status','/api/ops/scripts/:id/cancel','/api/ops/scripts/logs']};
