import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { probes, runProbe, runAllProbes } from './shared/probe-registry.mjs';
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  if(req.method==='GET')return jsonResponse(req,200,{ok:true,items:await runAllProbes()});
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({}));const id=String(body.id||'');const p=probes.find(x=>x.id===id);
  if(!p)return jsonResponse(req,404,{ok:false,error:'Unknown probe id.'});
  return jsonResponse(req,200,{ok:true,result:await runProbe(p)});
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-probe',limit:120,windowSeconds:60});}
export const config={path:['/api/ops/probe','/api/ops/connectors','/api/ops/blockage-map']};
