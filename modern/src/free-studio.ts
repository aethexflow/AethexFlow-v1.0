/** Free tools inside the account-bound encrypted Workspace. No background uploads. */
import {blankStudio,PrivateVault} from './private-vault.js';

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const $=<T extends HTMLElement=HTMLElement>(root:HTMLElement,s:string)=>root.querySelector<T>(s)!;
const MAX_FILE=200*1024*1024;
const status=(root:HTMLElement,text:string)=>{$(root,'#studioStatus').textContent=text};
function download(filename:string,content:Blob){const url=URL.createObjectURL(content),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000)}
function safeName(s:string){return s.replace(/[^a-z0-9_-]+/gi,'-').slice(0,45)||'aethex-project'}

export function renderFreeStudio(root:HTMLElement,vault:PrivateVault,accountId:string,isActive:()=>boolean):void{
 const existing=vault.snapshot().studio||blankStudio();
 let draft={...existing};
 let previewScript:string|null=null;
 let previewFile:string|null=null;
 root.innerHTML=`<section class="panel free-studio" aria-labelledby="freeStudioTitle">
   <div class="studio-heading"><div><span class="eyebrow">FREE · ONE WORKSPACE</span><h2 id="freeStudioTitle">Free Studio & Workbench</h2><p class="status">Local tools use no AI credits. Changes are encrypted only when you press Save. Online AI, image and video services may have separate quotas.</p></div><span class="studio-tag">Included</span></div>
   <div class="studio-tiles" aria-label="Open AethexFlow tools">
    <button data-view="chat"><strong>◈ AI Chat</strong><small>Online model · quota</small></button>
    <button data-view="browser"><strong>◎ Browser</strong><small>Internet · local bridge optional</small></button>
    <button data-view="tools"><strong>⌘ Public Tools</strong><small>Curated utilities</small></button>
    <button data-view="image"><strong>◇ Image Studio</strong><small>Provider dependent</small></button>
    <button data-view="video"><strong>▶ Video Studio</strong><small>Local/online per operation</small></button>
    <button data-view="projects"><strong>▦ Projects</strong><small>Existing project space</small></button>
   </div>
   <div class="studio-grid">
    <section class="studio-unit studio-code" aria-labelledby="studioCodeTitle"><div class="studio-unit-head"><div><h3 id="studioCodeTitle">Code Builder</h3><p class="status">HTML + CSS + optional JavaScript · no AI credit</p></div></div>
     <label class="field"><span>HTML</span><textarea id="studioHTML" spellcheck="false" maxlength="100000" rows="5" aria-label="HTML source">${esc(draft.html)}</textarea></label>
     <label class="field"><span>CSS</span><textarea id="studioCSS" spellcheck="false" maxlength="80000" rows="4" aria-label="CSS source">${esc(draft.css)}</textarea></label>
     <label class="field"><span>JavaScript (optional)</span><textarea id="studioJS" spellcheck="false" maxlength="80000" rows="3" aria-label="JavaScript source">${esc(draft.js)}</textarea></label>
     <label class="studio-check"><input type="checkbox" id="studioAllowJS"> Run my JavaScript in an isolated preview (off by default)</label>
     <div class="row wrap"><button class="primary" id="studioPreview">Preview</button><button class="ghost" id="studioSaveCode">Save encrypted</button><button class="ghost" id="studioDownloadCode">Export HTML</button></div>
     <p class="status">Preview uses a restrictive sandbox; do not paste secrets into executable code. Exported HTML runs under the security rules of wherever you open it.</p>
     <iframe id="studioFrame" title="Isolated code preview" class="studio-frame" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>
    </section>
    <section class="studio-unit" aria-labelledby="studioCanvasTitle"><h3 id="studioCanvasTitle">Drawing Canvas</h3><p class="status">Sketch, export PNG or save the drawing encrypted on this device.</p>
     <div class="row wrap"><label>Brush <input id="studioBrush" type="color" value="#e32636" aria-label="Brush color"></label><label>Size <input id="studioSize" type="range" min="2" max="24" value="5" aria-label="Brush size"></label></div>
     <canvas id="studioCanvas" width="960" height="480" aria-label="Drawing area. Use pointer, touch or mouse." class="studio-canvas"></canvas>
     <div class="row wrap"><button class="ghost" id="studioClear">Clear</button><button class="primary" id="studioSaveCanvas">Save encrypted</button><button class="ghost" id="studioExportCanvas">Export PNG</button></div>
    </section>
    <section class="studio-unit" aria-labelledby="studioNotesTitle"><h3 id="studioNotesTitle">Private Notes</h3><p class="status">No cloud sync or AI training. Notes are stored inside your encrypted account vault.</p>
     <label class="field"><span>Notes</span><textarea id="studioNotes" rows="9" maxlength="12000" placeholder="Your notes remain on this device until you explicitly export or share them.">${esc(draft.notes)}</textarea></label>
     <div class="row wrap"><button class="primary" id="studioSaveNotes">Save encrypted</button><button class="ghost" id="studioExportNotes">Export text</button></div>
    </section>
    <section class="studio-unit" aria-labelledby="studioFilesTitle"><h3 id="studioFilesTitle">Local File Preview</h3><p class="status">Choose a file on this device. It is not uploaded or stored in this workspace.</p>
     <label class="field"><span>Choose file</span><input id="studioFile" type="file" accept=".txt,.md,.csv,.json,.html,.css,.js,.pdf,image/*,audio/*,video/*"></label>
     <p id="studioFileInfo" class="status" role="status">No file selected.</p><div id="studioFilePreview" class="studio-file-preview"></div>
    </section>
   </div><p id="studioStatus" role="status" class="status">Ready. Private files stay on this device unless you explicitly use an online tool.</p>
  </section>`;
 const active=()=>isActive()&&root.isConnected&&accountId.length>0;
 const save=async(change:(d:NonNullable<ReturnType<PrivateVault['snapshot']>['studio']>)=>void)=>{
  if(!active()){status(root,'Workspace changed or locked. No data was saved.');return}
  try{await vault.modify(w=>{if(!w.studio)w.studio=blankStudio();change(w.studio)});if(active())status(root,'Saved encrypted in this account’s local vault.')}catch(e){if(active())status(root,(e as Error).message)}
 };
 const code=()=>({html:$<HTMLTextAreaElement>(root,'#studioHTML').value,css:$<HTMLTextAreaElement>(root,'#studioCSS').value,js:$<HTMLTextAreaElement>(root,'#studioJS').value});
 const preview=()=>{
  if(previewScript){URL.revokeObjectURL(previewScript);previewScript=null}
  const {html,css,js}=code();
  const allow=$<HTMLInputElement>(root,'#studioAllowJS').checked;
  const csp=`default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; script-src blob:; frame-src 'none'; form-action 'none'; base-uri 'none'; navigate-to 'none'`;
  const safeCss=css.replace(/<\/style/gi,'<\\/style');
  if(allow&&js.trim())previewScript=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
  const script=previewScript?`<script src="${previewScript}"></script>`:'';
  $<HTMLIFrameElement>(root,'#studioFrame').srcdoc=`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${safeCss}</style></head><body>${html}${script}</body></html>`;
  status(root,allow?'Preview rendered inside a sandbox. Restrictive preview policy active, but user code is not security certified.':'HTML/CSS preview rendered. JavaScript is disabled.');
 };
 $(root,'#studioPreview').onclick=preview;
 $(root,'#studioSaveCode').onclick=()=>void save(d=>Object.assign(d,code()));
 $(root,'#studioDownloadCode').onclick=()=>{
  const {html,css,js}=code(),name=safeName(vault.snapshot().label);
  const safeCss=css.replace(/<\/style/gi,'<\\/style');
  // Code is owned by the user; exported HTML is not a security sandbox.
  const safeJS=js.replace(/<\/script/gi,'<\\/script');
  download(`${name}.html`,new Blob([`<!doctype html><html><head><meta charset="utf-8"><style>${safeCss}</style></head><body>${html}<script>${safeJS}</script></body></html>`],{type:'text/html'}));
  status(root,'HTML exported locally. Exported code may use the internet when you open it.');
 };
 const notes=$<HTMLTextAreaElement>(root,'#studioNotes');
 $(root,'#studioSaveNotes').onclick=()=>void save(d=>{d.notes=notes.value});
 $(root,'#studioExportNotes').onclick=()=>{download('aethex-notes.txt',new Blob([notes.value],{type:'text/plain;charset=utf-8'}));status(root,'Notes exported to your device.')};
 const canvas=$<HTMLCanvasElement>(root,'#studioCanvas'),ctx=canvas.getContext('2d');
 if(!ctx){status(root,'Canvas is unavailable in this browser. Other tools remain usable.');return}
 const blank=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)};
 blank();
 if(draft.drawing){const img=new Image();img.onload=()=>{if(active()){blank();ctx.drawImage(img,0,0,canvas.width,canvas.height)}};img.onerror=()=>status(root,'Saved drawing could not be displayed.');img.src=draft.drawing}
 let drawing=false;
 const point=(e:PointerEvent)=>{const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}};
 canvas.onpointerdown=e=>{if(e.button!==0&&e.pointerType==='mouse')return;drawing=true;try{canvas.setPointerCapture(e.pointerId)}catch{}const p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+.05,p.y+.05);ctx.strokeStyle=$<HTMLInputElement>(root,'#studioBrush').value;ctx.lineWidth=Number($<HTMLInputElement>(root,'#studioSize').value);ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke()};
 canvas.onpointermove=e=>{if(!drawing)return;const p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke()};
 canvas.onpointerup=canvas.onpointercancel=()=>{drawing=false};
 $(root,'#studioClear').onclick=()=>{blank();status(root,'Drawing cleared in preview. Press Save to replace saved drawing.')};
 $(root,'#studioSaveCanvas').onclick=()=>{const image=canvas.toDataURL('image/png');if(image.length>350000){status(root,'Drawing exceeds the encrypted vault size limit. Export PNG instead.');return}void save(d=>{d.drawing=image})};
 $(root,'#studioExportCanvas').onclick=()=>canvas.toBlob(blob=>{if(blob){download('aethex-drawing.png',blob);status(root,'PNG exported locally.')}else status(root,'Unable to export drawing.')},'image/png');
 const file=$<HTMLInputElement>(root,'#studioFile');
 file.onchange=async()=>{
  const f=file.files?.[0],info=$(root,'#studioFileInfo'),box=$(root,'#studioFilePreview');box.replaceChildren();
  if(previewFile){URL.revokeObjectURL(previewFile);previewFile=null}
  if(!f){info.textContent='No file selected.';return}
  if(f.size>MAX_FILE){info.textContent='File is over 200 MB; use the Browser or Video Studio for larger files.';return}
  info.textContent=`${f.name} · ${(f.size/1024).toFixed(1)} KB · local preview, never uploaded`;
  const ext=f.name.split('.').pop()?.toLowerCase()||'';
  const kind=f.type.startsWith('image/')?'image':f.type.startsWith('video/')?'video':f.type.startsWith('audio/')?'audio':f.type==='application/pdf'||ext==='pdf'?'pdf':['txt','md','csv','json','html','css','js'].includes(ext)?'text':'unknown';
  if(kind==='text'){
   if(f.size>1024*1024){info.textContent='Text preview limit is 1 MB. No upload occurred.';return}
   const pre=document.createElement('pre');pre.textContent=await f.text();box.append(pre);return;
  }
  if(kind==='unknown'){info.textContent='Unsupported preview format. No upload occurred.';return}
  previewFile=URL.createObjectURL(f);
  if(kind==='image'){const img=document.createElement('img');img.alt=`Preview of ${f.name}`;img.src=previewFile;box.append(img)}
  else if(kind==='video'||kind==='audio'){const media=document.createElement(kind);media.controls=true;media.src=previewFile;box.append(media)}
  else {const frame=document.createElement('iframe');frame.title=`PDF preview: ${f.name}`;frame.src=previewFile;frame.setAttribute('sandbox','');box.append(frame);const open=document.createElement('button');open.className='ghost';open.textContent='Open PDF in browser if preview is blocked';open.onclick=()=>{if(previewFile)window.open(previewFile,'_blank','noopener,noreferrer')};box.append(open)}
 };
 preview();
}
