const $=id=>document.getElementById(id);let session='',lastSnapshot=null,recognizer=null;
let chatHistory=[];try{chatHistory=JSON.parse(sessionStorage.getItem('aethex.mini.chat-history')||'[]')}catch{}
if(!Array.isArray(chatHistory))chatHistory=[];
const saveChatHistory=()=>{chatHistory=chatHistory.slice(-12);sessionStorage.setItem('aethex.mini.chat-history',JSON.stringify(chatHistory))};
const bridgeOrigin='http://127.0.0.1:47321';
function say(message,type='assistant'){const p=document.createElement('p');p.className='bubble '+type;p.textContent=message;$('chat').append(p);$('chat').scrollTop=$('chat').scrollHeight;return p}
async function api(url,body){const opt=body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};const r=await fetch(url,opt);const data=await r.json();if(!r.ok)throw new Error(data.error||`HTTP ${r.status}`);return data}
async function bridge(endpoint,payload){if(!session)throw new Error('Browser bridge not paired. Run the bridge and paste its one-time pairing token.');const r=await fetch(bridgeOrigin+endpoint,{method:payload?'POST':'GET',headers:{'Content-Type':'application/json','X-Aethex-Session':session},body:payload?JSON.stringify(payload):undefined});const d=await r.json();if(!r.ok)throw new Error(d.error||`Bridge HTTP ${r.status}`);return d}
async function status(){try{const s=await api('/api/status');$('version').textContent=`Command model: bundled · Language model: ${s.languageModel}`;$('status').textContent=s.languageModel==='ollama-ready'?'Local AI + browser commands':'Browser commands available · LLM optional';}catch(e){$('status').textContent='Local server error';say(e.message,'error')}}
function sourceSafe(url){try{const u=new URL(url);return u.origin}catch{return '[unknown URL]'}}
async function addCandidate(type,source,plan){const origin=sourceSafe(source||'');if(!origin.startsWith('http'))return;const task=plan?.args?.site&&plan?.args?.query?`Search ${plan.args.site} for ${plan.args.query}`:`Navigate to ${new URL(origin).hostname}`;const steps=plan?.args?.site?[`Use approved ${plan.args.site} search query`, `Navigate to ${origin} with encoded terms`, 'Check returned browser URL and title against expected site']:[`Open ${origin} in approved browser`, 'Verify the returned browser URL and page title'];try{await api('/api/lesson/propose',{task,steps,evidence:`Observed a browser snapshot at ${origin} after a requested ${type} action.`});await lessons()}catch(e){say(`Could not save learning candidate: ${e.message}`,'error')}}
async function snapshot(){const snap=await bridge('/browser/snapshot');lastSnapshot=snap;return snap}
async function command(plan){let response,snap;
 if(plan.type==='calculate'){const r=await api('/api/calculate',{expression:plan.args.expression});say(`${r.expression} = ${r.value}\nBasis: ${r.basis}`);return}
 if(plan.type==='local_time'){const now=new Date();say(`Local date/time: ${now.toLocaleString()}\nBasis: this device's browser clock.`);return}
 if(plan.type==='stop'){recognizer?.stop();say('Stopped listening. Any already-started browser/API action may still finish.');return}
 if(plan.type==='docs'){const q=plan.args.query||'';const data=await api('/api/docs/search?q='+encodeURIComponent(q));say(data.results.length?data.results.map(d=>`Source: ${d.source} [${d.hash.slice(0,12)}]\n${d.excerpt}`).join('\n\n'):'No matching local document. Add a TXT/MD reference on the right.');return}
 if(plan.type==='launch'){response=await bridge('/browser/launch',{url:'about:blank'});say('Dedicated local Chromium launched.');return}
 if(plan.type==='navigate'){await bridge('/browser/launch',{url:'about:blank'});response=await bridge('/browser/navigate',{url:plan.args.url});snap=await snapshot();const requested=new URL(plan.args.url);const actual=new URL(snap.url);const observed=requested.origin===actual.origin;if(observed){say(`Opened in Aethex local Chromium: ${snap.title||actual.hostname}\n${actual.origin}\nObserved: browser URL matches requested site.`);await addCandidate('navigate',snap.url,plan)}else say(`Navigation request returned but verification differs. Expected ${requested.origin}, observed ${actual.origin}.`,'error');return}
 if(plan.type==='new_tab'){response=await bridge('/browser/tab/new',{url:'about:blank'});say(`New Chromium tab: ${response.tab.id.slice(0,8)}`);return}
 if(plan.type==='tabs'){response=await bridge('/browser/tabs');say(response.tabs.length?response.tabs.map((t,i)=>`${i+1}. ${t.title||'Tab'} ${t.active?'(active)':''}\n${sourceSafe(t.url)}`).join('\n'):'No tabs found.');return}
 if(plan.type==='read'){snap=await snapshot();say(`Page: ${snap.title||'Untitled'}\nAddress: ${snap.url}\n\n${String(snap.text||'[No readable page text]').slice(0,4200)}\n\nSource: local Chromium snapshot (not verified factual content).`);return}
 const action={type:plan.type,...plan.args};response=await bridge('/browser/action',action);snap=await snapshot();say(`${plan.type} action issued in browser. Observed page: ${snap.title||snap.url} (${sourceSafe(snap.url)}). No remote outcome is assumed.`);
}
async function clickPreview(plan){const page=await snapshot();const needle=plan.label.toLowerCase();const elements=(page.elements||[]).filter(e=>!e.sensitive&&String(e.text||e.aria||'').toLowerCase().includes(needle));if(elements.length!==1){say(elements.length?'Multiple matching controls found. Use an exact unique button label.':'No matching visible control. Try reading the page first.','error');return}const el=elements[0];if(/password|secret|token|otp|security|recovery/i.test(el.text||'')){say('Sensitive control blocked.','error');return}const isRisky=/\b(buy|purchase|checkout|pay|subscribe|delete|remove|publish|post|send|submit|order|security|transfer|share|login|sign in)\b/i.test(el.text||'');say(`Review action:\nPage: ${sourceSafe(page.url)}\nControl: ${el.tag} “${el.text||el.aria}”\n${isRisky?'HIGH IMPACT: requires explicit confirmation.':'A click can change page state. Confirm first.'}`);const b=document.createElement('button');b.textContent=`Confirm click: ${el.text||plan.label}`;b.className='primary';$('chat').append(b);b.onclick=async()=>{b.disabled=true;try{const current=await snapshot();if(current.url!==page.url||!(current.elements||[]).some(e=>e.id===el.id)){throw new Error('Page changed. Review and retry before clicking.')}await bridge('/browser/action',{type:'click',targetId:el.id,confirmed:true});const after=await snapshot();say(`Click returned from bridge. Current page: ${after.title||after.url}. This does not prove any transaction or publication completed.`)}catch(e){say(e.message,'error')}finally{b.remove()}}}
async function submit(text){say(text,'user');try{const plan=await api('/api/interpret',{text});if(plan.kind==='blocked'||plan.kind==='help'){say(plan.message,plan.kind==='blocked'?'error':'assistant');return}if(plan.kind==='command'){await command(plan);return}if(plan.kind==='proposal'){await clickPreview(plan);return}say('Reasoning with local language model…');try{const response=await api('/api/chat',{message:text,history:chatHistory});const rendered=response.answer+(response.documents?.length?'\n\nReferenced local documents: '+response.documents.map(x=>x.source).join(', '):'');say(rendered);chatHistory.push({role:'user',content:text},{role:'assistant',content:response.answer});saveChatHistory()}catch(e){say(e.message,'error')}}catch(e){say(e.message,'error')}}
$('form').addEventListener('submit',e=>{e.preventDefault();const t=$('message').value.trim();if(!t)return;$('message').value='';submit(t)});
$('clearChat').onclick=()=>{chatHistory=[];saveChatHistory();$('chat').replaceChildren();say('Conversation context cleared. Local documents and approved skills were not deleted.')};$('quick').addEventListener('click',e=>{const b=e.target.closest('[data-ask]');if(b)submit(b.dataset.ask)});
$('pair').onclick=async()=>{try{const token=$('pairToken').value.trim();const r=await fetch(bridgeOrigin+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Pair failed');session=d.session;let standalone=localStorage.getItem('aethex.mini.local-profile-id');if(!standalone){standalone=crypto.randomUUID();localStorage.setItem('aethex.mini.local-profile-id',standalone)}
  try{await bridge('/browser/profile/select',{accountId:standalone});}catch(err){session='';throw err}
  $('pairToken').value='';$('bridgeStatus').textContent='Paired to dedicated LOCAL mini profile; this is NOT authentication to a public AethexFlow account. Anyone using this OS/browser profile may access it.';say('Local mini browser ready. Your normal AethexFlow account browser stays a separate profile.')}catch(e){$('bridgeStatus').textContent=e.message}};
$('snapshot').onclick=async()=>{try{const s=await snapshot();say(`Current page: ${s.title}\n${s.url}\n\n${String(s.text||'').slice(0,3000)}`)}catch(e){say(e.message,'error')}};
$('teachSave').onclick=async()=>{const task=$('teachTask').value.trim(),instruction=$('teachInstruction').value.trim(),st=$('teachStatus');if(task.length<4||instruction.length<4){st.textContent='Use-when aur instruction dono likho.';return}try{const r=await api('/api/lesson/propose',{task,steps:[instruction],evidence:'Owner-authored local instruction; awaiting explicit approval.'});st.textContent='Candidate saved. Neeche Learning approvals me Approve karo.';$('teachTask').value='';$('teachInstruction').value='';await lessons()}catch(e){st.textContent=e.message}};
$('upload').onclick=async()=>{const file=$('doc').files?.[0];if(!file){$('docsStatus').textContent='Select a .txt or .md file.';return}if(file.size>800000||!/\.(txt|md)$/i.test(file.name)){$('docsStatus').textContent='Only .txt/.md up to 800KB in this mini release.';return}try{const result=await api('/api/docs',{name:file.name,text:await file.text()});$('docsStatus').textContent=result.duplicate?'Already indexed (same hash).':`${result.name} indexed locally.`}catch(e){$('docsStatus').textContent=e.message}};
async function lessons(){const d=await api('/api/lessons');const candidates=d.lessons.filter(x=>x.status==='candidate');$('candidateCount').textContent=`(${candidates.length})`;$('candidates').replaceChildren();if(!candidates.length){const s=document.createElement('div');s.className='hint';s.textContent='No unreviewed candidates.';$('candidates').append(s)}for(const lesson of candidates.slice(-10)){const div=document.createElement('div');div.className='candidate';const title=document.createElement('b');title.textContent=lesson.task;const evidence=document.createElement('small');evidence.textContent=lesson.evidence;const row=document.createElement('div');row.className='row';const detail=document.createElement('small');detail.textContent=lesson.steps.join(' → ');div.append(title,detail,evidence,row);for(const decision of ['approve','reject']){const b=document.createElement('button');b.className=decision;b.textContent=decision==='approve'?'Approve skill':'Reject';row.append(b);b.onclick=async()=>{try{await api('/api/lesson/decision',{id:lesson.id,decision});await lessons();say(`${decision==='approve'?'Approved':'Rejected'} candidate: ${lesson.task}. Model weights unchanged.`)}catch(e){say(e.message,'error')}}}$('candidates').append(div)}}
$('mic').onclick=()=>{if(!confirm('Voice recognition can send microphone audio to your browser provider. Continue?'))return;const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){$('voiceStatus').textContent='This browser does not provide speech recognition. Type your command instead.';return}try{recognizer?.stop();recognizer=new R();recognizer.lang=$('language').value;recognizer.interimResults=false;recognizer.onresult=e=>{const transcript=e.results[e.results.length-1][0].transcript;$('voiceStatus').textContent=`Heard: ${transcript}`;submit(transcript)};recognizer.onerror=e=>$('voiceStatus').textContent=`Microphone/speech service: ${e.error}`;recognizer.start();$('voiceStatus').textContent='Listening…'}catch(e){$('voiceStatus').textContent=e.message}};

async function renderLocalVideo(){
 const sourcePath=$('videoPath').value.trim(),timestamps=$('videoTimestamps').value.trim(),globalChanges=$('videoChanges').value.trim(),btn=$('videoRender'),statusEl=$('videoStatus'),out=$('videoOutputs');
 out.replaceChildren();
 if(!sourcePath||!timestamps){statusEl.textContent='Source path aur timestamps required hain.';return}
 btn.disabled=true;statusEl.textContent='Rendering locally… FFmpeg is running.';
 try{
  const r=await api('/api/video/local-render',{sourcePath,timestamps,globalChanges});
  statusEl.textContent='Done · '+r.outputs.length+' clip(s) · '+r.outputDir;
  for(const item of r.outputs){const d=document.createElement('div');d.className='candidate';const b=document.createElement('b');b.textContent=item.name;const s=document.createElement('small');s.textContent='QA: '+item.qa+' · '+item.start+'s → '+item.end+'s · '+item.path;d.append(b,s);out.append(d)}
  say('Local video render complete. Output folder:\n'+r.outputDir+'\n\n'+r.outputs.map(x=>x.name+' · QA '+x.qa).join('\n'));
 }catch(e){statusEl.textContent=e.message;say('Video render failed: '+e.message,'error')}finally{btn.disabled=false}
}
$('videoRender').onclick=renderLocalVideo;

status();lessons().catch(()=>{});

// Research records are attributable catalog data, not a trained belief or system instruction.
async function researchSearch(){
 const q=$('researchQuery').value.trim();if(!q){$('researchStatus').textContent='Enter a paper title or topic.';return}
 const output=$('researchResults');output.replaceChildren();$('researchStatus').textContent='Searching indexed metadata and locally imported PDF text…';
 try{
  const r=await api('/api/research/search?q='+encodeURIComponent(q));
  $('researchStatus').textContent=`${r.catalogResults.length} catalog matches · ${r.textResults.length} imported page matches`;
  if(!r.catalogResults.length&&!r.textResults.length){output.textContent='No matching indexed title or local PDF text.';return}
  for(const p of r.catalogResults){
   const d=document.createElement('div');d.className='candidate';
   const h=document.createElement('b');h.textContent=`Paper ${p.id}: ${p.title_ur}`;
   const caption=document.createElement('small');caption.textContent=`${p.roman} · ${p.content_status} · Author: Engineer Muhammad Ali Mirza`;
   const open=document.createElement('button');open.type='button';open.className='secondary';open.textContent='Open source in Aethex browser';
   open.onclick=async()=>{try{await bridge('/browser/launch',{url:'about:blank'});await bridge('/browser/navigate',{url:p.source_url});const snap=await snapshot();say(`Research source opened: ${snap.title||snap.url}
${snap.url}
Catalog title only; paper content not verified.`)}catch(e){say(e.message,'error')}};
   d.append(h,caption,open);output.append(d);
  }
  for(const p of r.textResults){const d=document.createElement('div');d.className='candidate';const h=document.createElement('b');h.textContent=`Extracted PDF page ${p.page||'unknown'} · Paper ${p.paperId||'unknown'}`;const c=document.createElement('small');c.textContent=`${p.source}
${p.excerpt}
Source: ${p.sourceUrl||'unknown'}`;d.append(h,c);output.append(d)}
 }catch(e){$('researchStatus').textContent='Research search failed: '+e.message}
}
$('researchSearch').onclick=researchSearch;
$('researchQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();researchSearch()}});
