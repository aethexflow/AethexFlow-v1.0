import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderTimestampBatch } from './core/shorts-pipeline.mjs';

const BASE = (process.env.AETHEX_CLOUD_BASE_URL || process.env.AETHEX_PUBLIC_SITE_URL || 'https://aethexflow.online').replace(/\/$/, '');
const KEY = process.env.AETHEX_LOCAL_COMPANION_KEY || '';
const ID = process.env.AETHEX_COMPANION_ID || `local-${crypto.randomUUID().slice(0,8)}`;
const INTERVAL = Math.max(10_000, Number(process.env.AETHEX_COMPANION_POLL_MS || 30000));
const OUTPUT_ROOT = process.env.AETHEX_SHORTS_OUTPUT_DIR || path.join(os.homedir(),'AethexFlow','outputs');

function sign(body){
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac('sha256', KEY).update(`${ts}.${body}`).digest('hex');
  return { 'X-Aethex-Timestamp': ts, 'X-Aethex-Signature': `sha256=${sig}` };
}

async function call(action, payload = {}){
  if(!KEY) throw new Error('AETHEX_LOCAL_COMPANION_KEY is required.');
  const body = JSON.stringify({ action, companionId: ID, ...payload });
  const res = await fetch(`${BASE}/api/local-companion/sync`, {
    method:'POST',
    headers:{ 'content-type':'application/json', 'authorization':`Bearer ${KEY}`, 'x-aethex-companion-id':ID, ...sign(body) },
    body,
  });
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error || `Cloud sync failed HTTP ${res.status}`);
  return data;
}

function safeSourceName(value){
  const name=path.basename(String(value||''));
  if(!name || !/\.(?:mp4|mov|m4v|webm|mkv)$/i.test(name)) throw new Error('A supported downloaded video filename is required.');
  return name;
}

function findBrowserDownloadedSource(sourceName){
  const wanted=safeSourceName(sourceName);
  const root=path.join(os.homedir(),'.aethexflow','downloads');
  if(!fs.existsSync(root)) throw new Error('Aethex browser Downloads folder does not exist.');
  const matches=[];
  for(const dir of fs.readdirSync(root,{withFileTypes:true})){
    if(!dir.isDirectory())continue;
    const p=path.join(root,dir.name,wanted);
    if(fs.existsSync(p) && fs.statSync(p).isFile()) matches.push({path:p,mtime:fs.statSync(p).mtimeMs});
  }
  if(!matches.length) throw new Error(`Downloaded source not found: ${wanted}`);
  return matches.sort((a,b)=>b.mtime-a.mtime)[0].path;
}

async function executeJob(job){
  const p=job?.payload||{};
  if(job?.kind!=='video' || !['professional-video-edit-v2','streamyard-shorts-layered-v1'].includes(p.workflow)) return {handled:false};
  if((p.sourceKind||'browser-download')!=='browser-download') throw new Error('This Local Companion build currently requires a browser-downloaded source file.');
  const sourcePath=findBrowserDownloadedSource(p.sourceName);
  const outputDir=path.join(OUTPUT_ROOT, String(job.id).replace(/[^a-z0-9_-]/gi,'-'));
  const manifest=await renderTimestampBatch({
    sourcePath,
    timestamps:p.timestamps,
    outputDir,
    prefix:String(p.prefix||'short').replace(/[^a-z0-9_-]/gi,'-').slice(0,40)||'short',
  });
  return {handled:true,result:{workflow:'professional-video-edit-v2',sourceKind:'browser-download',sourceName:path.basename(sourcePath),outputs:manifest.outputs.map(x=>({name:path.basename(x.outputPath),size:fs.statSync(x.outputPath).size,start:x.start,end:x.end,preset:x.preset,qa:x.qa?.qa||'passed',focus:x.focus,zoom:x.zoom}))}};
}

async function loop(){
  console.log(`[Aethex companion] polling ${BASE} as ${ID}`);
  await call('heartbeat', { capabilities:['render-poll','thumbnail-poll','local-files','browser-downloads','professional-video-edit-v2','ffmpeg','ffprobe'] });
  while(true){
    try{
      const data = await call('poll');
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      if(jobs.length) console.log(`[Aethex companion] received ${jobs.length} cloud job(s).`);
      for(const job of jobs){
        try{
          const out=await executeJob(job);
          if(!out.handled) continue;
          await call('result',{jobId:job.id,status:'completed',stage:'layered-shorts-rendered',progress:100,result:out.result});
          console.log(`[Aethex companion] completed layered Shorts job ${job.id}`);
        }catch(error){
          await call('result',{jobId:job.id,status:'failed',stage:'layered-shorts-failed',progress:0,error:String(error?.message||error).slice(0,1200)}).catch(()=>{});
          console.error(`[Aethex companion] job ${job.id} failed:`,error.message);
        }
      }
    }catch(error){
      console.error('[Aethex companion] poll failed:', error.message);
    }
    await new Promise(resolve=>setTimeout(resolve, INTERVAL));
  }
}

export { findBrowserDownloadedSource, executeJob };
if(process.env.NODE_ENV!=='test') loop().catch(error=>{ console.error(error); process.exit(1); });
