import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { listAudit } from './shared/audit-log.mjs';
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  return jsonResponse(req,200,{ok:true,items:await listAudit(100)});
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-logs',limit:60,windowSeconds:60});}
export const config={path:['/api/ops/logs','/api/ops/logs/:id']};
