import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { runAllProbes } from './shared/probe-registry.mjs';

async function handlerInner(req){
  const authenticated=ownerAuthorized(req);
  const checks=authenticated?await runAllProbes():[];
  const blocked=checks.filter(x=>x.status==='blocked').length;
  const ok=checks.filter(x=>x.status==='ok').length;
  return jsonResponse(req,200,{ok:true,authenticated,summary:authenticated?{version:'R6.5',mode:'owner-command-center',ok,blocked,total:checks.length,liveDeployClaim:false}:{mode:'public-safe',message:'Owner login required for detailed backend diagnostics.'},checks});
}
export default async function handler(req){return guarded(req,handlerInner,{bucket:'ops-status',limit:60,windowSeconds:60});}
export const config={path:['/api/ops/status','/api/health/ops']};
