const {safety}=require('./_safety-cjs');
const L=require('./connector-lib');
const A=require('./_connector-approval');

exports.handler=async(event)=>{
  const safetyState=await safety('connectors');if(!safetyState.allowed)return L.json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:'Connector approvals are disabled.',safety:safetyState});
  if(event.httpMethod!=='POST')return L.json(405,{ok:false,error:'POST only'});
  let b={};try{b=JSON.parse(event.body||'{}')}catch{return L.json(400,{ok:false,error:'Invalid JSON'})}
  const provider=String(b.provider||''),action=String(b.action||''),params=b.params||{};
  if(!L.PROVIDERS.includes(provider)||!L.PROVIDER_META[provider]?.writeActions?.includes(action))return L.json(400,{ok:false,error:'Unsupported write approval request.'});
  try{const a=await A.issue(event,provider,action,params);return L.json(201,{ok:true,provider,action,approvalToken:a.token,expiresAt:a.expiresAt});}
  catch(e){return L.json(e.status||500,{ok:false,error:e.status===401?'Signed-in account required.':'Approval could not be issued.'})}
};
