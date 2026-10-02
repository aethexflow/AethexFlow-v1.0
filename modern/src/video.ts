// The Netlify server path is a small-clip beta. Keep it below platform buffered
// payload/time limits; normal users should prefer the local browser export.
async function postVideo(body: Record<string, unknown>) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 58000);
  try {
    const r = await fetch('/api/video', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', signal: ctl.signal, body: JSON.stringify(body) });
    const text = await r.text(); let d: any = {}; try { d = text ? JSON.parse(text) : {}; } catch { d = { text }; }
    if (!r.ok) throw new Error(d.error || d.message || `Request failed (${r.status})`);
    return d;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Small-clip MP4 export timed out. Use Local Export or a shorter clip.');
    throw e;
  } finally { clearTimeout(timer); }
}


async function localBridge(path:string, options:RequestInit={}, timeoutMs=8000){
  const sess=sessionStorage.getItem('aethex.bridge.session')||'';
  if(!sess)throw new Error('Pair the Aethex Local Browser Bridge first.');
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),Math.max(3000,timeoutMs));
  try{
    const r=await fetch('http://127.0.0.1:47321'+path,{...options,headers:{'content-type':'application/json','X-Aethex-Session':sess,...(options.headers||{})},signal:ctl.signal});
    const text=await r.text();let d:any={};try{d=text?JSON.parse(text):{}}catch{d={text}};
    if(!r.ok)throw new Error(d.error||('Local bridge request failed ('+r.status+')'));return d;
  }finally{clearTimeout(timer)}
}
async function renderJob(path:string, init:RequestInit={}){
  const r=await fetch(path,{credentials:'same-origin',...init,headers:{'content-type':'application/json',...(init.headers||{})}});
  const text=await r.text();let d:any={};try{d=text?JSON.parse(text):{}}catch{d={text}};if(!r.ok)throw new Error(d.error||('Render job request failed ('+r.status+')'));return d;
}
function sleep(ms:number){return new Promise(r=>setTimeout(r,ms))}
function esc(value:string){const map:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};return String(value).replace(/[&<>"']/g,ch=>map[ch]||ch)}

let sourceUrl = '';
let logoUrl = '';
let dubAudioUrl = '';
let dubAudioFile: File | undefined;
let sourceFile: File | undefined;
let logoFile: File | undefined;

const readData = (f: File) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result || ''));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(f);
});

const pickMime = () => ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
  .find(x => MediaRecorder.isTypeSupported(x)) || '';

function dims(v: HTMLVideoElement, ratio: string) {
  const sw = v.videoWidth || 1280, sh = v.videoHeight || 720;
  let r = sw / sh;
  if (ratio === '16:9') r = 16 / 9;
  if (ratio === '9:16') r = 9 / 16;
  if (ratio === '1:1') r = 1;
  if (ratio === '4:3') r = 4 / 3;
  let w = Math.min(1280, sw), h = Math.round(w / r);
  if (h > 1280) { h = 1280; w = Math.round(h * r); }
  w = Math.max(2, Math.round(w / 2) * 2); h = Math.max(2, Math.round(h / 2) * 2);
  return { w, h };
}

function drawFit(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, w: number, h: number, fit: string) {
  const sw = v.videoWidth, sh = v.videoHeight; if (!sw || !sh) return;
  const scale = fit === 'contain' ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
  const dw = sw * scale, dh = sh * scale, dx = (w - dw) / 2, dy = (h - dh) / 2;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.drawImage(v, dx, dy, dw, dh);
}

async function seek(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < .04) return;
  await new Promise<void>((res, rej) => {
    const clean = () => { v.removeEventListener('seeked', ok); v.removeEventListener('error', bad); };
    const ok = () => { clean(); res(); };
    const bad = () => { clean(); rej(new Error('Could not seek video')); };
    v.addEventListener('seeked', ok, { once: true }); v.addEventListener('error', bad, { once: true }); v.currentTime = t;
  });
}

function drawOverlay(ctx: CanvasRenderingContext2D, frame: HTMLVideoElement, w: number, h: number, fit: string,
  logoImg: HTMLImageElement, text: string, textPos: string) {
  drawFit(ctx, frame, w, h, fit);
  if (logoUrl && logoImg.complete) {
    const max = w * .18;
    const s = logoImg.naturalWidth ? Math.min(max / logoImg.naturalWidth, max / logoImg.naturalHeight, 1) : 1;
    const lw = logoImg.naturalWidth * s, lh = logoImg.naturalHeight * s;
    ctx.drawImage(logoImg, w - lw - 24, 24, lw, lh);
  }
  if (text.trim()) {
    ctx.font = `700 ${Math.max(26, Math.round(w / 28))}px system-ui`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const y = textPos === 'top' ? h * .12 : textPos === 'center' ? h * .5 : h * .88;
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(text, w / 2, y, w * .9);
    ctx.fillStyle = '#fff'; ctx.fillText(text, w / 2, y, w * .9);
  }
}

/** Frontend routes reuse the existing Video Studio; never reload its user-selected media on mode changes. */
export function applyVideoMode(mode:string){
 const el=document.querySelector<HTMLElement>('#view-video');if(!el)return;
 const shorts=mode==='shorts',dubbing=mode==='dubbing';
 el.dataset.videoMode=shorts?'shorts':dubbing?'dubbing':'edit';
 const ratio=el.querySelector<HTMLSelectElement>('#veRatio'),fit=el.querySelector<HTMLSelectElement>('#veFit');
 if(shorts&&ratio&&fit){ratio.value='9:16';fit.value='cover';ratio.dispatchEvent(new Event('input'));}
 if(shorts){const video=el.querySelector<HTMLVideoElement>('#veVideo'),start=el.querySelector<HTMLInputElement>('#veStart'),end=el.querySelector<HTMLInputElement>('#veEnd');if(video&&video.duration&&start&&end){start.value='0';end.value=String(Math.min(59,video.duration));}}
 const batch=el.querySelector<HTMLElement>('#veBatchShorts');if(batch)batch.hidden=!shorts;
 for(const button of el.querySelectorAll<HTMLButtonElement>('[data-video-mode]'))button.setAttribute('aria-pressed',String(button.dataset.videoMode===el.dataset.videoMode));
 el.querySelector<HTMLElement>('#veModeHint')!.textContent=shorts?'Shorts Creator: 9:16, crop-to-fill and up to 3-minute local clips; choose timestamps and export WebM. Automated highlight detection is not included.':dubbing?'Dubbing Studio: load a video and your own time-aligned translated audio. Choose dubbed track or mix. Neural transcription/translation/voice synthesis needs a separately configured server.':'Core local Video Studio: trim, resize, title/logo and export.';
}

export function renderVideo(el: HTMLElement) {
  el.innerHTML = `<div class="content-head"><span class="eyebrow">AETHEX VIDEO STUDIO</span><h1>Local-first video editor</h1><p>Trim, resize, overlay and export in the browser. No upload is required for the core editor.</p></div><nav class="row wrap" aria-label="Video workflows"><button type="button" class="ghost" data-video-mode="edit" aria-pressed="true">Video Editor</button><button type="button" class="ghost" data-video-mode="shorts" aria-pressed="false">Shorts Creator</button><button type="button" class="ghost" data-video-mode="dubbing" aria-pressed="false">Dubbing Studio</button></nav><p class="status" id="veModeHint">Choose an existing local editor workflow.</p><div class="studio-grid video-studio"><section class="panel"><label class="drop-zone" id="veDrop"><b>Choose video</b><span>MP4/WebM/MOV supported when your browser can decode it</span><input id="veFile" type="file" accept="video/*" hidden></label><video id="veVideo" controls playsinline></video><div class="form-grid"><label>Start (sec)<input id="veStart" type="number" min="0" step="0.1" value="0"></label><label>End (sec)<input id="veEnd" type="number" min="0" step="0.1" value="0"></label><label>Aspect<select id="veRatio"><option value="source">Source</option><option>16:9</option><option>9:16</option><option>1:1</option><option>4:3</option></select></label><label>Fit<select id="veFit"><option value="contain">Fit</option><option value="cover">Crop to fill</option></select></label><label>Volume<input id="veVolume" type="range" min="0" max="1" step="0.05" value="1"></label><label>Text position<select id="veTextPos"><option value="bottom">Bottom</option><option value="center">Center</option><option value="top">Top</option></select></label></div><label class="field"><span>Text overlay</span><input id="veText" placeholder="Optional title / caption"></label><label class="field"><span>Logo overlay</span><input id="veLogo" type="file" accept="image/*"></label><section class="panel" id="veBatchShorts" hidden><h3>Timestamp Batch Shorts</h3><p class="status">Paste all timestamp ranges at once. Choose any completed video downloaded through the paired Aethex browser. Aethex renders professional 1080×1920 MP4 Shorts locally with source-aware framing, high-quality encoding, audio normalization and output QA.</p><label class="field"><span>Source video</span><div class="row"><select id="veBatchSource"><option value="">Choose a downloaded video…</option></select><button class="ghost" id="veBatchRefresh" type="button">Refresh</button></div></label><label class="field"><span>Timestamps + optional clip changes</span><textarea id="veBatchTimestamps" rows="7" placeholder="00:12 - 00:36\nHook | 01:05 - 01:42 | focus right zoom 1.2\n02:10 - 02:44 | phone hide"></textarea></label><label class="field"><span>Output prefix</span><input id="veBatchPrefix" value="short"></label><label class="field"><span>Drive destination folder (one-time setup)</span><input id="veDriveFolder" placeholder="e.g. Client Shorts"></label><button class="primary" id="veBatchRun" type="button">Render & upload to Drive</button><div class="status" id="veBatchStatus">Local Companion + FFmpeg/FFprobe + connected Google Drive required. Source can come from any site downloaded through the paired browser.</div></section><section class="panel" aria-label="Dubbing track"><h3>Dubbing audio track</h3><p class="status">Use audio you own/are permitted to use, aligned to the original video timeline. No microphone, third-party transcription or cloud upload is performed by this local workflow.</p><label class="field">Translated/dubbed audio (optional)<input id="veDubFile" type="file" accept="audio/*"></label><label class="field">Export audio track<select id="veAudioMode"><option value="original">Original audio</option><option value="dubbed">Dubbed audio only</option><option value="mix">Dubbed + quiet original (25%)</option></select></label><div class="status" id="veDubStatus">Select an audio file to enable dubbed export.</div></section><button class="primary" id="veExport">Export locally</button><details class="advanced video-server-beta"><summary>Small-clip MP4 export (beta)</summary><p class="status">Optional server route for very small clips only. Keep the source under 4 MB; larger videos should use Local Export.</p><button class="ghost" id="veServerExport" type="button">Export small clip as MP4</button></details><div class="status" id="veStatus">Local export uses browser media APIs and keeps the source on this device. Long clips export in roughly real time.</div><progress id="veProgress" max="100" value="0" hidden></progress></section><section class="preview-panel"><canvas id="veCanvas"></canvas><div class="status" id="veInfo">Load a video to preview the output frame.</div></section></div>`;

  const file = el.querySelector<HTMLInputElement>('#veFile')!, video = el.querySelector<HTMLVideoElement>('#veVideo')!;
  const canvas = el.querySelector<HTMLCanvasElement>('#veCanvas')!, ctx = canvas.getContext('2d')!;
  const status = el.querySelector<HTMLElement>('#veStatus')!, progress = el.querySelector<HTMLProgressElement>('#veProgress')!;
  const ratio = el.querySelector<HTMLSelectElement>('#veRatio')!, fit = el.querySelector<HTMLSelectElement>('#veFit')!;
  const text = el.querySelector<HTMLInputElement>('#veText')!, textPos = el.querySelector<HTMLSelectElement>('#veTextPos')!;
  const vol = el.querySelector<HTMLInputElement>('#veVolume')!, logo = el.querySelector<HTMLInputElement>('#veLogo')!;
  const logoImg = new Image();
  const dubInput=el.querySelector<HTMLInputElement>('#veDubFile')!,audioMode=el.querySelector<HTMLSelectElement>('#veAudioMode')!;
  const previewDub=new Audio();previewDub.preload='metadata';
  const dubStatus=el.querySelector<HTMLElement>('#veDubStatus')!;
  const syncPreviewAudio=()=>{if(!dubAudioUrl||audioMode.value==='original')return;video.volume=audioMode.value==='mix'?.25:0;previewDub.volume=1;if(Math.abs(previewDub.currentTime-video.currentTime)>.35&&Number.isFinite(previewDub.duration)&&previewDub.duration>video.currentTime)previewDub.currentTime=video.currentTime;};
  dubInput.onchange=()=>{const f=dubInput.files?.[0];previewDub.pause();if(dubAudioUrl)URL.revokeObjectURL(dubAudioUrl);dubAudioFile=f;dubAudioUrl=f?URL.createObjectURL(f):'';previewDub.src=dubAudioUrl;dubStatus.textContent=f?`Loaded ${f.name}. Select Dubbed or Mix to export this track. Source timestamps must match.`:'No dubbed track loaded.';syncPreviewAudio();};
  audioMode.onchange=()=>{previewDub.pause();video.volume=audioMode.value==='original'?Number(vol.value):audioMode.value==='mix'?.25:0;dubStatus.textContent=audioMode.value==='original'?'Original audio selected.':dubAudioFile?`Selected ${audioMode.value} audio using ${dubAudioFile.name}.`:'Choose a translated audio file first.';};
  video.addEventListener('play',()=>{if(dubAudioUrl&&audioMode.value!=='original'){syncPreviewAudio();void previewDub.play().catch(()=>{dubStatus.textContent='Browser blocked dubbed preview playback. Press Play again.';});}});
  video.addEventListener('pause',()=>previewDub.pause());
  video.addEventListener('seeking',()=>syncPreviewAudio());
  el.querySelectorAll<HTMLButtonElement>('[data-video-mode]').forEach(b=>b.onclick=()=>{const u=new URL(location.href);u.searchParams.set('mode',b.dataset.videoMode||'edit');history.replaceState({},'',u.pathname+u.search);applyVideoMode(b.dataset.videoMode||'edit');});

  const renderFrame = () => {
    if (!video.videoWidth) return;
    const d = dims(video, ratio.value); canvas.width = d.w; canvas.height = d.h;
    drawOverlay(ctx, video, d.w, d.h, fit.value, logoImg, text.value, textPos.value);
    el.querySelector<HTMLElement>('#veInfo')!.textContent = `${d.w}×${d.h} preview · source ${video.videoWidth}×${video.videoHeight}`;
  };

  file.onchange = () => {
    const f = file.files?.[0]; if (!f) return;
    sourceFile = f;
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = URL.createObjectURL(f); video.src = sourceUrl;
    status.textContent = `Loaded ${f.name} · ${(f.size / 1048576).toFixed(1)} MB`;
    video.onloadedmetadata = () => { el.querySelector<HTMLInputElement>('#veEnd')!.value = String(Math.round(video.duration * 10) / 10); applyVideoMode(el.dataset.videoMode||'edit'); renderFrame(); };
    video.ontimeupdate = () => {renderFrame();syncPreviewAudio()};
  };
  el.querySelector<HTMLElement>('#veDrop')!.onclick = () => file.click();
  logo.onchange = () => { const f = logo.files?.[0]; if (!f) return; logoFile = f; if (logoUrl) URL.revokeObjectURL(logoUrl); logoUrl = URL.createObjectURL(f); logoImg.src = logoUrl; logoImg.onload = renderFrame; };
  [ratio, fit, text, textPos].forEach(x => x.addEventListener('input', renderFrame));
  vol.oninput = () => {if(audioMode.value==='original')video.volume=Number(vol.value);};
  applyVideoMode(new URLSearchParams(location.search).get('mode')||'edit');

  el.querySelector<HTMLElement>('#veExport')!.onclick = async () => {
    if (!sourceUrl || !video.duration) return status.textContent = 'Load a video first.';
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) return status.textContent = 'This browser cannot export locally with MediaRecorder/canvas capture.';
    const start = Math.max(0, Number(el.querySelector<HTMLInputElement>('#veStart')!.value) || 0);
    const end = Math.min(video.duration, Number(el.querySelector<HTMLInputElement>('#veEnd')!.value) || video.duration);
    if (end <= start) return status.textContent = 'End time must be after start time.';
    if(el.dataset.videoMode==='shorts'&&end-start>180)return status.textContent='This Shorts preset supports up to 180 seconds. Choose a shorter segment.';
    if(audioMode.value!=='original'&&!dubAudioUrl)return status.textContent='Add a dubbed audio file before selecting dubbed export.';
    const mime = pickMime(); if (!mime) return status.textContent = 'No supported WebM recorder was found in this browser.';

    progress.hidden = false; progress.value = 0; status.textContent = 'Preparing local export…';
    const ev = document.createElement('video'); ev.src = sourceUrl; ev.preload = 'auto'; ev.playsInline = true; ev.muted = false;
    let ac: AudioContext | undefined, stream: MediaStream | undefined, rec: MediaRecorder | undefined, dubExport:HTMLAudioElement|undefined;
    let stopped = false, audioCaptured = false;
    try {
      await new Promise<void>((res, rej) => { ev.onloadedmetadata = () => res(); ev.onerror = () => rej(new Error('Could not load video for export')); });
      await seek(ev, start);
      if(audioMode.value!=='original'){
        dubExport=new Audio(dubAudioUrl);dubExport.preload='auto';
        await new Promise<void>((res,rej)=>{dubExport!.onloadedmetadata=()=>res();dubExport!.onerror=()=>rej(new Error('Dubbed audio could not be decoded.'))});
        if(!Number.isFinite(dubExport.duration)||dubExport.duration<end-.2)throw Error('Dubbed track is shorter than the selected source timeline. Supply a complete, time-aligned audio track.');
        dubExport.currentTime=start;
      }
      const d = dims(ev, ratio.value); canvas.width = d.w; canvas.height = d.h;
      stream = canvas.captureStream(30);

      try {
        ac = new AudioContext();
        const src = ac.createMediaElementSource(ev), gain = ac.createGain(), dest = ac.createMediaStreamDestination();
        gain.gain.value = audioMode.value==='original'?Number(vol.value):audioMode.value==='mix'?.25:0;
        src.connect(gain);gain.connect(dest);
        if(dubExport){const dubbed=ac.createMediaElementSource(dubExport),dubGain=ac.createGain();dubGain.gain.value=1;dubbed.connect(dubGain);dubGain.connect(dest);}
        // Media sources only connect to the captured destination, never to speakers during export.
        dest.stream.getAudioTracks().forEach(t => stream!.addTrack(t));
        await ac.resume(); audioCaptured = dest.stream.getAudioTracks().length > 0;
      } catch(err) {if(dubExport)throw Error(`Dubbed audio capture failed: ${(err as Error).message}`);audioCaptured = false; }

      const chunks: BlobPart[] = [];
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise<Blob>((resolve, reject) => {
        rec!.onstop = () => resolve(new Blob(chunks, { type: mime }));
        rec!.onerror = () => reject(new Error('Browser recorder failed during export.'));
      });
      const stop = () => { if (stopped) return; stopped = true; try { ev.pause();dubExport?.pause();if (rec?.state !== 'inactive') rec?.stop(); } catch {} };

      rec.start(500);
      try { await ev.play(); if(dubExport)await dubExport.play(); }
      catch { stop(); throw new Error('Browser blocked local playback required for export. Click the page once, then try Export again.'); }

      status.textContent = audioCaptured ? (dubExport?'Exporting local video with user-supplied dubbed track…':'Exporting locally with audio…') : 'Audio capture unavailable; exporting video-only…';
      const tick = () => {
        if (stopped) return;
        drawOverlay(ctx, ev, d.w, d.h, fit.value, logoImg, text.value, textPos.value);
        progress.value = Math.max(0, Math.min(100, ((ev.currentTime - start) / (end - start)) * 100));
        if (ev.currentTime >= end || ev.ended) stop(); else requestAnimationFrame(tick);
      };
      tick();
      const blob = await done;
      if (!blob.size) throw new Error('The browser produced an empty export. Try a shorter clip or another Chromium-based browser.');
      progress.value = 100;
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `aethexflow-${el.dataset.videoMode==='shorts'?'short':dubExport?'dubbed':'edit'}-${Date.now()}.webm`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 15000);
      status.textContent = `Exported locally · ${(blob.size / 1048576).toFixed(1)} MB · ${mime.includes('vp9') ? 'VP9' : 'WebM'}${audioCaptured ? ' + audio' : ' · video-only'}`;
    } catch (err) {
      status.textContent = err instanceof Error ? err.message : 'Local export failed.';
      try { if (rec?.state !== 'inactive') rec?.stop(); } catch {}
    } finally {
      try { ev.pause();dubExport?.pause(); } catch {}
      stream?.getTracks().forEach(t => t.stop());
      await ac?.close().catch(() => {});
      if (progress.value < 100) { progress.value = 0; progress.hidden = true; }
    }
  };


  const batchRun=el.querySelector<HTMLButtonElement>('#veBatchRun')!,batchTimes=el.querySelector<HTMLTextAreaElement>('#veBatchTimestamps')!,batchPrefix=el.querySelector<HTMLInputElement>('#veBatchPrefix')!,batchFolder=el.querySelector<HTMLInputElement>('#veDriveFolder')!,batchSource=el.querySelector<HTMLSelectElement>('#veBatchSource')!,batchRefresh=el.querySelector<HTMLButtonElement>('#veBatchRefresh')!,batchStatus=el.querySelector<HTMLElement>('#veBatchStatus')!;
  batchFolder.value=localStorage.getItem('aethex.shorts.driveFolder')||'';
  batchFolder.onchange=()=>localStorage.setItem('aethex.shorts.driveFolder',batchFolder.value.trim());
  const refreshBatchSources=async()=>{
    batchRefresh.disabled=true;try{const local=await localBridge('/browser/downloads');const files=(Array.isArray(local.downloads)?local.downloads:[]).filter((x:any)=>x.complete&&/\.(?:mp4|mov|m4v|webm|mkv)$/i.test(String(x.name||'')));const current=batchSource.value;batchSource.innerHTML='<option value="">Choose a downloaded video…</option>'+files.map((x:any)=>'<option value="'+esc(String(x.name||''))+'">'+esc(String(x.name||''))+' · '+Math.max(1,Math.round(Number(x.size||0)/1048576))+' MB</option>').join('');if(current&&files.some((x:any)=>x.name===current))batchSource.value=current;batchStatus.textContent=files.length?files.length+' source video(s) available.':'No completed browser-downloaded videos found.';}catch(err){batchStatus.textContent=err instanceof Error?err.message:'Could not read local downloads.'}finally{batchRefresh.disabled=false}
  };
  batchRefresh.onclick=()=>void refreshBatchSources();void refreshBatchSources();
  batchRun.onclick=async()=>{
    const timestamps=batchTimes.value.trim(),sourceName=batchSource.value;if(!sourceName){batchStatus.textContent='Choose a source video first.';return}if(!timestamps){batchStatus.textContent='Paste one or more timestamp ranges first.';return}
    let renderedCount=0;batchRun.disabled=true;batchStatus.textContent='Queuing professional 9:16 render…';
    try{
      const created=await renderJob('/api/render/jobs',{method:'POST',body:JSON.stringify({kind:'video',payload:{workflow:'professional-video-edit-v2',sourceKind:'browser-download',sourceName,timestamps,prefix:batchPrefix.value.trim()||'short'}})});
      const id=created.job?.id;if(!id)throw new Error('Render queue returned no job id.');
      batchStatus.textContent='Queued '+id+'. Professional render + QA running locally…';
      for(let i=0;i<160;i++){
        await sleep(2500);const state=await renderJob('/api/render/jobs/'+encodeURIComponent(id));const job=state.job||{};
        if(job.status==='completed'){
          const outputs=Array.isArray(job.result?.outputs)?job.result.outputs:[];renderedCount=outputs.length;if(!outputs.length)throw new Error('Render completed without output files.');
          if(outputs.some((x:any)=>x.qa!=='passed'))throw new Error('One or more outputs did not pass professional QA.');
          batchStatus.textContent='Rendered '+outputs.length+' QA-passed Short(s). Preparing Drive upload…';
          const folderName=batchFolder.value.trim();localStorage.setItem('aethex.shorts.driveFolder',folderName);let folderId='';
          if(folderName){
            const found=await renderJob('/api/connectors/action',{method:'POST',body:JSON.stringify({provider:'google-drive',action:'search',params:{query:folderName,limit:30}})});
            const folders=(found.items||[]).filter((x:any)=>x.mimeType==='application/vnd.google-apps.folder');const exact=folders.find((x:any)=>String(x.name||'').toLowerCase()===folderName.toLowerCase())||folders[0];if(!exact?.id)throw new Error('Drive folder not found: '+folderName);folderId=String(exact.id);
          }
          const uploaded:any[]=[];
          for(const out of outputs){
            const params={name:String(out.name),size:Number(out.size),mimeType:'video/mp4',...(folderId?{folderId}:{})};
            const approval=await renderJob('/api/connectors/approval',{method:'POST',body:JSON.stringify({provider:'google-drive',action:'begin_video_upload',params})});
            const session=await renderJob('/api/connectors/action',{method:'POST',body:JSON.stringify({provider:'google-drive',action:'begin_video_upload',params,approvalToken:approval.approvalToken})});const uploadUrl=session.upload?.uploadUrl;if(!uploadUrl)throw new Error('Drive did not return an upload session.');
            batchStatus.textContent='Uploading '+out.name+' to Drive…';const done=await localBridge('/workflow/drive-upload',{method:'POST',body:JSON.stringify({jobId:id,name:out.name,size:out.size,uploadUrl})},30*60*1000);uploaded.push(done.drive||{name:out.name});
          }
          batchStatus.textContent='Completed: '+outputs.length+' professional Short(s) rendered, QA-passed and uploaded to Google Drive.';return
        }
        if(['failed','submit_failed'].includes(job.status))throw new Error(job.error||'Professional video render failed.');batchStatus.textContent=(job.stage||job.status||'Working')+' · '+Number(job.progress||0)+'%';
      }
      throw new Error('Render is still pending. Keep Local Companion running and check the job again.');
    }catch(err){batchStatus.textContent=(renderedCount?'Rendered '+renderedCount+' Short(s), but Drive upload did not finish: ':'')+(err instanceof Error?err.message:'Timestamp batch workflow failed.')}finally{batchRun.disabled=false}
  };
  el.querySelector<HTMLElement>('#veServerExport')!.onclick = async () => {
    if (!sourceFile || !video.duration) return status.textContent = 'Load a video first.';
    if(audioMode.value!=='original')return status.textContent='The small-clip MP4 backend cannot preserve the dubbed track. Use Local Export (WebM); no silent original-audio substitution.';
    const start = Math.max(0, Number(el.querySelector<HTMLInputElement>('#veStart')!.value) || 0);
    const end = Math.min(video.duration, Number(el.querySelector<HTMLInputElement>('#veEnd')!.value) || video.duration);
    if (end <= start) return status.textContent = 'End time must be after start time.';
    if (sourceFile.size > 4 * 1048576) return status.textContent = 'Small-clip MP4 export accepts sources under 4 MB. Use Local Export for larger videos.';

    status.textContent = 'Uploading to Aethex Video Engine\u2026'; progress.hidden = false; progress.value = 10;
    try {
      const sourceData = await readData(sourceFile);
      const operations: Record<string, unknown>[] = [];
      if (start > 0 || end < video.duration) operations.push({ type: 'trim', start, end });
      if (ratio.value !== 'source') operations.push({ type: 'resize', ratio: ratio.value, fit: fit.value });
      if (text.value.trim()) operations.push({ type: 'textOverlay', text: text.value.trim(), position: textPos.value });
      if (logoFile) operations.push({ type: 'logoOverlay', imageData: await readData(logoFile) });
      if (Number(vol.value) !== 1) operations.push({ type: 'volume', level: Number(vol.value) });

      progress.value = 40; status.textContent = 'Rendering on the video engine\u2026';
      const d = await postVideo({ sourceData, operations });
      if (!d.dataUrl) throw new Error('Video engine returned no result.');
      progress.value = 100;
      const a = document.createElement('a');
      a.href = d.dataUrl; a.download = `aethexflow-edit-${Date.now()}.mp4`; a.click();
      status.textContent = `Exported via ${d.engine || 'Aethex Video Engine'} \u00b7 ${((d.bytes || 0) / 1048576).toFixed(1)} MB \u00b7 MP4`;
    } catch (err) {
      status.textContent = err instanceof Error ? err.message : 'Server export failed.';
    } finally {
      if (progress.value < 100) { progress.value = 0; progress.hidden = true; }
    }
  };
}
