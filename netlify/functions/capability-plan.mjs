import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {authorize}=require('./ai-lib/http.js');
const {safety}=require('./_safety-cjs.js');
const {registry,ADAPTERS,CAPABILITIES}=require('./ai-lib/capability-registry.js');
const json=(status,body)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
export default async req=>{
 if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
 const auth=authorize({headers:Object.fromEntries(req.headers)},['ai']);if(!auth.ok)return json(auth.statusCode,{ok:false,error:auth.message});
 const control=await safety('ai');if(!control.allowed)return json(503,{ok:false,error:'Capabilities are temporarily unavailable.'});
 try{
  const raw=await req.text();if(raw.length>1000)return json(413,{ok:false,error:'Request too large.'});
  const body=JSON.parse(raw),capability=body.capability;if(!CAPABILITIES.includes(capability))return json(400,{ok:false,error:'Unknown capability.'});
  const selected=await registry.route(capability,Object.keys(ADAPTERS));
  return json(200,{ok:true,capability,status:selected.length?'available':'connection-or-adapter-required',executionCompleted:false,accountCreationRequiresConsent:true,message:selected.length?'An installed adapter is available. Execution still uses the feature’s normal input and permission checks.':'No executable adapter is available under the current policy. Do not claim the task is complete; request connection approval or report the missing integration.'});
 }catch{return json(503,{ok:false,error:'Capability planning is unavailable.'});}
};
export const config={path:'/api/capabilities/plan',rateLimit:{windowLimit:10,windowSize:60,aggregateBy:['ip','domain']}};
