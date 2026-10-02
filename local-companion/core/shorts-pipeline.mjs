import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export const STREAMYARD_SHORTS_PRESET = Object.freeze({
  id: 'streamyard-shorts-layered-v1',
  output: { width: 1080, height: 1920, fps: 30 },
  // Coordinates are normalized against a 16:9 StreamYard master.
  // The right-side talking-head/content region is the primary visual layer.
  main: { x: 0.43, y: 0.00, w: 0.57, h: 0.86 },
  // Bottom-right CTA/phone/arrow region is copied as an independent layer.
  cta: { x: 0.54, y: 0.62, w: 0.46, h: 0.38 },
  background: { blur: 32, dim: 0.55 },
  safe: { top: 90, right: 44, bottom: 110, left: 44 },
});

function clamp(n, min, max){ return Math.max(min, Math.min(max, n)); }

export function parseTimecode(value){
  const raw=String(value??'').trim();
  if(!raw) throw new Error('Missing timestamp.');
  if(/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const parts=raw.split(':').map(Number);
  if(parts.some(n=>!Number.isFinite(n)) || parts.length<2 || parts.length>3) throw new Error(`Invalid timestamp: ${raw}`);
  const sec=parts.length===3 ? parts[0]*3600+parts[1]*60+parts[2] : parts[0]*60+parts[1];
  if(sec<0) throw new Error(`Invalid timestamp: ${raw}`);
  return sec;
}

export function parseTimestampBatch(input){
  const lines=Array.isArray(input)?input:String(input||'').split(/\r?\n/);
  const clips=[];
  for(const line0 of lines){
    const line=String(line0||'').trim();
    if(!line || line.startsWith('#')) continue;
    const m=line.match(/^(?:(.+?)\s*[:|]\s*)?([0-9:.]+)\s*(?:-|–|—|to)\s*([0-9:.]+)(?:\s*[|:]\s*(.+))?$/i);
    if(!m) throw new Error(`Could not parse timestamp line: ${line}`);
    const start=parseTimecode(m[2]), end=parseTimecode(m[3]);
    if(end<=start) throw new Error(`End must be after start: ${line}`);
    if(end-start>180) throw new Error(`Short exceeds 180 seconds: ${line}`);
    const label=(m[4]||m[1]||`short-${clips.length+1}`).trim().replace(/[^a-z0-9 _-]/gi,'').slice(0,80) || `short-${clips.length+1}`;
    clips.push({index:clips.length+1,label,start,end,duration:end-start});
  }
  if(!clips.length) throw new Error('No timestamps found.');
  if(clips.length>30) throw new Error('Maximum 30 clips per batch.');
  return clips;
}

function cropPx(region, sw, sh){
  const x=Math.round(clamp(region.x,0,1)*sw);
  const y=Math.round(clamp(region.y,0,1)*sh);
  const w=Math.max(2,Math.round(clamp(region.w,0.02,1)*sw/2)*2);
  const h=Math.max(2,Math.round(clamp(region.h,0.02,1)*sh/2)*2);
  return {x:Math.min(x,sw-w),y:Math.min(y,sh-h),w,h};
}

export function buildLayeredFilter({sourceWidth=1920,sourceHeight=1080,preset=STREAMYARD_SHORTS_PRESET}={}){
  const W=preset.output.width,H=preset.output.height;
  const main=cropPx(preset.main,sourceWidth,sourceHeight);
  const cta=cropPx(preset.cta,sourceWidth,sourceHeight);
  const ctaW=1000;
  const ctaH=Math.max(2,Math.round((cta.h/cta.w)*ctaW/2)*2);
  const mainW=1080;
  const mainH=1390;
  const ctaY=Math.min(H-preset.safe.bottom-ctaH, 1430);
  const bg=`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=luma_radius=${preset.background.blur}:luma_power=1,colorchannelmixer=rr=${preset.background.dim}:gg=${preset.background.dim}:bb=${preset.background.dim}[bg]`;
  const fg=`[0:v]crop=${main.w}:${main.h}:${main.x}:${main.y},scale=${mainW}:${mainH}:force_original_aspect_ratio=decrease,pad=${mainW}:${mainH}:(ow-iw)/2:(oh-ih)/2:color=black@0[main]`;
  const ctaLayer=`[0:v]crop=${cta.w}:${cta.h}:${cta.x}:${cta.y},scale=${ctaW}:${ctaH}:force_original_aspect_ratio=decrease[cta]`;
  const compose=`[bg][main]overlay=0:60[tmp];[tmp][cta]overlay=(W-w)/2:${ctaY}:format=auto[outv]`;
  return {filter:[bg,fg,ctaLayer,compose].join(';'),main,cta,ctaY,ctaSize:{w:ctaW,h:ctaH}};
}

function run(cmd,args,{cwd}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(cmd,args,{cwd,stdio:['ignore','pipe','pipe']});
    let out='',err='';
    child.stdout.on('data',d=>out+=String(d));
    child.stderr.on('data',d=>err+=String(d));
    child.on('error',reject);
    child.on('close',code=>code===0?resolve({out,err}):reject(new Error(`${cmd} exited ${code}: ${err.slice(-3000)}`)));
  });
}

export async function renderLayeredShort({sourcePath,outputPath,start,end,preset=STREAMYARD_SHORTS_PRESET,ffmpeg='ffmpeg'}){
  if(!sourcePath||!outputPath) throw new Error('sourcePath and outputPath are required.');
  if(!(end>start)) throw new Error('Valid start/end timestamps are required.');
  const {filter}=buildLayeredFilter({preset});
  await mkdir(path.dirname(outputPath),{recursive:true});
  const args=[
    '-hide_banner','-y','-ss',String(start),'-to',String(end),'-i',sourcePath,
    '-filter_complex',filter,
    '-map','[outv]','-map','0:a?',
    '-r',String(preset.output.fps),
    '-c:v','libx264','-preset','medium','-crf','19',
    '-c:a','aac','-b:a','192k',
    '-movflags','+faststart',
    '-pix_fmt','yuv420p',
    outputPath,
  ];
  await run(ffmpeg,args);
  return {outputPath,start,end,preset:preset.id};
}

export async function renderTimestampBatch({sourcePath,timestamps,outputDir,prefix='short',preset=STREAMYARD_SHORTS_PRESET,ffmpeg='ffmpeg'}){
  const clips=parseTimestampBatch(timestamps);
  const dir=outputDir||path.join(os.homedir(),'AethexFlow','outputs');
  const outputs=[];
  for(const clip of clips){
    const safe=clip.label.toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9_-]/g,'').slice(0,60)||String(clip.index);
    const outputPath=path.join(dir,`${prefix}-${String(clip.index).padStart(2,'0')}-${safe}.mp4`);
    outputs.push(await renderLayeredShort({sourcePath,outputPath,start:clip.start,end:clip.end,preset,ffmpeg}));
  }
  const manifest={schema:'aethexflow.shorts-batch.v1',preset:preset.id,sourcePath,createdAt:new Date().toISOString(),outputs};
  await writeFile(path.join(dir,`${prefix}-manifest.json`),JSON.stringify(manifest,null,2));
  return manifest;
}
