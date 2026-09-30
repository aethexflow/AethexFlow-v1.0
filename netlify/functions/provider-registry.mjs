import {createRequire} from 'node:module';
import {ownerAuthorized} from './_owner-auth-esm.mjs';
const require=createRequire(import.meta.url);
const {registry}=require('./ai-lib/capability-registry.js');
const json=(status,body)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
// The model and ordinary users have no HTTP mutation access. Server adapters own secondary evidence.
export function makeHandler(service=registry,authorize=ownerAuthorized){return async req=>{
 if(!authorize(req))return json(401,{ok:false,error:'Owner session required.'});
 try{
  if(req.method==='GET')return json(200,{ok:true,...await service.snapshot()});
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  if(req.headers.get('origin')!==new URL(req.url).origin||!req.headers.get('content-type')?.startsWith('application/json'))return json(403,{ok:false,error:'Same-origin JSON request required.'});
  const raw=await req.text();if(raw.length>16000)return json(413,{ok:false,error:'Registry request too large.'});
  let body;try{body=JSON.parse(raw)}catch{return json(400,{ok:false,error:'Invalid JSON.'})}
  if(body.action!=='save-policy')return json(400,{ok:false,error:'Unknown action.'});
  return json(200,{ok:true,...await service.savePolicy(body.policy,body.etag||null)});
 }catch(e){return json(e.statusCode||503,{ok:false,error:e.statusCode?e.message:'Registry storage is unavailable. No provider was authorized.'});}
};}
export default makeHandler();
export const config={path:'/api/providers/registry',rateLimit:{windowLimit:30,windowSize:60,aggregateBy:['ip','domain']}};
