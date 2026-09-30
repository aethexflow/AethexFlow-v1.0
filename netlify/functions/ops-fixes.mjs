import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { fixes, runFix } from './shared/fix-registry.mjs';
import { writeAudit } from './shared/audit-log.mjs';
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  if(req.method==='GET')return jsonResponse(req,200,{ok:true,items:fixes});
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({}));const result=await runFix(String(body.id||''),{confirmed:Boolean(body.confirm),input:body});
  await writeAudit({action:String(body.id||'unknown-fix'),risk:result.fix?.risk||'unknown',status:result.ok?'accepted':'blocked',input:body,output:result});
  return jsonResponse(req,result.ok?200:409,result);
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-fixes',limit:60,windowSeconds:60});}
export const config={path:['/api/ops/fixes','/api/ops/fix/run','/api/ops/fix/:id/status']};
