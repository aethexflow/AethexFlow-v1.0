import {ownerAuthorized} from './_owner-auth-esm.mjs';
import {json,updaterConfig,updateStore,getJob,setJob,unzipSnapshot,validateSnapshot,commitSnapshot,rollbackCommit,appendHistory,cleanupUpload} from './_owner-update-core.mjs';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function patch(store,job,changes){Object.assign(job,changes,{updatedAt:new Date().toISOString()});await setJob(store,job)}
async function waitForDeploy(commit){
  const base=String(globalThis.Netlify?.env?.get?.('URL')||process.env.URL||'').replace(/\/$/,'');if(!base)return {ok:true,skipped:true,note:'URL env unavailable; deploy health polling skipped.'};
  let last='';for(let i=0;i<60;i++){await sleep(i===0?5000:5000);try{const r=await fetch(`${base}/release.json?updater=${Date.now()}`,{headers:{'cache-control':'no-cache'}});if(r.ok){const d=await r.json();last=String(d.commit||'');if(last===commit)return {ok:true,release:d}}}catch{}
  }
  return {ok:false,lastCommit:last};
}
export default async function handler(req){
  if(req.headers.get('x-aethex-update-worker')!=='1'||!ownerAuthorized(req))return json(401,{ok:false,error:'Owner authentication required.'});
  const cfg=updaterConfig();if(!cfg.publishingEnabled)return json(409,{ok:false,code:'PRODUCTION_PUBLISHING_LOCKED',error:'Owner source publishing is disabled.'});
  const store=await updateStore(),job=await getJob(store,new URL(req.url).searchParams.get('job')||'');if(!job)return json(404,{ok:false,error:'Update job not found.'});if(['working','completed','failed'].includes(job.status))return json(200,{ok:true,job});
  try{
    if(!cfg.configured)throw Object.assign(new Error('Updater is not configured. Add AETHEX_UPDATE_GITHUB_REPO and AETHEX_UPDATE_GITHUB_TOKEN in Netlify environment variables.'),{statusCode:503});
    await patch(store,job,{status:'working',phase:'starting',message:job.type==='rollback'?'Preparing rollback…':'Validating update package…'});
    if(job.type==='rollback'){
      const result=await rollbackCommit(cfg,job.targetCommit,async p=>patch(store,job,{phase:p.phase,message:'Creating rollback commit…'}));
      if(!cfg.directToProduction){const entry={id:job.id,type:'rollback',status:'staged',version:`rollback-${job.targetCommit.slice(0,12)}`,commit:result.newCommit,previousCommit:result.previousCommit,targetCommit:job.targetCommit,branch:cfg.stagingBranch,completedAt:new Date().toISOString()};await appendHistory(store,entry);await patch(store,job,{status:'completed',phase:'complete',message:`Rolled back on ${cfg.stagingBranch}. No Netlify production deploy was triggered. Promote to production when ready.`,commit:result.newCommit,previousCommit:result.previousCommit,completedAt:entry.completedAt});return;}
      await patch(store,job,{phase:'deploying',message:'Rollback commit pushed. Waiting for Netlify production deploy…',commit:result.newCommit,previousCommit:result.previousCommit});
      const health=await waitForDeploy(result.newCommit);if(!health.ok)throw new Error('Rollback commit was created, but the Netlify production deploy did not become healthy in time. Check Netlify deploy logs.');
      const entry={id:job.id,type:'rollback',status:'completed',version:`rollback-${job.targetCommit.slice(0,12)}`,commit:result.newCommit,previousCommit:result.previousCommit,targetCommit:job.targetCommit,completedAt:new Date().toISOString(),health};await appendHistory(store,entry);await patch(store,job,{status:'completed',phase:'complete',message:'Rollback deployed successfully.',health,completedAt:entry.completedAt});return;
    }
    const zip=await store.get(`jobs/${job.id}.zip`,{type:'arrayBuffer'});if(!zip)throw new Error('Staged update ZIP is missing.');
    const files=unzipSnapshot(Buffer.from(zip));const info=validateSnapshot(files);await patch(store,job,{phase:'validated',message:`Validated ${info.fileCount} files for ${info.version}.`,version:info.version,fileCount:info.fileCount,totalBytes:info.totalBytes});
    const result=await commitSnapshot(cfg,files,info.version,async p=>patch(store,job,{phase:p.phase,message:`Preparing repository snapshot ${p.processed}/${p.total}…`,progress:p}));
    if(!cfg.directToProduction){
      const entry={id:job.id,type:'install',status:'staged',version:info.version,commit:result.newCommit,previousCommit:result.previousCommit,branch:cfg.stagingBranch,fileCount:info.fileCount,totalBytes:info.totalBytes,completedAt:new Date().toISOString()};
      await appendHistory(store,entry);
      await patch(store,job,{status:'completed',phase:'complete',message:`${info.version} staged on ${cfg.stagingBranch}. No Netlify production deploy was triggered. Promote to production when ready.`,commit:result.newCommit,previousCommit:result.previousCommit,git:result,completedAt:entry.completedAt});
      const meta0=await store.get(`uploads/${job.uploadId}/meta.json`,{type:'json'});if(meta0)await cleanupUpload(store,job.uploadId,meta0.totalChunks);await store.delete(`jobs/${job.id}.zip`);return;
    }
    await patch(store,job,{phase:'deploying',message:'Direct-to-production mode: snapshot pushed. Waiting for Netlify production deploy…',commit:result.newCommit,previousCommit:result.previousCommit,git:result});
    const health=await waitForDeploy(result.newCommit);
    if(!health.ok){await patch(store,job,{phase:'rollback',message:'New deploy did not become healthy. Creating automatic rollback…'});const rollback=await rollbackCommit(cfg,result.previousCommit);const rollbackHealth=await waitForDeploy(rollback.newCommit);const entry={id:job.id,type:'install',status:'rolled-back',version:info.version,commit:result.newCommit,rollbackCommit:rollback.newCommit,previousCommit:result.previousCommit,completedAt:new Date().toISOString(),health,rollbackHealth};await appendHistory(store,entry);await patch(store,job,{status:'failed',phase:'rolled-back',message:'Update health check failed; previous release was automatically restored.',health,rollbackHealth,completedAt:entry.completedAt});return}
    const entry={id:job.id,type:'install',status:'completed',version:info.version,commit:result.newCommit,previousCommit:result.previousCommit,fileCount:info.fileCount,totalBytes:info.totalBytes,completedAt:new Date().toISOString(),health};await appendHistory(store,entry);await patch(store,job,{status:'completed',phase:'complete',message:`${info.version} deployed successfully.`,health,completedAt:entry.completedAt});
    const meta=await store.get(`uploads/${job.uploadId}/meta.json`,{type:'json'});if(meta)await cleanupUpload(store,job.uploadId,meta.totalChunks);await store.delete(`jobs/${job.id}.zip`);
  }catch(e){console.error('Owner update worker failed',e);await patch(store,job,{status:'failed',phase:'failed',message:e?.message||'Update failed.',error:e?.message||'Update failed.',completedAt:new Date().toISOString()})}
}
export const config={path:'/api/owner/update-worker'};
