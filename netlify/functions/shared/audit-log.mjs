import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const STORE='aethex-ops-audit-v1';
const store=()=>getStore({name:STORE,consistency:'strong'});
export function redact(value){return JSON.parse(JSON.stringify(value??null,(k,v)=>/secret|token|key|cookie|password|authorization/i.test(k)?'[redacted]':v));}
export async function writeAudit({actor='owner',action,risk='low',status='queued',input={},output={},rollbackId=null}={}){
  const id=`log_${Date.now()}_${crypto.randomUUID().slice(0,8)}`;
  const entry={id,actor,action,risk,status,input:redact(input),output:redact(output),rollbackId,createdAt:new Date().toISOString()};
  await store().setJSON(id,entry);
  return entry;
}
export async function listAudit(limit=50){
  const listing=await store().list({prefix:'log_'});const keys=(listing.blobs||[]).map(x=>x.key).sort().reverse().slice(0,limit);const out=[];
  for(const key of keys){try{const item=await store().get(key,{type:'json'});if(item)out.push(item)}catch{}}
  return out;
}
