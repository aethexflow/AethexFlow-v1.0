import {ownerAuthorized} from './_owner-auth-esm.mjs';
import {CHUNK_BYTES,MAX_ZIP_BYTES,appendHistory,getJob,json,randomId,readHistory,sameOriginWrite,setJob,updateStore,updaterConfig} from './_owner-update-core.mjs';

async function liveRelease(req){try{const url=new URL('/release.json',req.url);url.searchParams.set('_',String(Date.now()));const r=await fetch(url,{headers:{accept:'application/json'}});if(!r.ok)return null;return await r.json()}catch{return null}}
function cleanName(value){return String(value||'update.zip').replace(/[^A-Za-z0-9._ -]/g,'_').slice(0,120)||'update.zip'}
async function bodyJson(req){try{return await req.json()}catch{throw Object.assign(new Error('Invalid JSON request.'),{statusCode:400})}}

export default async function handler(req){
  try{
    if(!ownerAuthorized(req))return json(401,{ok:false,error:'Owner authentication required.'});
    const method=req.method.toUpperCase(),url=new URL(req.url),action=url.searchParams.get('action')||'';
    const store=await updateStore(),cfg=updaterConfig();
    if(method==='GET'){
      const history=await readHistory(store),job=await getJob(store,url.searchParams.get('jobId')||'');
      return json(200,{ok:true,configured:cfg.configured,repo:cfg.repo||null,branch:cfg.branch,maxZipBytes:MAX_ZIP_BYTES,chunkBytes:CHUNK_BYTES,release:await liveRelease(req),history,job,sourcePublishingSupported:false,publishingEnabled:false,disabledReason:'Source publishing is disabled in this release; routine Owner settings do not require a deployment.'});
    }
    if(!sameOriginWrite(req))return json(403,{ok:false,error:'Same-origin owner request required.'});
    return json(409,{ok:false,code:'PRODUCTION_PUBLISHING_LOCKED',error:'Legacy ZIP source publisher is disabled. Use reviewed source deployment; runtime Owner changes need no source release.'});
    /* Legacy implementation below is deliberately unreachable until a separately reviewed release worker exists. */
    if(method==='PUT'&&action==='chunk'){
      const uploadId=String(url.searchParams.get('uploadId')||''),index=Number(url.searchParams.get('index'));
      if(!/^upl_[a-z0-9_]+$/i.test(uploadId)||!Number.isInteger(index)||index<0||index>200)return json(400,{ok:false,error:'Invalid upload chunk.'});
      const meta=await store.get(`uploads/${uploadId}/meta.json`,{type:'json'});if(!meta)return json(404,{ok:false,error:'Upload session expired or was not found.'});
      if(index>=meta.totalChunks)return json(400,{ok:false,error:'Chunk index is outside the upload manifest.'});
      const data=Buffer.from(await req.arrayBuffer());if(!data.length||data.length>CHUNK_BYTES)return json(413,{ok:false,error:`Chunk must be between 1 byte and ${CHUNK_BYTES} bytes.`});
      if(index<meta.totalChunks-1&&data.length!==CHUNK_BYTES)return json(400,{ok:false,error:'Non-final chunks must use the configured chunk size.'});
      await store.set(`uploads/${uploadId}/chunks/${String(index).padStart(5,'0')}`,data);
      return json(200,{ok:true,index,bytes:data.length});
    }
    if(method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
    const body=await bodyJson(req);const postAction=String(body.action||'');
    if(postAction==='init-upload'){
      if(!cfg.configured)return json(503,{ok:false,error:'Updater is not configured. Add AETHEX_UPDATE_GITHUB_TOKEN and AETHEX_UPDATE_GITHUB_REPO in Netlify environment variables.'});
      const size=Number(body.size),totalChunks=Number(body.totalChunks),hash=String(body.sha256||'').toLowerCase(),name=cleanName(body.name);
      if(!Number.isInteger(size)||size<1||size>MAX_ZIP_BYTES)return json(413,{ok:false,error:`ZIP must be 1–${Math.round(MAX_ZIP_BYTES/1048576)} MB.`});
      if(!Number.isInteger(totalChunks)||totalChunks!==Math.ceil(size/CHUNK_BYTES))return json(400,{ok:false,error:'Chunk count does not match file size.'});
      if(!/^[0-9a-f]{64}$/.test(hash))return json(400,{ok:false,error:'A SHA-256 checksum is required.'});
      const uploadId=randomId('upl');await store.setJSON(`uploads/${uploadId}/meta.json`,{uploadId,name,size,totalChunks,sha256:hash,createdAt:new Date().toISOString()});
      return json(201,{ok:true,uploadId,chunkBytes:CHUNK_BYTES,totalChunks});
    }
    if(postAction==='begin-install'){
      const uploadId=String(body.uploadId||''),meta=await store.get(`uploads/${uploadId}/meta.json`,{type:'json'});if(!meta)return json(404,{ok:false,error:'Upload session was not found.'});
      const listing=await store.list({prefix:`uploads/${uploadId}/chunks/`});if((listing.blobs||[]).length!==meta.totalChunks)return json(409,{ok:false,error:`Upload incomplete: received ${(listing.blobs||[]).length} of ${meta.totalChunks} chunks.`});
      const job={id:randomId('job'),type:'install',state:'queued',uploadId,filename:meta.name,expectedVersion:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),message:'Update queued for validation and install.'};await setJob(store,job);return json(202,{ok:true,job});
    }
    if(postAction==='begin-rollback'){
      if(!cfg.configured)return json(503,{ok:false,error:'Updater is not configured.'});
      const targetCommit=String(body.targetCommit||'').toLowerCase();if(!/^[0-9a-f]{40}$/.test(targetCommit))return json(400,{ok:false,error:'Invalid rollback commit.'});
      const history=await readHistory(store),allowed=new Set(history.flatMap(x=>[x.previousCommit,x.newCommit,x.targetCommit]).filter(Boolean));if(!allowed.has(targetCommit))return json(403,{ok:false,error:'Rollback target is not in updater history.'});
      const job={id:randomId('job'),type:'rollback',state:'queued',targetCommit,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),message:'Rollback queued.'};await setJob(store,job);return json(202,{ok:true,job});
    }
    if(postAction==='record-live'){
      const job=await getJob(store,String(body.jobId||''));if(!job)return json(404,{ok:false,error:'Update job not found.'});
      const release=await liveRelease(req);if(job.newCommit&&release?.commit===job.newCommit){const next={...job,state:'live',updatedAt:new Date().toISOString(),message:'Release is live and verified by /release.json.'};await setJob(store,next);return json(200,{ok:true,job:next,release})}
      return json(200,{ok:true,job,release});
    }
    if(postAction==='dismiss-job'){
      const job=await getJob(store,String(body.jobId||''));if(job){job.dismissedAt=new Date().toISOString();await setJob(store,job)}return json(200,{ok:true});
    }
    if(postAction==='note'){
      await appendHistory(store,{type:'note',at:new Date().toISOString(),message:String(body.message||'').slice(0,300)});return json(200,{ok:true});
    }
    return json(400,{ok:false,error:'Unknown update action.'});
  }catch(e){const status=[400,401,403,404,409,413,503].includes(e?.statusCode)?e.statusCode:500;console.error('Owner updater request failed:',status,e?.message);return json(status,{ok:false,error:status===500?'Updater request failed.':e.message})}
}
export const config={path:'/api/owner/updates'};
