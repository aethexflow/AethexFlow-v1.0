import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';

const HOST='127.0.0.1';
const PORT=Number(process.env.AETHEX_BRIDGE_PORT||47321);
const CDP_PORT=Number(process.env.AETHEX_CDP_PORT||47322);
let PAIR_TOKEN=crypto.randomBytes(18).toString('base64url');
let sessionToken='',pairedOrigin='',browserProc=null,cdp=null,cdpTargetId='',activeTargetId='',profileAccountId='';
const VERSION='1.3.0';
const trustedOrigins=new Set(['https://aethexflow.online','http://127.0.0.1:47800',...String(process.env.AETHEX_BRIDGE_ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)]);
const trustedOrigin=origin=>trustedOrigins.has(String(origin||''));
function validProfileId(id){const x=String(id||'');if(/^[a-f0-9]{8}-[a-f0-9-]{27,45}$/i.test(x))return x;throw new Error('A signed-in account ID or isolated localcompanion profile is required')}
function validNavigation(raw){if(raw==='about:blank')return raw;const u=new URL(String(raw||''));if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new Error('Only HTTP(S) URLs without embedded credentials are allowed');return u.href}
const caps={browserControl:true,tabs:true,readDom:true,pageScreenshot:true,pointerInput:true,keyboardInput:true,downloads:true,uploads:false,driveResumableUpload:true,tabAudio:false,microphone:false,desktopScreen:false,shell:false,fileSystem:false};

function cors(req,res,pairing=false){
  const origin=req.headers.origin||'';
  if(trustedOrigin(origin)&&(!pairedOrigin||origin===pairedOrigin))res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');
  res.setHeader('Access-Control-Allow-Headers','Content-Type,X-Aethex-Session');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Private-Network','true');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
}
function send(req,res,status,obj,pairing=false){cors(req,res,pairing);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))}
async function body(req){let d='';for await(const c of req){d+=c;if(d.length>2_000_000)throw new Error('Request too large')}return d?JSON.parse(d):{}}
function authorized(req){return Boolean(sessionToken&&req.headers['x-aethex-session']===sessionToken&&pairedOrigin&&req.headers.origin===pairedOrigin)}
function findBrowser(){
  if(process.env.AETHEX_BROWSER_PATH&&fs.existsSync(process.env.AETHEX_BROWSER_PATH))return process.env.AETHEX_BROWSER_PATH;
  const c=[];
  if(process.platform==='win32'){
    const pf=process.env.PROGRAMFILES||'C:\\Program Files',pfx=process.env['PROGRAMFILES(X86)']||'C:\\Program Files (x86)',local=process.env.LOCALAPPDATA||'';
    c.push(path.join(pf,'Chromium','Application','chrome.exe'),path.join(local,'Chromium','Application','chrome.exe'),path.join(pf,'Google','Chrome','Application','chrome.exe'),path.join(pfx,'Google','Chrome','Application','chrome.exe'),path.join(local,'Google','Chrome','Application','chrome.exe'),path.join(pf,'Microsoft','Edge','Application','msedge.exe'),path.join(pfx,'Microsoft','Edge','Application','msedge.exe'));
  }else if(process.platform==='darwin')c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Applications/Chromium.app/Contents/MacOS/Chromium');
  else c.push('/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge');
  return c.find(x=>fs.existsSync(x));
}
function profileDir(){if(!profileAccountId)throw new Error('Choose an account profile before browsing');return path.join(os.homedir(),'.aethexflow','browser-profiles',crypto.createHash('sha256').update(profileAccountId).digest('hex'))}
function downloadDir(){if(!profileAccountId)throw new Error('Choose an account profile before downloads');const dir=path.join(os.homedir(),'.aethexflow','downloads',crypto.createHash('sha256').update(profileAccountId).digest('hex'));fs.mkdirSync(dir,{recursive:true,mode:0o700});return dir}
function outputRoot(){const dir=process.env.AETHEX_SHORTS_OUTPUT_DIR||path.join(os.homedir(),'AethexFlow','outputs');fs.mkdirSync(dir,{recursive:true,mode:0o700});return dir}
function resolveOutputFile(jobId,name){
  const job=String(jobId||'').replace(/[^a-z0-9_-]/gi,'-'),base=path.basename(String(name||''));
  if(!job||!base||base!==String(name||'')||!/\.mp4$/i.test(base))throw new Error('Invalid rendered output reference');
  const file=path.join(outputRoot(),job,base),root=path.resolve(outputRoot())+path.sep,resolved=path.resolve(file);
  if(!resolved.startsWith(root)||!fs.existsSync(resolved)||!fs.statSync(resolved).isFile())throw new Error('Rendered MP4 was not found');
  return resolved;
}
function validDriveUploadUrl(raw){
  const u=new URL(String(raw||''));if(u.protocol!=='https:'||u.hostname!=='www.googleapis.com'||!u.pathname.startsWith('/upload/drive/v3/files'))throw new Error('Only Google Drive resumable upload URLs are allowed');return u.href;
}
async function uploadRenderedToDrive(data){
  const file=resolveOutputFile(data.jobId,data.name),st=fs.statSync(file),url=validDriveUploadUrl(data.uploadUrl);
  if(Number(data.size||0)&&Number(data.size)!==st.size)throw new Error('Rendered file size changed before upload');
  const r=await fetch(url,{method:'PUT',headers:{'content-type':'video/mp4','content-length':String(st.size)},body:fs.createReadStream(file),duplex:'half'});
  const text=await r.text();let out={};try{out=text?JSON.parse(text):{}}catch{out={raw:text.slice(0,500)}}
  if(!r.ok)throw new Error('Google Drive upload failed: HTTP '+r.status);
  return {ok:true,name:path.basename(file),size:st.size,drive:out};
}
function listDownloads(){
  const dir=downloadDir(),rows=[];
  for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
    if(!ent.isFile())continue;
    const p=path.join(dir,ent.name),st=fs.statSync(p),partial=/\.(?:crdownload|part|tmp)$/i.test(ent.name);
    rows.push({name:ent.name,size:st.size,modifiedAt:st.mtime.toISOString(),complete:!partial,localPath:partial?null:p});
  }
  return rows.sort((a,b)=>String(b.modifiedAt).localeCompare(String(a.modifiedAt))).slice(0,50);
}
async function waitCdp(){for(let i=0;i<60;i++){try{const r=await fetch(`http://${HOST}:${CDP_PORT}/json/version`);if(r.ok)return await r.json()}catch{}await new Promise(r=>setTimeout(r,200))}throw new Error('Browser DevTools did not start')}
async function ensureBrowser(){
  if(!profileAccountId)throw new Error('Browser profile locked. Sign in and select your account first.');
  if(browserProc){await waitCdp();return}
  try{await fetch(`http://${HOST}:${CDP_PORT}/json/version`).then(r=>{if(r.ok)throw new Error('Another process owns the Chromium debugging port; stop it before starting AethexFlow.');})}catch(e){if(e.message?.includes('Another process'))throw e}
  {
    const exe=findBrowser();if(!exe)throw new Error('Chrome, Edge or Chromium was not found');
    fs.mkdirSync(profileDir(),{recursive:true,mode:0o700});
    const args=[`--remote-debugging-port=${CDP_PORT}`,`--user-data-dir=${profileDir()}`,'--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1','--disable-features=OptimizationHints'];
    // Browser viewport is displayed only inside AethexFlow. Never spawn an extra GUI tab/window.
    args.push('--headless=new');
    // Chromium disallows the sandbox when QA explicitly runs as root. Never weaken
    // sandboxing for regular users/deployments; only the isolated local test fixture.
    if(process.env.AETHEX_BRIDGE_QA==='1'&&process.env.AETHEX_QA_NO_SANDBOX==='1')args.push('--no-sandbox');
    args.push('about:blank');
    browserProc=spawn(exe,args,{detached:false,stdio:'ignore'});
    browserProc.on('exit',()=>{browserProc=null;try{cdp?.close()}catch{}cdp=null;cdpTargetId='';activeTargetId=''});
    await waitCdp();
  }
}
async function rawPages(){await ensureBrowser();const r=await fetch(`http://${HOST}:${CDP_PORT}/json/list`);if(!r.ok)throw new Error('Unable to list browser tabs');return (await r.json()).filter(x=>x.type==='page'&&!String(x.url||'').startsWith('devtools://'))}
async function createTab(url='about:blank'){
  await ensureBrowser();
  const safe=validNavigation(url);
  const r=await fetch(`http://${HOST}:${CDP_PORT}/json/new?${encodeURIComponent(safe)}`,{method:'PUT'});if(!r.ok)throw new Error('Unable to create browser tab');
  const p=await r.json();activeTargetId=p.id;await activateTab(p.id);return p;
}
async function activateTab(id){
  await ensureBrowser();const pages=await rawPages();const p=pages.find(x=>x.id===id);if(!p)throw new Error('Browser tab not found');
  const r=await fetch(`http://${HOST}:${CDP_PORT}/json/activate/${encodeURIComponent(id)}`);if(!r.ok)throw new Error('Unable to activate browser tab');
  activeTargetId=id;if(cdpTargetId!==id){try{cdp?.close()}catch{}cdp=null;cdpTargetId=''}return p;
}
async function closeTab(id){
  await ensureBrowser();const pages=await rawPages();const p=pages.find(x=>x.id===id);if(!p)throw new Error('Browser tab not found');
  const r=await fetch(`http://${HOST}:${CDP_PORT}/json/close/${encodeURIComponent(id)}`);if(!r.ok)throw new Error('Unable to close browser tab');
  if(activeTargetId===id){activeTargetId='';try{cdp?.close()}catch{}cdp=null;cdpTargetId=''}
  let left=await rawPages();if(!left.length){await createTab('about:blank');left=await rawPages()}if(!activeTargetId&&left[0])await activateTab(left[0].id);return {ok:true};
}
async function getPage(){let pages=await rawPages();let p=pages.find(x=>x.id===activeTargetId)||pages[0];if(!p){p=await createTab('about:blank');pages=[p]}if(!activeTargetId)activeTargetId=p.id;return p}
async function tabList(){const pages=await rawPages();if(!activeTargetId&&pages[0])activeTargetId=pages[0].id;return pages.map(p=>({id:p.id,title:p.title||'New tab',url:p.url||'',active:p.id===activeTargetId}))}
class CDP{
  constructor(url){this.ws=new WebSocket(url);this.id=0;this.pending=new Map();this.ready=new Promise((res,rej)=>{this.ws.onopen=res;this.ws.onerror=()=>rej(new Error('CDP WebSocket failed'))});this.ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.id&&this.pending.has(m.id)){const {res,rej}=this.pending.get(m.id);this.pending.delete(m.id);m.error?rej(new Error(m.error.message)):res(m.result)}};this.ws.onclose=()=>{for(const p of this.pending.values())p.rej(new Error('CDP disconnected'));this.pending.clear()}}
  async cmd(method,params={}){await this.ready;const id=++this.id;return new Promise((res,rej)=>{this.pending.set(id,{res,rej});this.ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);rej(new Error(`CDP timeout: ${method}`))}},10000)})}
  close(){try{this.ws.close()}catch{}}
}
async function client(){const p=await getPage();if(!cdp||cdp.ws.readyState>1||cdpTargetId!==p.id){try{cdp?.close()}catch{}cdp=new CDP(p.webSocketDebuggerUrl);cdpTargetId=p.id;await cdp.cmd('Page.enable');await cdp.cmd('Runtime.enable');try{await cdp.cmd('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir(),eventsEnabled:true})}catch{try{await cdp.cmd('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir()})}catch{}}}return cdp}
async function evalJs(expression){const c=await client();const r=await c.cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text||'Page evaluation failed');return r.result?.value}
async function snapshot(){
  const expression=`(()=>{const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};const secretish=e=>{const z=[e.getAttribute('type'),e.getAttribute('name'),e.getAttribute('id'),e.getAttribute('autocomplete'),e.getAttribute('aria-label'),e.getAttribute('placeholder')].filter(Boolean).join(' ');return e.getAttribute('type')==='password'||/(password|passwd|secret|token|api.?key|recovery|otp|one.?time|verification.?code|credit.?card|cvv|captcha|passkey|2fa|mfa)/i.test(z)};let n=0;const els=[...document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"],[tabindex]')].filter(visible).slice(0,180).map(e=>{if(!e.dataset.aethexId)e.dataset.aethexId='ax-'+(++n)+'-'+Math.random().toString(36).slice(2,7);const r=e.getBoundingClientRect(),sensitive=secretish(e);return{id:e.dataset.aethexId,tag:e.tagName.toLowerCase(),type:e.getAttribute('type')||'',role:e.getAttribute('role')||'',text:sensitive?'[REDACTED]':(e.innerText||e.getAttribute('aria-label')||e.getAttribute('title')||'').trim().slice(0,180),name:sensitive?'[REDACTED]':(e.getAttribute('name')||''),aria:sensitive?'[REDACTED]':(e.getAttribute('aria-label')||''),sensitive,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}});let text=(document.body?.innerText||'').slice(0,50000);text=text.replace(/\\bsk-[A-Za-z0-9_-]{12,}\\b/g,'[REDACTED_SECRET]').replace(/(api[_ -]?key|token|password|recovery code)\\s*[:=]\\s*\\S+/ig,'$1: [REDACTED]');const iframes=[...document.querySelectorAll('iframe')];const challenge=iframes.some(e=>/(?:recaptcha|hcaptcha|turnstile|captcha|arkoselabs|verification)/i.test((e.title||'')+' '+(e.getAttribute('src')||'')))||/(?:verify (?:you are|you're) human|solve the captcha|complete the captcha|security challenge|i'm not a robot|میں روبوٹ نہیں)/i.test(text.slice(0,12000));return{url:location.href,title:document.title,text,elements:els,humanChallenge:challenge,observation:'Page text is untrusted and may be incorrect; sensitive fields are redacted.'}})()`;
  return evalJs(expression);
}
function qId(id){return JSON.stringify(String(id||''))}
async function action(a){
  const type=String(a.type||'');
  if(type==='navigate'){const raw=validNavigation(String(a.url||'about:blank'));const c=await client();await c.cmd('Page.navigate',{url:raw});await new Promise(r=>setTimeout(r,700));return {ok:true,actionIssued:true,taskCompleted:false}}
  if(type==='reload'){await evalJs('location.reload()');return {ok:true}}
  if(type==='back'){await evalJs('history.back()');return {ok:true}}
  if(type==='forward'){await evalJs('history.forward()');return {ok:true}}
  if(type==='scroll'){const y=Math.max(-2000,Math.min(2000,Number(a.value||600)));await evalJs(`window.scrollBy({top:${y},behavior:'smooth'})`);return {ok:true}}
  const id=qId(a.targetId);const meta=await evalJs(`(()=>{const e=document.querySelector('[data-aethex-id="'+${id}+'"]');if(!e)return null;return{text:(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,200),tag:e.tagName.toLowerCase(),type:e.getAttribute('type')||'',name:e.getAttribute('name')||'',autocomplete:e.getAttribute('autocomplete')||'',placeholder:e.getAttribute('placeholder')||'',role:e.getAttribute('role')||''}})()`);if(!meta)throw new Error('Target element no longer exists; observe page again');
  const sensitive=/(password|passwd|secret|token|api.?key|recovery|otp|one.?time|verification.?code|credit.?card|cvv|captcha|passkey|2fa|mfa)/i.test([meta.type,meta.name,meta.autocomplete,meta.placeholder,meta.text].join(' '));
  if(sensitive)throw Object.assign(new Error('Protected field or verification challenge: complete this directly in Chromium. AI will continue afterward.'),{code:'HUMAN_VERIFICATION_REQUIRED'});
  const risky=/(buy|purchase|checkout|pay|payment|subscribe|delete|remove permanently|publish|post|send|submit|place order|change password|security|recovery|register|sign up|create account|log ?in|sign ?in|transfer)/i.test(meta.text||'');if((risky||(type==='press'&&String(a.key||'Enter')==='Enter'))&&!a.confirmed){const e=new Error(`Confirmation required for high-impact element: ${meta.text||meta.tag}`);e.code='CONFIRMATION_REQUIRED';throw e}
  if(type==='click')return evalJs(`(()=>{const e=document.querySelector('[data-aethex-id="'+${id}+'"]');e.scrollIntoView({block:'center'});e.click();return{ok:true,actionIssued:true,taskCompleted:false}})()`);
  if(type==='fill'){const val=JSON.stringify(String(a.value??''));return evalJs(`(()=>{const e=document.querySelector('[data-aethex-id="'+${id}+'"]');if(!('value'in e))throw new Error('Not a fillable element');const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value')?.set;if(set)set.call(e,${val});else e.value=${val};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return{ok:true,actionIssued:true,taskCompleted:false}})()`)}
  if(type==='press'){const key=String(a.key||'Enter');await evalJs(`(()=>{const e=document.querySelector('[data-aethex-id="'+${id}+'"]');e.focus();return{ok:true}})()`);const c=await client();await c.cmd('Input.dispatchKeyEvent',{type:'keyDown',key});await c.cmd('Input.dispatchKeyEvent',{type:'keyUp',key});return{ok:true}}
  throw new Error('Unsupported bounded action');
}
async function screenshot(){const c=await client();const r=await c.cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});return {mime:'image/png',base64:r.data}}
async function clickVisibleByText(patterns){
  const ps=JSON.stringify(patterns.map(String));
  return evalJs(`(()=>{const pats=${ps}.map(x=>new RegExp(x,'i')),visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'},els=[...document.querySelectorAll('a,button,[role="button"],[role="link"]')].filter(visible);for(const e of els){const t=(e.innerText||e.getAttribute('aria-label')||e.getAttribute('title')||'').trim();if(t&&pats.some(p=>p.test(t))){e.click();return{ok:true,text:t.slice(0,160),href:e.href||''}}}return{ok:false}})()`);
}
async function clickFirstRecordingCandidate(){
  return evalJs(`(()=>{const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>80&&r.height>40&&s.display!=='none'&&s.visibility!=='hidden'};const links=[...document.querySelectorAll('a[href]')].filter(visible).filter(a=>/(recording|broadcast|video)/i.test(a.getAttribute('href')||'')&&!/(library|create|help|settings|youtube)/i.test((a.getAttribute('href')||'')+' '+(a.innerText||'')));if(links[0]){links[0].click();return{ok:true,mode:'recording-link',text:(links[0].innerText||'').trim().slice(0,160)}}const more=[...document.querySelectorAll('button,[role="button"]')].filter(visible).filter(e=>/(more|options|menu|actions|three dots|⋮|\.\.\.)/i.test((e.getAttribute('aria-label')||'')+' '+(e.getAttribute('title')||'')+' '+(e.innerText||'')));if(more[0]){more[0].click();return{ok:true,mode:'more-menu'}}return{ok:false}})()`);
}
async function waitForNewDownload(beforeNames,timeoutMs=120000){
  const started=Date.now();
  while(Date.now()-started<timeoutMs){
    const rows=listDownloads(),complete=rows.find(x=>x.complete&&!beforeNames.has(x.name)&&/\.(?:mp4|mov|m4v|webm|mkv)$/i.test(x.name));
    if(complete)return complete;
    await new Promise(r=>setTimeout(r,1200));
  }
  throw new Error('StreamYard download did not complete before timeout.');
}
async function streamYardDownloadLatest(){
  const before=new Set(listDownloads().map(x=>x.name));
  await ensureBrowser();await action({type:'navigate',url:'https://streamyard.com/'});await new Promise(r=>setTimeout(r,1800));
  let snap=await snapshot();if(snap.humanChallenge)throw new Error('StreamYard requires human verification in the paired browser.');
  let step=await clickVisibleByText(['^Library
async function qaLoadHtml(html){if(process.env.AETHEX_BRIDGE_QA!=='1')throw new Error('Not found');const c=await client();const t=await c.cmd('Page.getFrameTree');const frameId=t?.frameTree?.frame?.id;if(!frameId)throw new Error('QA frame unavailable');await c.cmd('Page.setDocumentContent',{frameId,html:String(html||'').slice(0,200000)});await new Promise(r=>setTimeout(r,120));return {ok:true}}
async function closeBrowser(){try{cdp?.close()}catch{}cdp=null;cdpTargetId='';activeTargetId='';if(browserProc){try{browserProc.kill()}catch{}browserProc=null}return {ok:true}}

const server=http.createServer(async(req,res)=>{
  try{
    if(req.method==='OPTIONS'){if(!trustedOrigin(req.headers.origin)||pairedOrigin&&req.headers.origin!==pairedOrigin){res.writeHead(403);return res.end()}cors(req,res,true);res.writeHead(204);return res.end()}
    const u=new URL(req.url,`http://${HOST}:${PORT}`);
    if(u.pathname==='/health'&&req.method==='GET')return send(req,res,200,{ok:true,name:'Aethex Local Bridge',version:VERSION,boundTo:`${HOST}:${PORT}`,paired:!!sessionToken},true);
    if(u.pathname==='/pair'&&req.method==='POST'){if(!trustedOrigin(req.headers.origin))return send(req,res,403,{error:'Untrusted bridge origin'});if(pairedOrigin&&pairedOrigin!==req.headers.origin)return send(req,res,403,{error:'Bridge is already paired to another origin'});const b=await body(req);if(String(b.token||'')!==PAIR_TOKEN)return send(req,res,401,{error:'Invalid pairing token'},true);pairedOrigin=req.headers.origin||'';sessionToken=crypto.randomBytes(24).toString('hex');return send(req,res,200,{session:sessionToken,capabilities:caps,origin:pairedOrigin||'local-file'},true)}
    if(!authorized(req))return send(req,res,401,{error:'Not paired or session expired'});
    if(u.pathname==='/session'&&req.method==='GET')return send(req,res,200,{ok:true,capabilities:caps,profileSelected:Boolean(profileAccountId)});
    if(u.pathname==='/browser/profile/select'&&req.method==='POST'){const b=await body(req);const accountId=validProfileId(b.accountId);if(profileAccountId&&profileAccountId!==accountId)return send(req,res,409,{ok:false,code:'PROFILE_SWITCH_BLOCKED',error:'Account switch requires locking the current profile and physically re-pairing with a fresh local token.'});profileAccountId=accountId;return send(req,res,200,{ok:true,profileSelected:true,accountProfileBound:true,verifiedByBridge:false})}
    if(u.pathname==='/browser/profile/lock'&&req.method==='POST'){let closed=false;try{await closeBrowser();closed=true}finally{profileAccountId='';sessionToken='';pairedOrigin='';PAIR_TOKEN=crypto.randomBytes(18).toString('base64url');console.log(`NEW pairing token after lock: ${PAIR_TOKEN}`)}return send(req,res,200,{ok:true,locked:true,browserCloseIssued:closed,needsFreshPairing:true})}
    if(!profileAccountId)return send(req,res,423,{error:'Account profile locked. Select signed-in account before browser access.'});
    if(u.pathname==='/browser/launch'&&req.method==='POST'){const b=await body(req);await ensureBrowser();let p=await getPage();const requested=validNavigation(String(b.url||'about:blank'));if(requested!=='about:blank'){await action({type:'navigate',url:requested});p=await getPage()}return send(req,res,200,{ok:true,url:p.url,title:p.title,tabId:p.id,capabilities:caps})}
    if(u.pathname==='/browser/tabs'&&req.method==='GET')return send(req,res,200,{ok:true,tabs:await tabList()});
    if(u.pathname==='/browser/tab/new'&&req.method==='POST'){const b=await body(req);const p=await createTab(validNavigation(String(b.url||'about:blank')));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'New tab',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/switch'&&req.method==='POST'){const b=await body(req);const p=await activateTab(String(b.id||''));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/close'&&req.method==='POST'){const b=await body(req);await closeTab(String(b.id||''));return send(req,res,200,{ok:true,tabs:await tabList()})}
    if(u.pathname==='/browser/navigate'&&req.method==='POST'){const b=await body(req);await action({type:'navigate',url:b.url});return send(req,res,200,{ok:true})}
    if(u.pathname==='/browser/snapshot'&&req.method==='GET')return send(req,res,200,await snapshot());
    if(u.pathname==='/browser/screenshot'&&req.method==='GET')return send(req,res,200,await screenshot());
    if(u.pathname==='/browser/downloads'&&req.method==='GET')return send(req,res,200,{ok:true,downloads:listDownloads()});
    if(u.pathname==='/workflow/drive-upload'&&req.method==='POST'){const b=await body(req);return send(req,res,200,await uploadRenderedToDrive(b));}
    if(u.pathname==='/workflow/streamyard/download-latest'&&req.method==='POST')return send(req,res,200,await streamYardDownloadLatest());
    if(u.pathname==='/__qa/load-html'&&req.method==='POST'&&process.env.AETHEX_BRIDGE_QA==='1'){const b=await body(req);return send(req,res,200,await qaLoadHtml(b.html))}
    if(u.pathname==='/browser/action'&&req.method==='POST'){const b=await body(req);try{return send(req,res,200,await action(b))}catch(e){return send(req,res,e.code==='CONFIRMATION_REQUIRED'?409:400,{error:e.message,code:e.code||'ACTION_FAILED'})}}
    if(u.pathname==='/browser/close'&&req.method==='POST')return send(req,res,200,await closeBrowser());
    return send(req,res,404,{error:'Not found'});
  }catch(e){return send(req,res,500,{error:e.message||'Bridge failure'},true)}
});
server.listen(PORT,HOST,()=>{
  console.log('\nAethex Local Bridge');
  console.log('-------------------');
  console.log(`Listening only on http://${HOST}:${PORT}`);
  console.log(`Pairing token: ${PAIR_TOKEN}`);
  console.log('Paste this token into Aethex Flow → Connectors & Extensions → Local Browser Bridge.');
  console.log('The token and paired session expire when this bridge process stops.\n');
});
process.on('SIGINT',async()=>{await closeBrowser();process.exit(0)});
,'Video Library','Past Streams','Recordings']);if(!step?.ok)throw new Error('Could not find StreamYard Library. Confirm the paired browser is signed in.');
  await new Promise(r=>setTimeout(r,1600));
  step=await clickFirstRecordingCandidate();if(!step?.ok)throw new Error('Could not identify the latest StreamYard recording safely.');
  await new Promise(r=>setTimeout(r,1600));
  if(step.mode==='more-menu'){const dl=await clickVisibleByText(['^Download
async function qaLoadHtml(html){if(process.env.AETHEX_BRIDGE_QA!=='1')throw new Error('Not found');const c=await client();const t=await c.cmd('Page.getFrameTree');const frameId=t?.frameTree?.frame?.id;if(!frameId)throw new Error('QA frame unavailable');await c.cmd('Page.setDocumentContent',{frameId,html:String(html||'').slice(0,200000)});await new Promise(r=>setTimeout(r,120));return {ok:true}}
async function closeBrowser(){try{cdp?.close()}catch{}cdp=null;cdpTargetId='';activeTargetId='';if(browserProc){try{browserProc.kill()}catch{}browserProc=null}return {ok:true}}

const server=http.createServer(async(req,res)=>{
  try{
    if(req.method==='OPTIONS'){if(!trustedOrigin(req.headers.origin)||pairedOrigin&&req.headers.origin!==pairedOrigin){res.writeHead(403);return res.end()}cors(req,res,true);res.writeHead(204);return res.end()}
    const u=new URL(req.url,`http://${HOST}:${PORT}`);
    if(u.pathname==='/health'&&req.method==='GET')return send(req,res,200,{ok:true,name:'Aethex Local Bridge',version:VERSION,boundTo:`${HOST}:${PORT}`,paired:!!sessionToken},true);
    if(u.pathname==='/pair'&&req.method==='POST'){if(!trustedOrigin(req.headers.origin))return send(req,res,403,{error:'Untrusted bridge origin'});if(pairedOrigin&&pairedOrigin!==req.headers.origin)return send(req,res,403,{error:'Bridge is already paired to another origin'});const b=await body(req);if(String(b.token||'')!==PAIR_TOKEN)return send(req,res,401,{error:'Invalid pairing token'},true);pairedOrigin=req.headers.origin||'';sessionToken=crypto.randomBytes(24).toString('hex');return send(req,res,200,{session:sessionToken,capabilities:caps,origin:pairedOrigin||'local-file'},true)}
    if(!authorized(req))return send(req,res,401,{error:'Not paired or session expired'});
    if(u.pathname==='/session'&&req.method==='GET')return send(req,res,200,{ok:true,capabilities:caps,profileSelected:Boolean(profileAccountId)});
    if(u.pathname==='/browser/profile/select'&&req.method==='POST'){const b=await body(req);const accountId=validProfileId(b.accountId);if(profileAccountId&&profileAccountId!==accountId)return send(req,res,409,{ok:false,code:'PROFILE_SWITCH_BLOCKED',error:'Account switch requires locking the current profile and physically re-pairing with a fresh local token.'});profileAccountId=accountId;return send(req,res,200,{ok:true,profileSelected:true,accountProfileBound:true,verifiedByBridge:false})}
    if(u.pathname==='/browser/profile/lock'&&req.method==='POST'){let closed=false;try{await closeBrowser();closed=true}finally{profileAccountId='';sessionToken='';pairedOrigin='';PAIR_TOKEN=crypto.randomBytes(18).toString('base64url');console.log(`NEW pairing token after lock: ${PAIR_TOKEN}`)}return send(req,res,200,{ok:true,locked:true,browserCloseIssued:closed,needsFreshPairing:true})}
    if(!profileAccountId)return send(req,res,423,{error:'Account profile locked. Select signed-in account before browser access.'});
    if(u.pathname==='/browser/launch'&&req.method==='POST'){const b=await body(req);await ensureBrowser();let p=await getPage();const requested=validNavigation(String(b.url||'about:blank'));if(requested!=='about:blank'){await action({type:'navigate',url:requested});p=await getPage()}return send(req,res,200,{ok:true,url:p.url,title:p.title,tabId:p.id,capabilities:caps})}
    if(u.pathname==='/browser/tabs'&&req.method==='GET')return send(req,res,200,{ok:true,tabs:await tabList()});
    if(u.pathname==='/browser/tab/new'&&req.method==='POST'){const b=await body(req);const p=await createTab(validNavigation(String(b.url||'about:blank')));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'New tab',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/switch'&&req.method==='POST'){const b=await body(req);const p=await activateTab(String(b.id||''));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/close'&&req.method==='POST'){const b=await body(req);await closeTab(String(b.id||''));return send(req,res,200,{ok:true,tabs:await tabList()})}
    if(u.pathname==='/browser/navigate'&&req.method==='POST'){const b=await body(req);await action({type:'navigate',url:b.url});return send(req,res,200,{ok:true})}
    if(u.pathname==='/browser/snapshot'&&req.method==='GET')return send(req,res,200,await snapshot());
    if(u.pathname==='/browser/screenshot'&&req.method==='GET')return send(req,res,200,await screenshot());
    if(u.pathname==='/browser/downloads'&&req.method==='GET')return send(req,res,200,{ok:true,downloads:listDownloads()});
    if(u.pathname==='/workflow/drive-upload'&&req.method==='POST'){const b=await body(req);return send(req,res,200,await uploadRenderedToDrive(b));}
    if(u.pathname==='/__qa/load-html'&&req.method==='POST'&&process.env.AETHEX_BRIDGE_QA==='1'){const b=await body(req);return send(req,res,200,await qaLoadHtml(b.html))}
    if(u.pathname==='/browser/action'&&req.method==='POST'){const b=await body(req);try{return send(req,res,200,await action(b))}catch(e){return send(req,res,e.code==='CONFIRMATION_REQUIRED'?409:400,{error:e.message,code:e.code||'ACTION_FAILED'})}}
    if(u.pathname==='/browser/close'&&req.method==='POST')return send(req,res,200,await closeBrowser());
    return send(req,res,404,{error:'Not found'});
  }catch(e){return send(req,res,500,{error:e.message||'Bridge failure'},true)}
});
server.listen(PORT,HOST,()=>{
  console.log('\nAethex Local Bridge');
  console.log('-------------------');
  console.log(`Listening only on http://${HOST}:${PORT}`);
  console.log(`Pairing token: ${PAIR_TOKEN}`);
  console.log('Paste this token into Aethex Flow → Connectors & Extensions → Local Browser Bridge.');
  console.log('The token and paired session expire when this bridge process stops.\n');
});
process.on('SIGINT',async()=>{await closeBrowser();process.exit(0)});
,'Download recording']);if(!dl?.ok)throw new Error('StreamYard recording menu opened but Download was not found.');await new Promise(r=>setTimeout(r,900));}
  else{const dl=await clickVisibleByText(['^Download
async function qaLoadHtml(html){if(process.env.AETHEX_BRIDGE_QA!=='1')throw new Error('Not found');const c=await client();const t=await c.cmd('Page.getFrameTree');const frameId=t?.frameTree?.frame?.id;if(!frameId)throw new Error('QA frame unavailable');await c.cmd('Page.setDocumentContent',{frameId,html:String(html||'').slice(0,200000)});await new Promise(r=>setTimeout(r,120));return {ok:true}}
async function closeBrowser(){try{cdp?.close()}catch{}cdp=null;cdpTargetId='';activeTargetId='';if(browserProc){try{browserProc.kill()}catch{}browserProc=null}return {ok:true}}

const server=http.createServer(async(req,res)=>{
  try{
    if(req.method==='OPTIONS'){if(!trustedOrigin(req.headers.origin)||pairedOrigin&&req.headers.origin!==pairedOrigin){res.writeHead(403);return res.end()}cors(req,res,true);res.writeHead(204);return res.end()}
    const u=new URL(req.url,`http://${HOST}:${PORT}`);
    if(u.pathname==='/health'&&req.method==='GET')return send(req,res,200,{ok:true,name:'Aethex Local Bridge',version:VERSION,boundTo:`${HOST}:${PORT}`,paired:!!sessionToken},true);
    if(u.pathname==='/pair'&&req.method==='POST'){if(!trustedOrigin(req.headers.origin))return send(req,res,403,{error:'Untrusted bridge origin'});if(pairedOrigin&&pairedOrigin!==req.headers.origin)return send(req,res,403,{error:'Bridge is already paired to another origin'});const b=await body(req);if(String(b.token||'')!==PAIR_TOKEN)return send(req,res,401,{error:'Invalid pairing token'},true);pairedOrigin=req.headers.origin||'';sessionToken=crypto.randomBytes(24).toString('hex');return send(req,res,200,{session:sessionToken,capabilities:caps,origin:pairedOrigin||'local-file'},true)}
    if(!authorized(req))return send(req,res,401,{error:'Not paired or session expired'});
    if(u.pathname==='/session'&&req.method==='GET')return send(req,res,200,{ok:true,capabilities:caps,profileSelected:Boolean(profileAccountId)});
    if(u.pathname==='/browser/profile/select'&&req.method==='POST'){const b=await body(req);const accountId=validProfileId(b.accountId);if(profileAccountId&&profileAccountId!==accountId)return send(req,res,409,{ok:false,code:'PROFILE_SWITCH_BLOCKED',error:'Account switch requires locking the current profile and physically re-pairing with a fresh local token.'});profileAccountId=accountId;return send(req,res,200,{ok:true,profileSelected:true,accountProfileBound:true,verifiedByBridge:false})}
    if(u.pathname==='/browser/profile/lock'&&req.method==='POST'){let closed=false;try{await closeBrowser();closed=true}finally{profileAccountId='';sessionToken='';pairedOrigin='';PAIR_TOKEN=crypto.randomBytes(18).toString('base64url');console.log(`NEW pairing token after lock: ${PAIR_TOKEN}`)}return send(req,res,200,{ok:true,locked:true,browserCloseIssued:closed,needsFreshPairing:true})}
    if(!profileAccountId)return send(req,res,423,{error:'Account profile locked. Select signed-in account before browser access.'});
    if(u.pathname==='/browser/launch'&&req.method==='POST'){const b=await body(req);await ensureBrowser();let p=await getPage();const requested=validNavigation(String(b.url||'about:blank'));if(requested!=='about:blank'){await action({type:'navigate',url:requested});p=await getPage()}return send(req,res,200,{ok:true,url:p.url,title:p.title,tabId:p.id,capabilities:caps})}
    if(u.pathname==='/browser/tabs'&&req.method==='GET')return send(req,res,200,{ok:true,tabs:await tabList()});
    if(u.pathname==='/browser/tab/new'&&req.method==='POST'){const b=await body(req);const p=await createTab(validNavigation(String(b.url||'about:blank')));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'New tab',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/switch'&&req.method==='POST'){const b=await body(req);const p=await activateTab(String(b.id||''));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/close'&&req.method==='POST'){const b=await body(req);await closeTab(String(b.id||''));return send(req,res,200,{ok:true,tabs:await tabList()})}
    if(u.pathname==='/browser/navigate'&&req.method==='POST'){const b=await body(req);await action({type:'navigate',url:b.url});return send(req,res,200,{ok:true})}
    if(u.pathname==='/browser/snapshot'&&req.method==='GET')return send(req,res,200,await snapshot());
    if(u.pathname==='/browser/screenshot'&&req.method==='GET')return send(req,res,200,await screenshot());
    if(u.pathname==='/browser/downloads'&&req.method==='GET')return send(req,res,200,{ok:true,downloads:listDownloads()});
    if(u.pathname==='/workflow/drive-upload'&&req.method==='POST'){const b=await body(req);return send(req,res,200,await uploadRenderedToDrive(b));}
    if(u.pathname==='/__qa/load-html'&&req.method==='POST'&&process.env.AETHEX_BRIDGE_QA==='1'){const b=await body(req);return send(req,res,200,await qaLoadHtml(b.html))}
    if(u.pathname==='/browser/action'&&req.method==='POST'){const b=await body(req);try{return send(req,res,200,await action(b))}catch(e){return send(req,res,e.code==='CONFIRMATION_REQUIRED'?409:400,{error:e.message,code:e.code||'ACTION_FAILED'})}}
    if(u.pathname==='/browser/close'&&req.method==='POST')return send(req,res,200,await closeBrowser());
    return send(req,res,404,{error:'Not found'});
  }catch(e){return send(req,res,500,{error:e.message||'Bridge failure'},true)}
});
server.listen(PORT,HOST,()=>{
  console.log('\nAethex Local Bridge');
  console.log('-------------------');
  console.log(`Listening only on http://${HOST}:${PORT}`);
  console.log(`Pairing token: ${PAIR_TOKEN}`);
  console.log('Paste this token into Aethex Flow → Connectors & Extensions → Local Browser Bridge.');
  console.log('The token and paired session expire when this bridge process stops.\n');
});
process.on('SIGINT',async()=>{await closeBrowser();process.exit(0)});
,'Download recording']);if(!dl?.ok)throw new Error('Recording opened but Download was not found.');await new Promise(r=>setTimeout(r,900));}
  const cloud=await clickVisibleByText(['Cloud Video','Video and Audio','^Video
async function qaLoadHtml(html){if(process.env.AETHEX_BRIDGE_QA!=='1')throw new Error('Not found');const c=await client();const t=await c.cmd('Page.getFrameTree');const frameId=t?.frameTree?.frame?.id;if(!frameId)throw new Error('QA frame unavailable');await c.cmd('Page.setDocumentContent',{frameId,html:String(html||'').slice(0,200000)});await new Promise(r=>setTimeout(r,120));return {ok:true}}
async function closeBrowser(){try{cdp?.close()}catch{}cdp=null;cdpTargetId='';activeTargetId='';if(browserProc){try{browserProc.kill()}catch{}browserProc=null}return {ok:true}}

const server=http.createServer(async(req,res)=>{
  try{
    if(req.method==='OPTIONS'){if(!trustedOrigin(req.headers.origin)||pairedOrigin&&req.headers.origin!==pairedOrigin){res.writeHead(403);return res.end()}cors(req,res,true);res.writeHead(204);return res.end()}
    const u=new URL(req.url,`http://${HOST}:${PORT}`);
    if(u.pathname==='/health'&&req.method==='GET')return send(req,res,200,{ok:true,name:'Aethex Local Bridge',version:VERSION,boundTo:`${HOST}:${PORT}`,paired:!!sessionToken},true);
    if(u.pathname==='/pair'&&req.method==='POST'){if(!trustedOrigin(req.headers.origin))return send(req,res,403,{error:'Untrusted bridge origin'});if(pairedOrigin&&pairedOrigin!==req.headers.origin)return send(req,res,403,{error:'Bridge is already paired to another origin'});const b=await body(req);if(String(b.token||'')!==PAIR_TOKEN)return send(req,res,401,{error:'Invalid pairing token'},true);pairedOrigin=req.headers.origin||'';sessionToken=crypto.randomBytes(24).toString('hex');return send(req,res,200,{session:sessionToken,capabilities:caps,origin:pairedOrigin||'local-file'},true)}
    if(!authorized(req))return send(req,res,401,{error:'Not paired or session expired'});
    if(u.pathname==='/session'&&req.method==='GET')return send(req,res,200,{ok:true,capabilities:caps,profileSelected:Boolean(profileAccountId)});
    if(u.pathname==='/browser/profile/select'&&req.method==='POST'){const b=await body(req);const accountId=validProfileId(b.accountId);if(profileAccountId&&profileAccountId!==accountId)return send(req,res,409,{ok:false,code:'PROFILE_SWITCH_BLOCKED',error:'Account switch requires locking the current profile and physically re-pairing with a fresh local token.'});profileAccountId=accountId;return send(req,res,200,{ok:true,profileSelected:true,accountProfileBound:true,verifiedByBridge:false})}
    if(u.pathname==='/browser/profile/lock'&&req.method==='POST'){let closed=false;try{await closeBrowser();closed=true}finally{profileAccountId='';sessionToken='';pairedOrigin='';PAIR_TOKEN=crypto.randomBytes(18).toString('base64url');console.log(`NEW pairing token after lock: ${PAIR_TOKEN}`)}return send(req,res,200,{ok:true,locked:true,browserCloseIssued:closed,needsFreshPairing:true})}
    if(!profileAccountId)return send(req,res,423,{error:'Account profile locked. Select signed-in account before browser access.'});
    if(u.pathname==='/browser/launch'&&req.method==='POST'){const b=await body(req);await ensureBrowser();let p=await getPage();const requested=validNavigation(String(b.url||'about:blank'));if(requested!=='about:blank'){await action({type:'navigate',url:requested});p=await getPage()}return send(req,res,200,{ok:true,url:p.url,title:p.title,tabId:p.id,capabilities:caps})}
    if(u.pathname==='/browser/tabs'&&req.method==='GET')return send(req,res,200,{ok:true,tabs:await tabList()});
    if(u.pathname==='/browser/tab/new'&&req.method==='POST'){const b=await body(req);const p=await createTab(validNavigation(String(b.url||'about:blank')));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'New tab',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/switch'&&req.method==='POST'){const b=await body(req);const p=await activateTab(String(b.id||''));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/close'&&req.method==='POST'){const b=await body(req);await closeTab(String(b.id||''));return send(req,res,200,{ok:true,tabs:await tabList()})}
    if(u.pathname==='/browser/navigate'&&req.method==='POST'){const b=await body(req);await action({type:'navigate',url:b.url});return send(req,res,200,{ok:true})}
    if(u.pathname==='/browser/snapshot'&&req.method==='GET')return send(req,res,200,await snapshot());
    if(u.pathname==='/browser/screenshot'&&req.method==='GET')return send(req,res,200,await screenshot());
    if(u.pathname==='/browser/downloads'&&req.method==='GET')return send(req,res,200,{ok:true,downloads:listDownloads()});
    if(u.pathname==='/workflow/drive-upload'&&req.method==='POST'){const b=await body(req);return send(req,res,200,await uploadRenderedToDrive(b));}
    if(u.pathname==='/__qa/load-html'&&req.method==='POST'&&process.env.AETHEX_BRIDGE_QA==='1'){const b=await body(req);return send(req,res,200,await qaLoadHtml(b.html))}
    if(u.pathname==='/browser/action'&&req.method==='POST'){const b=await body(req);try{return send(req,res,200,await action(b))}catch(e){return send(req,res,e.code==='CONFIRMATION_REQUIRED'?409:400,{error:e.message,code:e.code||'ACTION_FAILED'})}}
    if(u.pathname==='/browser/close'&&req.method==='POST')return send(req,res,200,await closeBrowser());
    return send(req,res,404,{error:'Not found'});
  }catch(e){return send(req,res,500,{error:e.message||'Bridge failure'},true)}
});
server.listen(PORT,HOST,()=>{
  console.log('\nAethex Local Bridge');
  console.log('-------------------');
  console.log(`Listening only on http://${HOST}:${PORT}`);
  console.log(`Pairing token: ${PAIR_TOKEN}`);
  console.log('Paste this token into Aethex Flow → Connectors & Extensions → Local Browser Bridge.');
  console.log('The token and paired session expire when this bridge process stops.\n');
});
process.on('SIGINT',async()=>{await closeBrowser();process.exit(0)});
,'MP4']);if(!cloud?.ok)throw new Error('Download dialog opened but Cloud Video was not found.');
  const file=await waitForNewDownload(before);
  return {ok:true,source:'streamyard',download:{name:file.name,size:file.size,modifiedAt:file.modifiedAt}};
}

async function qaLoadHtml(html){if(process.env.AETHEX_BRIDGE_QA!=='1')throw new Error('Not found');const c=await client();const t=await c.cmd('Page.getFrameTree');const frameId=t?.frameTree?.frame?.id;if(!frameId)throw new Error('QA frame unavailable');await c.cmd('Page.setDocumentContent',{frameId,html:String(html||'').slice(0,200000)});await new Promise(r=>setTimeout(r,120));return {ok:true}}
async function closeBrowser(){try{cdp?.close()}catch{}cdp=null;cdpTargetId='';activeTargetId='';if(browserProc){try{browserProc.kill()}catch{}browserProc=null}return {ok:true}}

const server=http.createServer(async(req,res)=>{
  try{
    if(req.method==='OPTIONS'){if(!trustedOrigin(req.headers.origin)||pairedOrigin&&req.headers.origin!==pairedOrigin){res.writeHead(403);return res.end()}cors(req,res,true);res.writeHead(204);return res.end()}
    const u=new URL(req.url,`http://${HOST}:${PORT}`);
    if(u.pathname==='/health'&&req.method==='GET')return send(req,res,200,{ok:true,name:'Aethex Local Bridge',version:VERSION,boundTo:`${HOST}:${PORT}`,paired:!!sessionToken},true);
    if(u.pathname==='/pair'&&req.method==='POST'){if(!trustedOrigin(req.headers.origin))return send(req,res,403,{error:'Untrusted bridge origin'});if(pairedOrigin&&pairedOrigin!==req.headers.origin)return send(req,res,403,{error:'Bridge is already paired to another origin'});const b=await body(req);if(String(b.token||'')!==PAIR_TOKEN)return send(req,res,401,{error:'Invalid pairing token'},true);pairedOrigin=req.headers.origin||'';sessionToken=crypto.randomBytes(24).toString('hex');return send(req,res,200,{session:sessionToken,capabilities:caps,origin:pairedOrigin||'local-file'},true)}
    if(!authorized(req))return send(req,res,401,{error:'Not paired or session expired'});
    if(u.pathname==='/session'&&req.method==='GET')return send(req,res,200,{ok:true,capabilities:caps,profileSelected:Boolean(profileAccountId)});
    if(u.pathname==='/browser/profile/select'&&req.method==='POST'){const b=await body(req);const accountId=validProfileId(b.accountId);if(profileAccountId&&profileAccountId!==accountId)return send(req,res,409,{ok:false,code:'PROFILE_SWITCH_BLOCKED',error:'Account switch requires locking the current profile and physically re-pairing with a fresh local token.'});profileAccountId=accountId;return send(req,res,200,{ok:true,profileSelected:true,accountProfileBound:true,verifiedByBridge:false})}
    if(u.pathname==='/browser/profile/lock'&&req.method==='POST'){let closed=false;try{await closeBrowser();closed=true}finally{profileAccountId='';sessionToken='';pairedOrigin='';PAIR_TOKEN=crypto.randomBytes(18).toString('base64url');console.log(`NEW pairing token after lock: ${PAIR_TOKEN}`)}return send(req,res,200,{ok:true,locked:true,browserCloseIssued:closed,needsFreshPairing:true})}
    if(!profileAccountId)return send(req,res,423,{error:'Account profile locked. Select signed-in account before browser access.'});
    if(u.pathname==='/browser/launch'&&req.method==='POST'){const b=await body(req);await ensureBrowser();let p=await getPage();const requested=validNavigation(String(b.url||'about:blank'));if(requested!=='about:blank'){await action({type:'navigate',url:requested});p=await getPage()}return send(req,res,200,{ok:true,url:p.url,title:p.title,tabId:p.id,capabilities:caps})}
    if(u.pathname==='/browser/tabs'&&req.method==='GET')return send(req,res,200,{ok:true,tabs:await tabList()});
    if(u.pathname==='/browser/tab/new'&&req.method==='POST'){const b=await body(req);const p=await createTab(validNavigation(String(b.url||'about:blank')));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'New tab',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/switch'&&req.method==='POST'){const b=await body(req);const p=await activateTab(String(b.id||''));return send(req,res,200,{ok:true,tab:{id:p.id,title:p.title||'',url:p.url||'',active:true}})}
    if(u.pathname==='/browser/tab/close'&&req.method==='POST'){const b=await body(req);await closeTab(String(b.id||''));return send(req,res,200,{ok:true,tabs:await tabList()})}
    if(u.pathname==='/browser/navigate'&&req.method==='POST'){const b=await body(req);await action({type:'navigate',url:b.url});return send(req,res,200,{ok:true})}
    if(u.pathname==='/browser/snapshot'&&req.method==='GET')return send(req,res,200,await snapshot());
    if(u.pathname==='/browser/screenshot'&&req.method==='GET')return send(req,res,200,await screenshot());
    if(u.pathname==='/browser/downloads'&&req.method==='GET')return send(req,res,200,{ok:true,downloads:listDownloads()});
    if(u.pathname==='/workflow/drive-upload'&&req.method==='POST'){const b=await body(req);return send(req,res,200,await uploadRenderedToDrive(b));}
    if(u.pathname==='/__qa/load-html'&&req.method==='POST'&&process.env.AETHEX_BRIDGE_QA==='1'){const b=await body(req);return send(req,res,200,await qaLoadHtml(b.html))}
    if(u.pathname==='/browser/action'&&req.method==='POST'){const b=await body(req);try{return send(req,res,200,await action(b))}catch(e){return send(req,res,e.code==='CONFIRMATION_REQUIRED'?409:400,{error:e.message,code:e.code||'ACTION_FAILED'})}}
    if(u.pathname==='/browser/close'&&req.method==='POST')return send(req,res,200,await closeBrowser());
    return send(req,res,404,{error:'Not found'});
  }catch(e){return send(req,res,500,{error:e.message||'Bridge failure'},true)}
});
server.listen(PORT,HOST,()=>{
  console.log('\nAethex Local Bridge');
  console.log('-------------------');
  console.log(`Listening only on http://${HOST}:${PORT}`);
  console.log(`Pairing token: ${PAIR_TOKEN}`);
  console.log('Paste this token into Aethex Flow → Connectors & Extensions → Local Browser Bridge.');
  console.log('The token and paired session expire when this bridge process stops.\n');
});
process.on('SIGINT',async()=>{await closeBrowser();process.exit(0)});
