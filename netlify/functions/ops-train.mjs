import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { getStore } from '@netlify/blobs';
import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { writeAudit } from './shared/audit-log.mjs';
const STORE='aethex-training-items-v1';const store=()=>getStore({name:STORE,consistency:'strong'});
const MASTER_PACK_URL=new URL('../../data/training/aethexflow_master_knowledge_pack.md', import.meta.url);
async function listItems(){const listing=await store().list({prefix:'train_'});const out=[];for(const item of (listing.blobs||[]).slice(0,200)){try{const x=await store().get(item.key,{type:'json'});if(x)out.push(x)}catch{}}return out.sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)));}
async function inner(req){
  if(!ownerAuthorized(req))return jsonResponse(req,401,{ok:false,error:'Owner session required.'});
  const u=new URL(req.url);const action=u.pathname.split('/').pop();
  if(req.method==='GET')return jsonResponse(req,200,{ok:true,items:await listItems()});
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({}));
  if(action==='candidate'){
    const id=`train_${Date.now()}_${crypto.randomUUID().slice(0,8)}`;const item={id,type:String(body.type||'owner-note').slice(0,60),title:String(body.title||'Untitled').slice(0,140),content:String(body.content||'').slice(0,50000),status:'candidate',confidence:'needs_verification',source:'owner-command-center',version:1,metadata:body.metadata||{},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    if(!item.content.trim())return jsonResponse(req,400,{ok:false,error:'Training content is required.'});
    await store().setJSON(id,item);await writeAudit({action:'train:candidate',risk:'medium',status:'candidate_created',input:{title:item.title,type:item.type},output:{id}});return jsonResponse(req,201,{ok:true,id,item});
  }
  if(action==='import-master'){
    const content=await readFile(MASTER_PACK_URL,'utf8');
    const id='train_master_aethexflow_2026_v2';
    const item={id,type:'master-knowledge-pack',title:'AethexFlow Master System, Memory & Workflow Pack',content:content.slice(0,200000),status:'candidate',confidence:'needs_owner_approval',source:'data/training/aethexflow_master_knowledge_pack.md',version:1,metadata:{route:'/admin/train-ai',snapshot_id:'snap_master_aethexflow_2026_v2'},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    await store().setJSON(id,item);await writeAudit({action:'train:import-master',risk:'medium',status:'candidate_created',input:{source:item.source,bytes:content.length},output:{id}});return jsonResponse(req,201,{ok:true,id,item:{...item,content:`${item.content.slice(0,500)}…`}});
  }
  const id=String(body.id||'');const item=id?await store().get(id,{type:'json'}):null;if(!item)return jsonResponse(req,404,{ok:false,error:'Training item not found.'});
  if(['approve','reject','archive'].includes(action||'')){item.status=action==='approve'?'active':action==='reject'?'rejected':'archived';item.confidence=action==='approve'?'high_confidence':item.confidence;item.updatedAt=new Date().toISOString();item.version=Number(item.version||1)+1;await store().setJSON(id,item);await writeAudit({action:`train:${action}`,risk:'medium',status:item.status,input:{id},output:{id,status:item.status}});return jsonResponse(req,200,{ok:true,item});}
  if(action==='snapshot'){const items=await listItems();const snap={id:`snapshot_${Date.now()}`,version:`r6.5-${new Date().toISOString()}`,item_count:items.filter(x=>x.status==='active').length,created_at:new Date().toISOString(),manifest:items.map(x=>({id:x.id,status:x.status,type:x.type,title:x.title,version:x.version}))};await store().setJSON(snap.id,snap);return jsonResponse(req,201,{ok:true,snapshot:snap});}
  return jsonResponse(req,400,{ok:false,error:'Unsupported training action.'});
}
export default async function handler(req){return guarded(req,inner,{bucket:'ops-train',limit:60,windowSeconds:60});}
export const config={path:['/api/ops/train/items','/api/ops/train/candidate','/api/ops/train/import-master','/api/ops/train/approve','/api/ops/train/reject','/api/ops/train/archive','/api/ops/train/snapshot','/api/ops/train/export']};
