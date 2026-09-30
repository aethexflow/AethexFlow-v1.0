import { api } from './api.js';
import { imageDataToUpscalePayload, looksLikeImageFile, prepareImageData } from './image-utils.js';

let imageData='';
let lastOutputUrl:string|null=null;
function el<T extends HTMLElement>(root:HTMLElement,selector:string):T{return root.querySelector(selector) as T;}
function showImage(root:HTMLElement,source:string,alt:string,downloadName='aethex-image.png'){
  const preview=el<HTMLElement>(root,'#imPreview');preview.replaceChildren();
  const image=document.createElement('img');image.src=source;image.alt=alt;preview.append(image);
  const actions=document.createElement('div');actions.className='preview-actions';
  const download=document.createElement('a');download.className='ghost';download.textContent='Download image';download.href=source;download.download=downloadName;actions.append(download);preview.append(actions);
}
function validImageSource(value:unknown):string|null{
  const source=String(value||'');
  if(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(source))return source;
  try{const parsed=new URL(source);if(parsed.protocol==='https:')return parsed.href;}catch{}
  return null;
}

export function renderImage(root:HTMLElement){
  imageData='';if(lastOutputUrl){URL.revokeObjectURL(lastOutputUrl);lastOutputUrl=null;}
  root.innerHTML=`<div class="content-head"><span class="eyebrow">IMAGE STUDIO</span><h1>Create, edit and upscale images</h1><p>Choose an image, use AethexFlow editing, open Photopea when you need manual control, or run the built-in 2× quality upscaler.</p></div><div class="studio-grid"><section class="panel"><label class="field"><span>Prompt</span><textarea id="imPrompt" rows="5" placeholder="Describe the image or the change you want"></textarea></label><div class="form-grid"><label>Size<select id="imSize"><option>1024x1024</option><option>1024x768</option><option>768x1024</option><option>1536x864</option><option>864x1536</option></select></label><label>Quality<select id="imQuality"><option>medium</option><option>low</option><option>high</option></select></label></div><label class="drop-zone" id="imDrop" tabindex="0"><b>Choose or drop an image</b><span>PNG, JPEG, WebP and browser-decodable image formats</span><input id="imFile" type="file" accept="image/*" hidden></label><div class="row wrap"><button class="primary" id="imGo" type="button">Generate / Edit</button><button class="ghost" id="imUpscale" type="button">Upscale 2×</button><button class="ghost" id="imOpenPhotopea" type="button">Open Photopea</button></div><p class="status">Photopea is a separate external editor and receives an image only after you approve opening it. The AethexFlow 2× upscaler runs through the site backend and currently accepts images up to 512px per edge.</p><div class="status" id="imStatus" role="status" aria-live="polite">Choose an image or enter a prompt.</div></section><section class="preview-panel" id="imPreview"><div class="preview-empty">Image preview</div></section></div><section class="panel hidden" id="imEditorPanel"><div class="row between wrap"><div><span class="eyebrow">MANUAL EDITOR</span><h2>Photopea · external service</h2></div><div class="row wrap"><button class="ghost" id="imImport" type="button">Reload image</button><button class="primary" id="imExport" type="button">Use edited PNG</button><button class="ghost" id="imCloseEditor" type="button">Close editor</button></div></div><p class="status" id="imEditorStatus" role="status">Connecting to Photopea…</p><iframe id="imPhotopeaFrame" title="Photopea image editor" referrerpolicy="no-referrer" style="width:100%;height:min(74vh,760px);min-height:430px;border:1px solid var(--line);border-radius:12px;background:white" allow="clipboard-read; clipboard-write"></iframe></section>`;

  const file=el<HTMLInputElement>(root,'#imFile'),drop=el<HTMLElement>(root,'#imDrop'),status=el<HTMLElement>(root,'#imStatus'),editorPanel=el<HTMLElement>(root,'#imEditorPanel'),editorStatus=el<HTMLElement>(root,'#imEditorStatus'),frame=el<HTMLIFrameElement>(root,'#imPhotopeaFrame');
  let ready=false,pendingExport=false,active=true;

  const setReference=async(selected:File)=>{
    if(!looksLikeImageFile(selected))throw new Error('Choose an image file.');
    status.textContent=`Preparing ${selected.name}…`;
    imageData=await prepareImageData(selected,3_600_000);
    showImage(root,imageData,'Reference preview',selected.name.replace(/\.[^.]+$/,'')+'-preview.webp');
    status.textContent=`Reference ready: ${selected.name}. It remains in this browser until you submit an AI edit, upscale it, or send it to Photopea.`;
  };
  file.onchange=async()=>{const selected=file.files?.[0];if(!selected)return;try{await setReference(selected);}catch(error){imageData='';status.textContent=(error as Error).message;}finally{file.value='';}};
  drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();file.click();}});
  for(const name of ['dragenter','dragover'])drop.addEventListener(name,e=>{e.preventDefault();drop.classList.add('dragging');});
  for(const name of ['dragleave','drop'])drop.addEventListener(name,e=>{e.preventDefault();drop.classList.remove('dragging');});
  drop.addEventListener('drop',e=>{const selected=(e as DragEvent).dataTransfer?.files?.[0];if(selected)void setReference(selected).catch(error=>{imageData='';status.textContent=(error as Error).message;});});

  el<HTMLButtonElement>(root,'#imGo').onclick=async()=>{
    const prompt=el<HTMLTextAreaElement>(root,'#imPrompt').value.trim();
    if(!prompt){status.textContent='Add a prompt before generating or editing.';return;}
    status.textContent=imageData?'Editing image… this can take up to a minute.':'Generating image… this can take up to a minute.';
    try{
      const d=await api.post('/api/image',{prompt,imageData,size:el<HTMLSelectElement>(root,'#imSize').value,quality:el<HTMLSelectElement>(root,'#imQuality').value},65000);
      const source=validImageSource(d.dataUrl||d.url);if(!source)throw Error('Image backend returned no supported image.');
      showImage(root,source,'Generated image','aethex-generated.jpg');
      if(source.startsWith('data:image/'))imageData=source;
      status.textContent=`Image ready · ${d.provider||'configured backend'}${d.model?` · ${d.model}`:''}.`;
    }catch(error){status.textContent=(error as Error).message;}
  };

  el<HTMLButtonElement>(root,'#imUpscale').onclick=async()=>{
    if(!imageData){status.textContent='Choose or generate an image first.';return;}
    status.textContent='Preparing pixels for the 2× backend upscale…';
    try{
      const payload=await imageDataToUpscalePayload(imageData,512);
      status.textContent='Upscaling 2×…';
      const d=await api.post('/api/image-upscale',payload,35000);
      const source=validImageSource(d.dataUrl);if(!source)throw new Error('Upscaler returned no image.');
      imageData=source;showImage(root,source,'2× upscaled image','aethex-upscaled-2x.png');
      status.textContent=`Upscaled to ${d.width}×${d.height} · ${d.engine||'AethexFlow Quality Upscale'}.`;
    }catch(error){status.textContent=(error as Error).message;}
  };

  const sendReference=async()=>{
    if(!ready){editorStatus.textContent='Photopea is still loading. Try again when ready.';return;}
    if(!imageData){editorStatus.textContent='Choose or generate an image first.';return;}
    try{const bytes=await(await fetch(imageData)).arrayBuffer();frame.contentWindow?.postMessage(bytes,'https://www.photopea.com',[bytes]);editorStatus.textContent='Image sent to Photopea. Edit it, then choose Use edited PNG.';}catch(error){editorStatus.textContent='Could not transfer image: '+(error as Error).message;}
  };
  const onMessage=async(event:MessageEvent)=>{
    if(!active||event.origin!=='https://www.photopea.com'||event.source!==frame.contentWindow)return;
    if(event.data==='done'){if(!ready){ready=true;editorStatus.textContent='Photopea ready.';if(imageData)void sendReference();}return;}
    if(pendingExport&&event.data instanceof ArrayBuffer){
      pendingExport=false;const blob=new Blob([event.data],{type:'image/png'});if(lastOutputUrl)URL.revokeObjectURL(lastOutputUrl);lastOutputUrl=URL.createObjectURL(blob);showImage(root,lastOutputUrl,'Photopea edited PNG','aethex-photopea-edited.png');
      try{imageData=await prepareImageData(new File([blob],'edited.png',{type:'image/png'}),3_600_000);editorStatus.textContent='Edited PNG is now the active image for AI edit or upscale.';}catch(error){imageData='';editorStatus.textContent='Export downloaded, but it is too large to send onward: '+(error as Error).message;}
    }
  };
  window.addEventListener('message',onMessage);
  el<HTMLButtonElement>(root,'#imOpenPhotopea').onclick=()=>{
    if(!confirm('Open Photopea, a separate third-party website? If you selected an image, it will be transferred to Photopea after the editor loads.'))return;
    editorPanel.classList.remove('hidden');ready=false;pendingExport=false;editorStatus.textContent='Loading Photopea…';frame.src='https://www.photopea.com/';editorPanel.scrollIntoView({behavior:'smooth',block:'start'});
  };
  el<HTMLButtonElement>(root,'#imImport').onclick=()=>void sendReference();
  el<HTMLButtonElement>(root,'#imExport').onclick=()=>{if(!ready){editorStatus.textContent='Photopea is not ready yet.';return;}pendingExport=true;editorStatus.textContent='Exporting PNG from Photopea…';frame.contentWindow?.postMessage('app.activeDocument.saveToOE("png");','https://www.photopea.com');};
  el<HTMLButtonElement>(root,'#imCloseEditor').onclick=()=>{editorPanel.classList.add('hidden');frame.src='about:blank';ready=false;pendingExport=false;editorStatus.textContent='Editor closed.';};
  const observer=new MutationObserver(()=>{if(!document.contains(root)){active=false;window.removeEventListener('message',onMessage);observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});
}
