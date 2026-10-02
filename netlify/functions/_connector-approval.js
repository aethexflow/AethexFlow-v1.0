const crypto=require('crypto');
const L=require('./connector-lib');

function stableTarget(params={}){
  return {
    name:String(params.name||'').slice(0,220),
    size:Math.max(0,Number(params.size)||0),
    mimeType:String(params.mimeType||'').slice(0,120),
    folderId:String(params.folderId||'').slice(0,180),
  };
}
function hashTarget(provider,action,params){
  return crypto.createHash('sha256').update(JSON.stringify({provider,action,target:stableTarget(params)})).digest('hex');
}
async function store(){
  const {getStore}=await import('@netlify/blobs');
  return getStore({name:'aethex-connector-approvals-v1',consistency:'strong'});
}
async function issue(event,provider,action,params={}){
  const account=await L.activeAccount(event);if(!account)throw Object.assign(new Error('Signed-in account required.'),{status:401});
  const token=crypto.randomBytes(32).toString('base64url');
  const key='approval:'+crypto.createHash('sha256').update(token).digest('hex');
  const rec={accountId:account.id,sessionVersion:account.sv,provider,action,targetHash:hashTarget(provider,action,params),expiresAt:Date.now()+5*60*1000,createdAt:new Date().toISOString()};
  await (await store()).setJSON(key,rec);
  return {token,expiresAt:rec.expiresAt};
}
async function consume(event,token,provider,action,params={}){
  if(!token)return false;
  const account=await L.activeAccount(event);if(!account)return false;
  const key='approval:'+crypto.createHash('sha256').update(String(token)).digest('hex'),s=await store(),rec=await s.get(key,{type:'json'});
  if(!rec)return false;
  await s.delete(key).catch(()=>{});
  return rec.accountId===account.id&&Number(rec.sessionVersion)===Number(account.sv)&&rec.provider===provider&&rec.action===action&&rec.targetHash===hashTarget(provider,action,params)&&Date.now()<=Number(rec.expiresAt||0);
}
module.exports={issue,consume,stableTarget};
