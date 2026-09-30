import {ownerAuthorized} from './_owner-auth-esm.mjs';
import {json,sameOriginWrite,randomId,sha256,updaterConfig,updateStore,readHistory,appendHistory,getJob,setJob,branchSummary,promoteToProduction,MAX_ZIP_BYTES,CHUNK_BYTES} from './_owner-update-core.mjs';

export default async function handler(req){
  if(!ownerAuthorized(req))return json(401,{ok:false,error:'Owner authentication required.'});
  const url=new URL(req.url),method=req.method,action=url.searchParams.get('action')||'';
  const store=await updateStore();
  const cfg=updaterConfig();
  const sourcePublishingSupported=true; // implementation exists; production use remains explicit env opt-in.
  try{
    if(method==='GET'){
      if(action==='status'){
        let branches=null,branchError='';if(cfg.configured&&cfg.publishingEnabled){try{branches=await branchSummary(cfg)}catch(e){branchError=String(e?.message||e).slice(0,200)}}
        return json(200,{ok:true,stagingBranch:cfg.stagingBranch,productionBranch:cfg.productionBranch,directToProduction:cfg.directToProduction,branches,branchError,creditNote:'Installs are committed to the staging branch and trigger no production deploy. Netlify documents production deploys at 15 credits each; branch deploys and rollbacks to a previous production deploy are 0 credits.',configured:cfg.configured,repository:cfg.repo||'',branch:cfg.branch,sourcePublishingSupported,publishingEnabled:cfg.publishingEnabled,disabledReason:cfg.publishingEnabled?'':'Source publishing is disabled until AETHEX_SOURCE_PUBLISHING_ENABLED=true. Runtime settings remain live-editable.',maxZipBytes:cfg.maxZipBytes,chunkBytes:cfg.chunkBytes,history:await readHistory(store),job:await getJob(store,url.searchParams.get('job')||'')});
      }
      return json(405,{ok:false,error:'Method not allowed.'});
    }
    if(!cfg.publishingEnabled)return json(409,{ok:false,code:'PRODUCTION_PUBLISHING_LOCKED',error:'Owner source publishing is disabled. Set AETHEX_SOURCE_PUBLISHING_ENABLED=true only after the first reviewed production deploy and repository/token setup.'});
    if(!sameOriginWrite(req))return json(403,{ok:false,error:'Same-origin request required.'});
    if(method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
    if(action==='begin'){
      const body=await req.json();
      const size=Number(body.size||0),totalChunks=Number(body.totalChunks||0),fileName=String(body.fileName||'update.zip').slice(0,180),digest=String(body.sha256||'').toLowerCase();
      if(!Number.isFinite(size)||size<=0||size>MAX_ZIP_BYTES)return json(413,{ok:false,error:`ZIP must be between 1 byte and ${Math.round(MAX_ZIP_BYTES/1048576)} MB.`});
      if(!Number.isInteger(totalChunks)||totalChunks<1||totalChunks>Math.ceil(MAX_ZIP_BYTES/CHUNK_BYTES)+1)return json(400,{ok:false,error:'Invalid chunk count.'});
      if(!/^[a-f0-9]{64}$/.test(digest))return json(400,{ok:false,error:'SHA-256 digest is required.'});
      const uploadId=randomId('upload');
      await store.setJSON(`uploads/${uploadId}/meta.json`,{uploadId,fileName,size,totalChunks,sha256:digest,received:[],createdAt:new Date().toISOString()});
      return json(201,{ok:true,uploadId,chunkBytes:CHUNK_BYTES});
    }
    if(action==='chunk'){
      const uploadId=String(url.searchParams.get('uploadId')||''),index=Number(url.searchParams.get('index'));
      if(!/^upload_[a-z0-9_]+$/i.test(uploadId)||!Number.isInteger(index)||index<0)return json(400,{ok:false,error:'Invalid upload chunk request.'});
      const meta=await store.get(`uploads/${uploadId}/meta.json`,{type:'json'});if(!meta)return json(404,{ok:false,error:'Upload session not found.'});
      if(index>=meta.totalChunks)return json(400,{ok:false,error:'Chunk index out of range.'});
      const data=Buffer.from(await req.arrayBuffer());if(!data.length||data.length>CHUNK_BYTES)return json(413,{ok:false,error:'Invalid chunk size.'});
      await store.set(`uploads/${uploadId}/chunks/${String(index).padStart(5,'0')}`,data);
      const received=new Set(meta.received||[]);received.add(index);meta.received=[...received].sort((a,b)=>a-b);meta.updatedAt=new Date().toISOString();await store.setJSON(`uploads/${uploadId}/meta.json`,meta);
      return json(200,{ok:true,index,received:meta.received.length,total:meta.totalChunks});
    }
    if(action==='finalize'){
      const body=await req.json(),uploadId=String(body.uploadId||'');
      const meta=await store.get(`uploads/${uploadId}/meta.json`,{type:'json'});if(!meta)return json(404,{ok:false,error:'Upload session not found.'});
      if((meta.received||[]).length!==meta.totalChunks)return json(409,{ok:false,error:'Upload is incomplete.'});
      const chunks=[];let bytes=0;for(let i=0;i<meta.totalChunks;i++){const part=await store.get(`uploads/${uploadId}/chunks/${String(i).padStart(5,'0')}`,{type:'arrayBuffer'});if(!part)return json(409,{ok:false,error:`Missing chunk ${i+1}.`});const buf=Buffer.from(part);chunks.push(buf);bytes+=buf.length;if(bytes>MAX_ZIP_BYTES)return json(413,{ok:false,error:'Uploaded ZIP is too large.'})}
      const zip=Buffer.concat(chunks);if(zip.length!==meta.size)return json(400,{ok:false,error:'Uploaded ZIP size mismatch.'});if(sha256(zip)!==meta.sha256)return json(400,{ok:false,error:'Uploaded ZIP SHA-256 mismatch.'});
      const job={id:randomId('job'),type:'install',uploadId,status:'queued',fileName:meta.fileName,size:meta.size,sha256:meta.sha256,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),phase:'queued',message:'Update queued for validation.'};
      await store.set(`jobs/${job.id}.zip`,zip);await setJob(store,job);
      const queued=await fetch(new URL(`/api/owner/update-worker?job=${encodeURIComponent(job.id)}`,req.url),{method:'POST',headers:{cookie:req.headers.get('cookie')||'',origin:new URL(req.url).origin,'x-aethex-update-worker':'1'}});if(!queued.ok&&queued.status!==202)throw new Error(`Update worker could not be queued (${queued.status}).`);
      return json(202,{ok:true,job});
    }
    if(action==='promote'){
      if(!cfg.configured)return json(503,{ok:false,error:'Updater is not configured.'});
      const body=await req.json().catch(()=>({}));if(body.confirm!=='PROMOTE')return json(400,{ok:false,error:'Promotion requires explicit confirmation (confirm: "PROMOTE").'});
      const result=await promoteToProduction(cfg);
      const entry={id:randomId('job'),type:'promote',status:'promoted',version:`promote-${result.stagingCommit.slice(0,12)}`,commit:result.newCommit,previousCommit:result.previousCommit,stagingCommit:result.stagingCommit,branch:cfg.productionBranch,completedAt:new Date().toISOString()};
      await appendHistory(store,entry);
      return json(200,{ok:true,promoted:true,commit:result.newCommit,previousCommit:result.previousCommit,note:'Production branch updated. Netlify will start one production deploy (15 credits per Netlify docs). To undo without spending credits, publish the previous production deploy from the Netlify dashboard.'});
    }
    if(action==='rollback'){
      const body=await req.json(),targetCommit=String(body.targetCommit||'');if(!/^[a-f0-9]{40}$/i.test(targetCommit))return json(400,{ok:false,error:'Valid rollback commit required.'});
      const job={id:randomId('job'),type:'rollback',targetCommit,status:'queued',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),phase:'queued',message:'Rollback queued.'};await setJob(store,job);
      const queued=await fetch(new URL(`/api/owner/update-worker?job=${encodeURIComponent(job.id)}`,req.url),{method:'POST',headers:{cookie:req.headers.get('cookie')||'',origin:new URL(req.url).origin,'x-aethex-update-worker':'1'}});if(!queued.ok&&queued.status!==202)throw new Error(`Update worker could not be queued (${queued.status}).`);
      return json(202,{ok:true,job});
    }
    return json(400,{ok:false,error:'Unknown updater action.'});
  }catch(e){console.error('Owner updater error',e);return json(e?.statusCode||500,{ok:false,error:e?.message||'Updater request failed.'})}
}
export const config={path:'/api/owner/update'};
