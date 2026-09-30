import { memoryActor,sameOriginWrite } from './_memory-auth.mjs';
import { configuration,memoryEnabled,createMemory,listMemory,getVersions,updateMemory,transitionMemory,deleteMemory,fail } from './_memory-core.mjs';

const response=(code,payload)=>new Response(JSON.stringify(payload),{status:code,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export default async function handler(req){
 try{
  const url=new URL(req.url),method=req.method;
  if(method==='GET'&&url.searchParams.get('action')==='status'){
   const online=memoryEnabled();
   // Status is global; never advertise account-scoped remote memory as a customer feature.
   if(!(process.env.QA_ACCOUNT_STORE==='memory' && process.env.AETHEX_LEGACY_USER_MEMORY_QA==='1'))return response(200,{ok:true,online:false,configured:false,personalData:'local-only'});
   let configured=false;
   if(online){
    try{configured=Boolean(configuration());}catch{return response(200,{ok:true,online:true,configured:false})}
   }
   return response(200,{ok:true,online,configured});
  }
  if(!['GET','POST','PATCH','DELETE'].includes(method))return response(405,{ok:false,error:'Method not allowed.'});
  if(method!=='GET'&&!sameOriginWrite(req))return response(403,{ok:false,error:'Same-origin request required.'});
  const actor=await memoryActor(req);
  if(!actor)return response(401,{ok:false,error:'Sign in to manage private memory.'});
  // Personal data is local-only in production. The isolated QA memory fixture can test historical behavior.
  if(actor.role==='user' && !(process.env.QA_ACCOUNT_STORE==='memory' && process.env.AETHEX_LEGACY_USER_MEMORY_QA==='1'))return response(403,{ok:false,code:'PERSONAL_MEMORY_LOCAL_ONLY',error:'Personal memory stays in your local encrypted workspace. This server does not accept private user memory.'});
  configuration(); // fail closed: never fall back to browser storage for this feature
  if(method==='GET'){
   const action=url.searchParams.get('action')||'list';
   if(action==='list'||action==='search'||action==='export'){
    const items=await listMemory(actor,{status:url.searchParams.get('status')||'',q:url.searchParams.get('q')||'',offset:url.searchParams.get('offset')||0});
    return response(200,{ok:true,items,scope:actor.role==='owner'?'core':'user',pageLimited:items.length>=60});
   }
   if(action==='versions')return response(200,{ok:true,versions:await getVersions(actor,url.searchParams.get('id'))});
   return response(400,{ok:false,error:'Unknown memory request.'});
  }
  let data={};
  if(method!=='DELETE'){
   const raw=await req.text();if(raw.length>40000)return response(413,{ok:false,error:'Memory request too large.'});
   try{data=JSON.parse(raw||'{}')}catch{return response(400,{ok:false,error:'Invalid JSON.'})}
  }
  if(method==='POST'){
   const action=data.action||'create';
   if(action==='create')return response(201,{ok:true,item:await createMemory(actor,data.item||{})});
   if(['approve','archive','reject','restore'].includes(action))return response(200,{ok:true,item:await transitionMemory(actor,data.id,data.version,action,data)});
   return response(400,{ok:false,error:'Unknown memory action.'});
  }
  if(method==='PATCH')return response(200,{ok:true,item:await updateMemory(actor,data.id,data.version,data.item||{})});
  const id=url.searchParams.get('id'),version=url.searchParams.get('version');
  if(!id||!UUID.test(id))return response(400,{ok:false,error:'Memory ID required.'});
  return response(200,{ok:true,...await deleteMemory(actor,id,version)});
 }catch(e){const status=[400,401,403,404,409,413,503].includes(e?.statusCode)?e.statusCode:500;console.error('Private memory request failed:',status,e?.message);return response(status,{ok:false,error:status===500?'Memory request failed.':e.message})}
}
export const config={path:'/api/memory'};
