import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { getSafetyState,setSafetyState,publicSafetyState,SAFETY_STATES } from './_safety-store.mjs';
import { ROLES } from './_roles.mjs';
const out=(s,b)=>new Response(JSON.stringify(b),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export default async(req)=>{
  if(!ownerAuthorized(req))return out(401,{ok:false,error:'Owner authentication required.'});
  if(req.method==='GET')return out(200,{ok:true,...publicSafetyState(await getSafetyState()),states:Object.values(SAFETY_STATES)});
  if(req.method!=='POST')return out(405,{ok:false,error:'Method not allowed.'});
  let body={};try{body=await req.json()}catch{return out(400,{ok:false,error:'Invalid JSON.'})}
  try{const r=await setSafetyState(body.state,{actor:'primary-owner',actorRole:ROLES.OWNER,reason:body.reason||'owner-control-panel'});return out(200,{ok:true,...publicSafetyState(r)})}catch(e){return out(e.statusCode||500,{ok:false,error:e.message||'Control update failed.'})}
};
export const config={path:'/api/owner/control'};
