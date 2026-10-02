import { spawn } from 'node:child_process';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export const PROFESSIONAL_SHORTS_PRESET = Object.freeze({
  id:'professional-shorts-layered-v2',
  output:{width:1080,height:1920,fps:30},
  encode:{preset:'slow',crf:17,maxrate:'12M',bufsize:'24M',audioBitrate:'192k'},
  audio:{targetLufs:-14,truePeak:-1.5,lra:11},
  background:{blur:28,dim:0.46},
  overlayRegion:{x:0.54,y:0.62,w:0.46,h:0.38},
  safe:{top:96,right:48,bottom:132,left:48},
  quality:{minWidth:1080,minHeight:1920,maxAspectError:0.002,minDurationRatio:0.96},
});

export const STREAMYARD_SHORTS_PRESET = PROFESSIONAL_SHORTS_PRESET;

function clamp(n,min,max){return Math.max(min,Math.min(max,n))}
function run(cmd,args,{cwd}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(cmd,args,{cwd,stdio:['ignore','pipe','pipe']});let out='',err='';
    child.stdout.on('data',d=>out+=String(d));child.stderr.on('data',d=>err+=String(d));
    child.on('error',reject);child.on('close',code=>code===0?resolve({out,err}):reject(new Error(`${cmd} exited ${code}: ${err.slice(-4000)}`)));
  });
}

export function parseTimecode(value){
  const raw=String(value??'').trim();if(!raw)throw new Error('Missing timestamp.');
  if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);
  const parts=raw.split(':').map(Number);
  if(parts.some(n=>!Number.isFinite(n))||parts.length<2||parts.length>3)throw new Error(`Invalid timestamp: ${raw}`);
  const sec=parts.length===3?parts[0]*3600+parts[1]*60+parts[2]:parts[0]*60+parts[1];
  if(sec<0)throw new Error(`Invalid timestamp: ${raw}`);return sec;
}

function parseDirectives(raw=''){
  const text=String(raw||'').trim(),low=text.toLowerCase();
  let focus='center';
  if(/\b(right|focus right|crop right|speaker right)\b/.test(low))focus='right';
  else if(/\b(left|focus left|crop left|speaker left)\b/.test(low))focus='left';
  const zoomMatch=low.match(/\bzoom\s*[:=]?\s*(1(?:\.\d+)?|[2])\b/);
  const zoom=clamp(zoomMatch?Number(zoomMatch[1]):1.08,1,1.6);
  const overlays=/\b(preserve overlays|keep overlay|keep phone|keep cta|phone number|call today|arrow)\b/.test(low)
    && !/\b(hide|remove)\s+(?:the\s+)?(?:overlay|phone|cta|arrow)|(?:overlay|phone|cta|arrow).{0,12}\b(hide|remove)\b/.test(low);
  return {raw:text,focus,zoom,overlays};
}

export function parseTimestampBatch(input){
  const lines=Array.isArray(input)?input:String(input||'').split(/\r?\n/),clips=[];
  for(const line0 of lines){
    const line=String(line0||'').trim();if(!line||line.startsWith('#'))continue;
    const m=line.match(/^(?:(.+?)\s*[:|]\s*)?([0-9:.]+)\s*(?:-|–|—|to)\s*([0-9:.]+)(?:\s*[|:]\s*(.+))?$/i);
    if(!m)throw new Error(`Could not parse timestamp line: ${line}`);
    const start=parseTimecode(m[2]),end=parseTimecode(m[3]);if(end<=start)throw new Error(`End must be after start: ${line}`);
    if(end-start>180)throw new Error(`Short exceeds 180 seconds: ${line}`);
    const tail=(m[4]||'').trim(),head=(m[1]||'').trim();
    const label=(head||`short-${clips.length+1}`).replace(/[^a-z0-9 _-]/gi,'').slice(0,80)||`short-${clips.length+1}`;
    clips.push({index:clips.length+1,label,start,end,duration:end-start,directives:parseDirectives(tail)});
  }
  if(!clips.length)throw new Error('No timestamps found.');if(clips.length>30)throw new Error('Maximum 30 clips per batch.');return clips;
}

export async function probeMedia(file,ffprobe='ffprobe'){
  const r=await run(ffprobe,['-v','error','-show_entries','format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate','-of','json',file]);
  const data=JSON.parse(r.out||'{}'),video=(data.streams||[]).find(s=>s.codec_type==='video'),audio=(data.streams||[]).find(s=>s.codec_type==='audio');
  if(!video?.width||!video?.height)throw new Error('Source has no readable video stream.');
  return {duration:Number(data.format?.duration||0),width:Number(video.width),height:Number(video.height),videoCodec:video.codec_name||'',audioCodec:audio?.codec_name||'',hasAudio:Boolean(audio)};
}

function focusX(mode,sw,cropW){
  if(mode==='left')return 0;if(mode==='right')return Math.max(0,sw-cropW);return Math.max(0,Math.round((sw-cropW)/2));
}

export function buildLayeredFilter({sourceWidth=1920,sourceHeight=1080,directives={},preset=PROFESSIONAL_SHORTS_PRESET}={}){
  const W=preset.output.width,H=preset.output.height,focus=directives.focus||'center',zoom=clamp(Number(directives.zoom||1.08),1,1.6);
  const targetAspect=W/H;
  let cropH=sourceHeight/zoom,cropW=cropH*targetAspect;
  if(cropW>sourceWidth){cropW=sourceWidth/zoom;cropH=cropW/targetAspect}
  cropW=Math.max(2,Math.round(cropW/2)*2);cropH=Math.max(2,Math.round(cropH/2)*2);
  const x=focusX(focus,sourceWidth,cropW),y=Math.max(0,Math.round((sourceHeight-cropH)/2));
  const bg=`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=luma_radius=${preset.background.blur}:luma_power=1,colorchannelmixer=rr=${preset.background.dim}:gg=${preset.background.dim}:bb=${preset.background.dim}[bg]`;
  const fg=`[0:v]crop=${cropW}:${cropH}:${x}:${y},scale=${W}:${H}:flags=lanczos,unsharp=5:5:0.35:5:5:0.0[fg]`;
  const filters=[bg,fg],base='[bg][fg]overlay=0:0:format=auto';
  if(directives.overlays){
    const r=preset.overlayRegion,ox=Math.round(r.x*sourceWidth),oy=Math.round(r.y*sourceHeight),ow=Math.max(2,Math.round(r.w*sourceWidth/2)*2),oh=Math.max(2,Math.round(r.h*sourceHeight/2)*2);
    const layerW=W-preset.safe.left-preset.safe.right,layerH=Math.max(2,Math.round((oh/ow)*layerW/2)*2),layerY=Math.max(preset.safe.top,H-preset.safe.bottom-layerH);
    filters.push(`[0:v]crop=${ow}:${oh}:${Math.min(ox,sourceWidth-ow)}:${Math.min(oy,sourceHeight-oh)},scale=${layerW}:${layerH}:force_original_aspect_ratio=decrease:flags=lanczos[overlaycopy]`);
    filters.push(base+'[base];[base][overlaycopy]overlay=(W-w)/2:'+layerY+':format=auto[outv]');
    return {filter:filters.join(';'),crop:{x,y,w:cropW,h:cropH},focus,zoom,overlay:{x:Math.min(ox,sourceWidth-ow),y:Math.min(oy,sourceHeight-oh),w:ow,h:oh,outputY:layerY}};
  }
  filters.push(base+'[outv]');
  return {filter:filters.join(';'),crop:{x,y,w:cropW,h:cropH},focus,zoom,overlay:null};
}

export async function validateOutput({outputPath,expectedDuration,preset=PROFESSIONAL_SHORTS_PRESET,ffprobe='ffprobe'}){
  const p=await probeMedia(outputPath,ffprobe),q=preset.quality,ratio=p.width/p.height,target=preset.output.width/preset.output.height;
  const problems=[];
  if(p.width<q.minWidth||p.height<q.minHeight)problems.push(`resolution ${p.width}x${p.height}`);
  if(Math.abs(ratio-target)>q.maxAspectError)problems.push('aspect ratio');
  if(expectedDuration>1&&p.duration/expectedDuration<q.minDurationRatio)problems.push(`duration ${p.duration.toFixed(2)}s`);
  if(!p.videoCodec)problems.push('video codec');
  const s=await stat(outputPath);if(s.size<100000)problems.push('file size');
  if(problems.length)throw new Error(`Output QA failed: ${problems.join(', ')}`);
  return {...p,size:s.size,qa:'passed'};
}

export async function renderLayeredShort({sourcePath,outputPath,start,end,directives={},preset=PROFESSIONAL_SHORTS_PRESET,ffmpeg='ffmpeg',ffprobe='ffprobe'}){
  if(!sourcePath||!outputPath)throw new Error('sourcePath and outputPath are required.');if(!(end>start))throw new Error('Valid start/end timestamps are required.');
  const source=await probeMedia(sourcePath,ffprobe);if(source.duration&&end>source.duration+0.5)throw new Error(`Timestamp exceeds source duration (${source.duration.toFixed(1)}s).`);
  const {filter,crop,focus,zoom}=buildLayeredFilter({sourceWidth:source.width,sourceHeight:source.height,directives,preset});
  await mkdir(path.dirname(outputPath),{recursive:true});
  const audioFilter=`loudnorm=I=${preset.audio.targetLufs}:TP=${preset.audio.truePeak}:LRA=${preset.audio.lra}`;
  const args=['-hide_banner','-y','-ss',String(start),'-to',String(end),'-i',sourcePath,'-filter_complex',filter,'-map','[outv]','-map','0:a?','-r',String(preset.output.fps),'-c:v','libx264','-preset',preset.encode.preset,'-crf',String(preset.encode.crf),'-maxrate',preset.encode.maxrate,'-bufsize',preset.encode.bufsize,'-profile:v','high','-level','4.1','-pix_fmt','yuv420p'];
  if(source.hasAudio)args.push('-af',audioFilter,'-c:a','aac','-b:a',preset.encode.audioBitrate,'-ar','48000');else args.push('-an');
  args.push('-movflags','+faststart','-metadata','comment=AethexFlow professional Shorts render',outputPath);
  await run(ffmpeg,args);
  const qa=await validateOutput({outputPath,expectedDuration:end-start,preset,ffprobe});
  return {outputPath,start,end,preset:preset.id,focus,zoom,crop,qa};
}

export async function renderTimestampBatch({sourcePath,timestamps,outputDir,prefix='short',preset=PROFESSIONAL_SHORTS_PRESET,ffmpeg='ffmpeg',ffprobe='ffprobe'}){
  const clips=parseTimestampBatch(timestamps),dir=outputDir||path.join(os.homedir(),'AethexFlow','outputs'),outputs=[];
  for(const clip of clips){
    const safe=clip.label.toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9_-]/g,'').slice(0,60)||String(clip.index);
    const outputPath=path.join(dir,`${prefix}-${String(clip.index).padStart(2,'0')}-${safe}.mp4`);
    outputs.push(await renderLayeredShort({sourcePath,outputPath,start:clip.start,end:clip.end,directives:clip.directives,preset,ffmpeg,ffprobe}));
  }
  const manifest={schema:'aethexflow.shorts-batch.v2',preset:preset.id,source:path.basename(sourcePath),createdAt:new Date().toISOString(),outputs:outputs.map(x=>({...x,outputPath:path.basename(x.outputPath)}))};
  await writeFile(path.join(dir,`${prefix}-manifest.json`),JSON.stringify(manifest,null,2));return {...manifest,outputs};
}
