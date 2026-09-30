import {ownerAuthorized} from './_owner-auth-esm.mjs';
import {secretStatus,setVaultSecret,deleteVaultSecret} from './_owner-secret-vault.mjs';
const out=(status,body)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default async req=>{
 if(!ownerAuthorized(req))return out(401,{ok:false,error:'Owner authentication required.'});
 if(req.method==='GET')return out(200,{ok:true,...await secretStatus()});
 if(req.method!=='POST')return out(405,{ok:false,error:'Method not allowed.'});
 const origin=req.headers.get('origin'),site=(req.headers.get('sec-fetch-site')||'').toLowerCase();if(!origin||origin!==new URL(req.url).origin||(site&&site!=='same-origin'&&site!=='none'))return out(403,{ok:false,error:'Same-origin request required.'});
 let body;try{body=await req.json()}catch{return out(400,{ok:false,error:'Invalid JSON.'})}
 try{
   if(body.action==='set')return out(200,{ok:true,result:await setVaultSecret(String(body.name||''),body.value)});
   if(body.action==='delete')return out(200,{ok:true,result:await deleteVaultSecret(String(body.name||''))});
   return out(400,{ok:false,error:'Unknown action.'});
 }catch(e){return out(e?.statusCode||500,{ok:false,error:e?.message||'Owner secret operation failed.'})}
};
export const config={path:'/api/owner/secrets',rateLimit:{windowLimit:20,windowSize:60,aggregateBy:['ip','domain']}};
