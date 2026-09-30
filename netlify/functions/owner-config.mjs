import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { getOwnerRuntimeConfig,saveOwnerRuntimeConfig } from './_owner-runtime-config.mjs';
const out=(s,b)=>new Response(JSON.stringify(b),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export default async(req)=>{
  if(!ownerAuthorized(req))return out(401,{ok:false,error:'Owner authentication required.'});
  if(req.method==='GET')return out(200,{ok:true,config:await getOwnerRuntimeConfig()});
  if(req.method!=='POST')return out(405,{ok:false,error:'Method not allowed.'});
  let body={};try{body=await req.json()}catch{return out(400,{ok:false,error:'Invalid JSON.'})}
  try{return out(200,{ok:true,config:await saveOwnerRuntimeConfig(body)})}catch(e){return out(500,{ok:false,error:e?.message||'Owner configuration could not be saved.'})}
};
export const config={path:'/api/owner/config'};
