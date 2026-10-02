import{api,aethexAsk}from'./api.js';
import{recommendTasks}from'./task-discovery.js';
import{currentAccountScope}from'./store.js';
import type{ToolDef}from'./types.js';
const esc=(v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const fallback:ToolDef[]=[
 {id:'youtube-channel-audit',title:'Aethex YouTube Audit',description:'Public-data YouTube channel audit with health score, recent-video baseline, strengths, gaps and action plan.',status:'beta',category:'youtube',badge:'Beta'},
 {id:'website-health-check',title:'Website Health Check',description:'SEO basics, trust signals, accessibility basics, security headers and machine-readability checks.',status:'beta',category:'website',badge:'Beta'},
 {id:'shorts-creator',title:'Shorts Creator',description:'9:16 trim and local export using Video Studio.',status:'beta',category:'shorts',badge:'Local beta'},
 {id:'dubbing-studio',title:'Dubbing Studio',description:'User-supplied dubbed audio track and local mix/export.',status:'beta',category:'audio',badge:'Local beta'},
 {id:'rights-safe-audio-studio',title:'Rights-Safe Audio Studio',description:'Rights-gated local audio workflow.',status:'beta',category:'audio',badge:'Local beta'}
];
const EXECUTABLE_PUBLIC=new Set(['youtube-channel-audit','website-health-check','shorts-creator','dubbing-studio','rights-safe-audio-studio']);
type StoreCategory='daily'|'work'|'creative'|'research'|'system';
type StoreAction={kind:'tool'|'route';value:string};
type StoreTool=ToolDef&{title:string;category:StoreCategory;action:StoreAction;tags:string[];featured?:boolean};
const categoryLabels:Record<StoreCategory,string>={daily:'Everyday',work:'Productivity',creative:'Media & creative',research:'Audits & research',system:'Workspace'};
const builtInStore:StoreTool[]=[
 {id:'daily-chat',title:'Aethex AI Chat',description:'Your everyday assistant for questions, planning, writing and clear next steps.',category:'daily',action:{kind:'route',value:'/chat'},tags:['chat','ai','writing'],featured:true},
 {id:'youtube-channel-audit',title:'Aethex YouTube Audit',description:'Public-data channel audit with health score, recent-video baseline, strengths and action plan.',category:'research',action:{kind:'tool',value:'youtube-channel-audit'},tags:['youtube','analytics','creator'],featured:true},
 {id:'website-health-check',title:'Website Health Check',description:'Review SEO basics, trust signals, accessibility basics, security headers and machine-readability.',category:'research',action:{kind:'tool',value:'website-health-check'},tags:['website','seo','audit']},
 {id:'shorts-creator',title:'Shorts Creator',description:'Professional chat-driven Shorts workflow with source choice, timestamp changes, QA and Drive delivery.',category:'creative',action:{kind:'route',value:'/chat?workflow=video-edit'},tags:['shorts','reels','clips','timestamps','drive'],badge:'Pro workflow'},
 {id:'dubbing-studio',title:'Dubbing Studio',description:'Use your own translated audio track and export a local mix; neural dubbing backend is not active.',category:'creative',action:{kind:'route',value:'/video?mode=dubbing'},tags:['dubbing','dubbed','audio','translation'],badge:'Local beta'},
 {id:'rights-safe-audio-studio',title:'Rights-Safe Audio Studio',description:'Process owned/licensed audio locally with rights confirmation and WAV export.',category:'creative',action:{kind:'tool',value:'rights-safe-audio-studio'},tags:['audio','rights','cleanup','wav'],badge:'Local beta'},
 {id:'video-factory-local',title:'Video Factory (Windows)',description:'Recovered local source package for long-form production and 2–3 Shorts; Windows prerequisites apply.',category:'creative',action:{kind:'tool',value:'video-factory-local'},tags:['video','shorts','local','automation'],badge:'Local source'},
 {id:'image-studio',title:'Image Studio',description:'Create and refine images with the existing provider-aware image workspace.',category:'creative',action:{kind:'route',value:'/image'},tags:['image','design','creative'],featured:true},
 {id:'video-studio',title:'Video Studio',description:'Use the visual local-first editor, or start the professional automated edit workflow from Chat.',category:'creative',action:{kind:'route',value:'/video'},tags:['video','edit','creative']},
 {id:'aethex-workspace',title:'Aethex Workspace',description:'Native private workspace for projects, local knowledge and chat context. No third-party connector account required.',category:'work',action:{kind:'route',value:'/projects'},tags:['workspace','private','local','projects'],featured:true,badge:'Native'},
 {id:'projects-hub',title:'Projects Hub',description:'Keep related chats, notes and deliverables together in one project space.',category:'work',action:{kind:'route',value:'/projects'},tags:['projects','organize','work']},
 {id:'library',title:'Knowledge Library',description:'Browse saved reference material and bring relevant local context into chat when enabled.',category:'work',action:{kind:'route',value:'/library'},tags:['files','knowledge','notes']},
 {id:'automations',title:'Automations',description:'Open recurring workflows and task automation controls from one shortcut.',category:'system',action:{kind:'route',value:'/automations'},tags:['tasks','workflow','schedule']},
 {id:'personal-ai-tool-creator',title:'Private AI Tool Creator',description:'Build account-bound prompt tools for repeatable work; private tools never enter the public registry.',category:'work',action:{kind:'tool',value:'personal-ai-tool-creator'},tags:['custom','prompt','productivity']},
 {id:'creator-seo-pack',title:'Creator SEO Pack',description:'Generate YouTube titles, description, tags, chapters and a pinned-comment draft from one topic.',category:'research',action:{kind:'tool',value:'creator-seo-pack'},tags:['youtube','seo','titles','tags','description'],featured:true,badge:'AI'},
 {id:'hook-shorts-repurposer',title:'Hook & Shorts Repurposer',description:'Turn one long-form idea or transcript into retention hooks, Shorts scripts, captions and CTAs.',category:'creative',action:{kind:'tool',value:'hook-shorts-repurposer'},tags:['shorts','hooks','reels','repurpose','captions'],featured:true,badge:'AI'},
 {id:'thumbnail-brief-lab',title:'Thumbnail Brief Lab',description:'Create three distinct thumbnail concepts with short text, composition, contrast and image prompts.',category:'creative',action:{kind:'tool',value:'thumbnail-brief-lab'},tags:['thumbnail','youtube','design','ctr'],badge:'AI'},
 {id:'image-compressor',title:'Image Compressor & Converter',description:'Compress and convert images locally to JPEG, PNG or WebP with resize controls. Files stay in your browser.',category:'creative',action:{kind:'tool',value:'image-compressor'},tags:['image','compress','resize','webp','jpg','png'],badge:'Local'},
 {id:'keyword-cluster-lab',title:'Keyword Cluster Lab',description:'Turn a seed topic into search-intent clusters, supporting phrases, content angles and a clean editorial map without fabricated volume numbers.',category:'research',action:{kind:'tool',value:'keyword-cluster-lab'},tags:['keywords','seo','search','clusters','content'],featured:true,badge:'AI'},
 {id:'content-calendar-engine',title:'Content Calendar Engine',description:'Build a practical multi-platform publishing calendar from your topics, audience, cadence and production capacity.',category:'work',action:{kind:'tool',value:'content-calendar-engine'},tags:['calendar','content','planning','youtube','social'],featured:true,badge:'AI'},
 {id:'competitor-gap-lab',title:'Competitor Gap Lab',description:'Compare pasted competitor titles, topics and metrics to find documented gaps and testable content opportunities without inventing data.',category:'research',action:{kind:'tool',value:'competitor-gap-lab'},tags:['competitor','research','youtube','gap','analysis'],badge:'AI'},
 {id:'transcript-cleaner',title:'Transcript Cleaner',description:'Clean raw transcripts into readable paragraphs, speaker blocks, chapter candidates and publish-ready notes while preserving meaning.',category:'creative',action:{kind:'tool',value:'transcript-cleaner'},tags:['transcript','captions','subtitles','editing','notes'],badge:'AI'},
 {id:'content-brief-architect',title:'Content Brief & Script Architect',description:'Convert a topic into a research brief, viewer promise, structured outline, script beats, proof checklist and CTA.',category:'creative',action:{kind:'tool',value:'content-brief-architect'},tags:['script','brief','outline','research','youtube'],featured:true,badge:'AI'}
];
const toolGlyphs:Record<string,string>={
 'daily-chat':'✦','youtube-channel-audit':'▶','website-health-check':'◇','shorts-creator':'▣','dubbing-studio':'♫','rights-safe-audio-studio':'♪','video-factory-local':'▤',
 'image-studio':'◫','video-studio':'▷','projects-hub':'▦','library':'▤','automations':'⚙','personal-ai-tool-creator':'✚','creator-seo-pack':'⌁','hook-shorts-repurposer':'✂','thumbnail-brief-lab':'▧','image-compressor':'◌','keyword-cluster-lab':'#','content-calendar-engine':'▦','competitor-gap-lab':'⌕','transcript-cleaner':'≋','content-brief-architect':'✎'
};
let creatorCheckout='';
let auditCheckout='';
let singleToolCheckout='';

export async function renderTools(el:HTMLElement){
 el.innerHTML=`<div id="toolStore" class="tool-launcher-shell"><div class="tool-launcher-loading"><span class="launcher-loading-dot"></span><span>Loading tools…</span></div></div><div id="toolRunner" class="tool-runner tool-runner-page hidden" aria-live="polite"></div>`;
 let tools=fallback;
 let registryLoaded=false;
 try{const d=await api.get('/api/tools/registry?surface=website');if(Array.isArray(d.tools)){registryLoaded=true;tools=d.tools.filter((t:ToolDef)=>EXECUTABLE_PUBLIC.has(t.id));}singleToolCheckout=String(d.purchase?.singleTool?.embedUrl||d.purchase?.singleTool?.checkoutUrl||'');creatorCheckout=String(singleToolCheckout||d.purchase?.toolsCreator?.embedUrl||d.purchase?.toolsCreator?.checkoutUrl||'');auditCheckout=String(singleToolCheckout||d.purchase?.audit?.embedUrl||d.purchase?.audit?.checkoutUrl||'')}catch{}
 const executable=tools.filter(t=>t.enabled!==false&&t.visibility!=='private');
 const catalog=mergeRegistry(executable,registryLoaded);
 renderStore(el,catalog);
 const requested=new URLSearchParams(location.search).get('tool');if(requested){const id=normalizeRequested(requested);if(catalog.some(t=>t.action.kind==='tool'&&t.action.value===id))setTimeout(()=>openTool(el,id),0);else{const u=new URL(location.href);u.searchParams.delete('tool');history.replaceState({},'',u.pathname+u.search+u.hash)}}
}
function mergeRegistry(rows:ToolDef[],registryLoaded=false):StoreTool[]{
 const byId=new Map(builtInStore.map(t=>[t.id,t]));
 rows.forEach(row=>{const known=byId.get(row.id);if(known)byId.set(row.id,{...known,...row,category:known.category,title:row.title||known.title,description:row.description||known.description});});
 // A disabled tool in the managed public registry must disappear, not be
 // resurrected by the static launcher. Retain static fallback on API failure.
 if(registryLoaded){const enabled=new Set(rows.map(t=>t.id));for(const id of EXECUTABLE_PUBLIC)if(!enabled.has(id))byId.delete(id);}
 return [...byId.values()];
}
function categorize(t:StoreTool):StoreCategory{
 if(t.category in categoryLabels)return t.category;
 const text=`${t.id} ${t.title} ${t.description} ${(t as any).tags||''}`.toLowerCase();
 if(/image|video|design|creative/.test(text))return'creative';
 if(/search|web|audit|research|youtube|seo/.test(text))return'research';
 if(/project|library|prompt|write|work/.test(text))return'work';
 if(/automation|workflow|memory|system/.test(text))return'system';
 return'daily';
}
function glyphFor(t:StoreTool){return toolGlyphs[t.id]||esc(t.title.slice(0,1).toUpperCase())}
function statusFor(t:StoreTool){
 if(['youtube-channel-audit','website-health-check'].includes(t.id))return'API beta';
 if(['shorts-creator','dubbing-studio','rights-safe-audio-studio'].includes(t.id))return'Local beta';
 if(t.id==='video-factory-local')return'Windows source';
 if(t.id==='personal-ai-tool-creator')return'Private · sign in';
 if(['creator-seo-pack','hook-shorts-repurposer','thumbnail-brief-lab','keyword-cluster-lab','content-calendar-engine','competitor-gap-lab','transcript-cleaner','content-brief-architect'].includes(t.id))return'AI';
 if(t.id==='image-compressor')return'Local';
 if(t.id==='image-studio')return'Provider required';
 if(t.id==='automations')return'Workflow drafts';
 return'Workspace';
}
function launcherGridMarkup(tools:StoreTool[],query='',category='all'){
 const q=query.trim().toLowerCase();
 const visible=tools.filter(t=>(category==='all'||t.category===category)&&(!q||`${t.title} ${t.description} ${t.tags.join(' ')} ${categoryLabels[t.category]}`.toLowerCase().includes(q)));
 if(!visible.length)return`<div class="tool-launcher-empty"><b>No matching tools</b><span>Try a different category or search term.</span></div>`;
 return visible.map(t=>`<button class="tool-app" type="button" data-launch-id="${esc(t.id)}" data-category="${esc(t.category)}" aria-label="Open ${esc(t.title)} · ${esc(statusFor(t))}"><span class="tool-app-head"><span class="tool-app-icon" aria-hidden="true">${glyphFor(t)}</span><span class="tool-app-state">${esc(statusFor(t))}</span></span><span class="tool-app-label">${esc(t.title)}</span><span class="tool-app-description">${esc(t.description)}</span><span class="tool-app-open" aria-hidden="true">Open tool →</span></button>`).join('');
}
function catalogRowsMarkup(tools:StoreTool[]){
 return tools.map(t=>`<button class="tool-catalog-row" type="button" data-launch-id="${esc(t.id)}"><span class="tool-catalog-icon" data-category="${esc(t.category)}" aria-hidden="true">${glyphFor(t)}</span><span class="tool-catalog-copy"><b>${esc(t.title)}</b><small>${esc(t.description)}</small></span><span class="tool-catalog-meta">${esc(categoryLabels[t.category])}<em>${esc(statusFor(t))}</em></span></button>`).join('');
}
function renderStore(el:HTMLElement,tools:StoreTool[]){
 const store=el.querySelector<HTMLElement>('#toolStore')!;
 const normalized=tools.map(t=>({...t,category:categorize(t)}));
 store.innerHTML=`<header class="tool-library-intro"><span class="eyebrow">AETHEXFLOW / TOOLS LIBRARY</span><h1>Tools for real work.</h1><p>Use the existing utilities and workspaces without hunting through menus. Local, API and provider-dependent features are labelled clearly.</p><div class="tool-library-summary"><span><b>${normalized.filter(t=>EXECUTABLE_PUBLIC.has(t.id)).length}</b> public utilities</span><span><b>${normalized.length}</b> accessible entries</span><span>In-app browser: paired desktop companion</span></div></header>
 <div class="tool-launcher-top">
   <label class="tool-launcher-search"><span class="sr-only">Search tools</span><input id="storeSearch" type="search" placeholder="Search video, audio, website, audit…" autocomplete="off"><span class="tool-search-mark" aria-hidden="true">⌕</span></label>
   <button class="tool-store-shortcut" id="toolStoreButton" type="button" aria-expanded="false" aria-controls="toolCatalogSheet"><span class="tool-store-icon" aria-hidden="true">▤</span><span>List view</span></button>
  </div>
  <section id="toolCatalogSheet" class="tool-catalog-sheet hidden" aria-labelledby="toolCatalogTitle"><div class="tool-catalog-head"><div><span class="eyebrow">DIRECT ACCESS</span><h2 id="toolCatalogTitle">All available entries</h2><p>Utility capabilities and workspace shortcuts are distinct; beta labels describe actual limitations.</p></div><button class="icon" id="toolCatalogClose" type="button" aria-label="Close tools list">×</button></div><div class="tool-catalog-list">${catalogRowsMarkup(normalized)}</div></section>
  <nav class="tool-library-filters" id="toolLibraryFilters" aria-label="Filter tools by category"><button type="button" class="active" data-tool-category="all" aria-pressed="true">All <span>${normalized.length}</span></button>${(Object.keys(categoryLabels) as StoreCategory[]).map(key=>`<button type="button" data-tool-category="${key}" aria-pressed="false">${esc(categoryLabels[key])} <span>${normalized.filter(t=>t.category===key).length}</span></button>`).join('')}</nav>
  <div class="tool-subheading"><b>Explore tools</b><small id="toolVisibleCount" role="status" aria-live="polite">${normalized.length} entries</small></div>
  <div id="launcherGrid" class="tool-launcher-grid" aria-label="AethexFlow tools">${launcherGridMarkup(normalized)}</div>
  <p class="tool-launcher-hint">API beta requires a configured service; local beta uses supported browser media capabilities. No automatic neural dubbing is claimed.</p>
  <details class="tool-library-help"><summary>Not sure which tool to use? Describe your task</summary><section class="task-discovery" aria-labelledby="taskDiscoverTitle"><div class="row between wrap"><div><span class="eyebrow">START WITH YOUR TASK</span><h2 id="taskDiscoverTitle">What would you like to do?</h2></div><span class="status">Shortcuts to existing capabilities</span></div><div class="task-level-controls" role="group" aria-label="Task complexity"><button type="button" class="tiny active" data-task-level="all" aria-pressed="true">All tasks</button><button type="button" class="tiny" data-task-level="everyday" aria-pressed="false">Everyday</button><button type="button" class="tiny" data-task-level="work" aria-pressed="false">Work</button><button type="button" class="tiny" data-task-level="advanced" aria-pressed="false">Advanced</button></div><div id="taskRecommendations" class="task-recommendations" aria-live="polite"></div><button type="button" id="taskAskCustom" class="ghost task-custom hidden">Ask AethexFlow about this task →</button></section></details>`;
 bindStore(el,normalized);
}
function bindStore(el:HTMLElement,tools:StoreTool[]){
 const search=el.querySelector<HTMLInputElement>('#storeSearch')!;
 const grid=el.querySelector<HTMLElement>('#launcherGrid')!;
 const sheet=el.querySelector<HTMLElement>('#toolCatalogSheet')!;
 const storeButton=el.querySelector<HTMLButtonElement>('#toolStoreButton')!;
 const recommendations=el.querySelector<HTMLElement>('#taskRecommendations')!;
 const askCustom=el.querySelector<HTMLButtonElement>('#taskAskCustom')!;
 let taskLevel:'all'|'everyday'|'work'|'advanced'='all';
 let activeCategory='all';
 const showTasks=()=>{
  const found=recommendTasks(search.value,taskLevel,6);
  recommendations.innerHTML=found.map(t=>`<button class="task-recommendation" type="button" data-task-id="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(t.description)}</small></button>`).join('')||'<p class="status">No exact shortcut found. You can still ask AethexFlow about your task.</p>';
  recommendations.querySelectorAll<HTMLButtonElement>('[data-task-id]').forEach(button=>button.onclick=()=>{
   const t=found.find(x=>x.id===button.dataset.taskId);if(!t)return;
   if(t.workflow){routeTo('/chat?workflow='+encodeURIComponent(t.workflow));return;}
   if(t.prompt){routeTo('/chat');const input=document.querySelector<HTMLTextAreaElement>('#prompt');if(input){input.value=t.prompt;input.focus();}return;}
   routeTo(t.path);
  });
  const query=search.value.trim();askCustom.classList.toggle('hidden',!query);
  askCustom.onclick=()=>{routeTo('/chat');const input=document.querySelector<HTMLTextAreaElement>('#prompt');if(input){input.value=query;input.focus();}};
 };
 el.querySelectorAll<HTMLButtonElement>('[data-task-level]').forEach(button=>button.onclick=()=>{
  taskLevel=button.dataset.taskLevel as typeof taskLevel;
  el.querySelectorAll<HTMLButtonElement>('[data-task-level]').forEach(item=>{const active=item===button;item.classList.toggle('active',active);item.setAttribute('aria-pressed',String(active));});
  showTasks();
 });
 showTasks();
 const bindLaunchers=()=>el.querySelectorAll<HTMLElement>('[data-launch-id]').forEach(b=>b.onclick=()=>openStoreAction(el,b.dataset.launchId||'',tools));
 const updateGrid=()=>{
  const q=search.value.trim().toLowerCase();
  const count=tools.filter(t=>(activeCategory==='all'||t.category===activeCategory)&&(!q||`${t.title} ${t.description} ${t.tags.join(' ')} ${categoryLabels[t.category]}`.toLowerCase().includes(q))).length;
  grid.innerHTML=launcherGridMarkup(tools,search.value,activeCategory);
  el.querySelector<HTMLElement>('#toolVisibleCount')!.textContent=`${count} ${count===1?'entry':'entries'}`;
  bindLaunchers();showTasks();
 };
 el.querySelectorAll<HTMLButtonElement>('[data-tool-category]').forEach(button=>button.onclick=()=>{
  activeCategory=button.dataset.toolCategory||'all';
  el.querySelectorAll<HTMLButtonElement>('[data-tool-category]').forEach(b=>{const active=b===button;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  updateGrid();
 });
 search.oninput=updateGrid;
 storeButton.onclick=()=>{const opening=sheet.classList.contains('hidden');sheet.classList.toggle('hidden',!opening);storeButton.setAttribute('aria-expanded',String(opening));if(opening)sheet.scrollIntoView({block:'nearest'})};
 el.querySelector<HTMLElement>('#toolCatalogClose')!.onclick=()=>{sheet.classList.add('hidden');storeButton.setAttribute('aria-expanded','false');storeButton.focus()};
 search.onkeydown=e=>{if(e.key==='Escape'&&search.value){search.value='';updateGrid()}};
 bindLaunchers();
}
function routeTo(path:string){history.pushState({},'',path);window.dispatchEvent(new PopStateEvent('popstate'))}
function openStoreAction(el:HTMLElement,id:string,tools:StoreTool[]){const t=tools.find(x=>x.id===id||x.action.value===id);if(!t)return;if(t.action.kind==='tool'){openTool(el,t.action.value);return}routeTo(t.action.value)}
function normalizeRequested(x:string){return({youtube:'youtube-channel-audit',website:'website-health-check',creator:'personal-ai-tool-creator'}as Record<string,string>)[x]||x}
function openTool(el:HTMLElement,id:string){
 if(!builtInStore.some(t=>t.action.kind==='tool'&&t.action.value===id))return;
 const runner=el.querySelector<HTMLElement>('#toolRunner')!;
 const store=el.querySelector<HTMLElement>('#toolStore')!;
 const name=builtInStore.find(t=>t.id===id||t.action.value===id)?.title||id;
 store.classList.add('hidden');runner.classList.remove('hidden');
 runner.innerHTML=`<div class="tool-runner-nav"><button class="ghost" id="backToTools" type="button">← All tools</button><span>${esc(name)}</span></div><div id="toolRunnerBody"></div>`;
 const box=runner.querySelector<HTMLElement>('#toolRunnerBody')!;
 const back=runner.querySelector<HTMLButtonElement>('#backToTools')!;
 back.onclick=()=>{runner.classList.add('hidden');runner.innerHTML='';store.classList.remove('hidden');const u=new URL(location.href);u.searchParams.delete('tool');history.replaceState({},'',u.pathname+u.search+u.hash);el.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>el.querySelector<HTMLInputElement>('#storeSearch')?.focus(),120)};
 if(id==='personal-ai-tool-creator')openCreator(box);
 else if(id==='youtube-channel-audit')openYoutube(box);
 else if(id==='website-health-check')openWebsite(box);
 else if(id==='rights-safe-audio-studio')openAudioStudio(box);
 else if(id==='video-factory-local')openVideoFactory(box);
 else if(id==='creator-seo-pack')openCreatorSeoPack(box);
 else if(id==='hook-shorts-repurposer')openHookShorts(box);
 else if(id==='thumbnail-brief-lab')openThumbnailBrief(box);
 else if(id==='image-compressor')openImageCompressor(box);
 else if(id==='keyword-cluster-lab')openKeywordClusterLab(box);
 else if(id==='content-calendar-engine')openContentCalendarEngine(box);
 else if(id==='competitor-gap-lab')openCompetitorGapLab(box);
 else if(id==='transcript-cleaner')openTranscriptCleaner(box);
 else if(id==='content-brief-architect')openContentBriefArchitect(box);
 else box.innerHTML=`<section class="panel"><h2>${esc(id)}</h2><p class="status">This registry entry is visible but this web client has no executable adapter yet. It is not being presented as working.</p></section>`;
 el.scrollTo({top:0,behavior:'smooth'});
}

function aiToolShell(title:string,subtitle:string,fields:string,button:string):string{
 return `<section class="panel"><div class="row between wrap"><div><span class="eyebrow">AETHEXFLOW AI TOOL</span><h2>${esc(title)}</h2><p class="status">${esc(subtitle)}</p></div><span class="tool-badge">AI</span></div>${fields}<button class="primary" id="runAiTool" type="button">${esc(button)}</button><div id="aiToolStatus" class="status" role="status" aria-live="polite"></div><div id="aiToolResult" class="result"></div></section>`;
}
function copyResult(box:HTMLElement):void{
 const btn=box.querySelector<HTMLButtonElement>('#copyAiResult'); if(!btn)return;
 btn.onclick=async()=>{const out=box.querySelector<HTMLElement>('#aiToolResult');if(!out)return;try{await navigator.clipboard.writeText(out.innerText);btn.textContent='Copied';setTimeout(()=>btn.textContent='Copy output',1200)}catch{btn.textContent='Copy failed'}};
}
async function runAiPrompt(box:HTMLElement,prompt:string):Promise<void>{
 const status=box.querySelector<HTMLElement>('#aiToolStatus')!,out=box.querySelector<HTMLElement>('#aiToolResult')!;
 status.textContent='Generating…';out.innerHTML='';
 try{const text=await aethexAsk(prompt,[],[],undefined,'Creator tool: return practical, publish-ready output. Do not invent factual claims.');out.innerHTML=`<pre class="code-result" style="white-space:pre-wrap">${esc(text)}</pre><button class="ghost" id="copyAiResult" type="button">Copy output</button>`;status.textContent='Ready · review before publishing.';copyResult(box)}catch(err){status.textContent=(err as Error).message||'Generation failed.'}
}
function openCreatorSeoPack(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Creator SEO Pack','One input, a complete YouTube metadata package. Built for titles, search intent and packaging without keyword stuffing.',`<label class="field"><span>Video topic or rough transcript</span><textarea id="seoTopic" rows="8" maxlength="12000" placeholder="Example: How I built a Windows offline video dubbing player…"></textarea></label><div class="form-grid"><label>Audience<input id="seoAudience" maxlength="120" placeholder="e.g. software engineers"></label><label>Primary keyword<input id="seoKeyword" maxlength="120" placeholder="e.g. offline video dubbing"></label></div><p class="status">Output: 10 title variants, description, keyword/tag ideas, chapters when evidence supports them, pinned comment and 3 thumbnail text options.</p>`, 'Generate SEO pack');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const topic=(box.querySelector<HTMLTextAreaElement>('#seoTopic')!).value.trim();if(!topic)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Add a topic or transcript first.';const audience=(box.querySelector<HTMLInputElement>('#seoAudience')!).value.trim()||'the intended viewer';const keyword=(box.querySelector<HTMLInputElement>('#seoKeyword')!).value.trim()||'derive the primary search phrase from the topic';void runAiPrompt(box,`Create a YouTube Creator SEO Pack for this content. Audience: ${audience}. Primary keyword: ${keyword}. Content: ${topic}\n\nReturn clearly labeled sections: 10 distinct title options with different angles; one natural description with a strong first 2 lines; 15-25 relevant tags/phrases without spam; chapters only if timestamps or a defensible outline exists, otherwise say "Chapters: add after recording"; one pinned comment; 3 thumbnail text options of 2-5 words. Keep claims faithful to the supplied content and do not promise rankings or views.`)};
}
function openHookShorts(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Hook & Shorts Repurposer','Turn one long-form idea or transcript into multiple short-form assets without losing the original point.',`<label class="field"><span>Source idea, transcript or video notes</span><textarea id="shortsSource" rows="10" maxlength="16000" placeholder="Paste your transcript, outline or key points…"></textarea></label><div class="form-grid"><label>Target audience<input id="shortsAudience" maxlength="120" placeholder="e.g. beginner creators"></label><label>Platform<select id="shortsPlatform"><option>YouTube Shorts</option><option>Instagram Reels</option><option>TikTok</option><option>All three</option></select></label></div>`, 'Repurpose content');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const src=(box.querySelector<HTMLTextAreaElement>('#shortsSource')!).value.trim();if(!src)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Paste source content first.';const audience=(box.querySelector<HTMLInputElement>('#shortsAudience')!).value.trim()||'the target viewer';const platform=(box.querySelector<HTMLSelectElement>('#shortsPlatform')!).value;void runAiPrompt(box,`Repurpose this long-form content for ${platform}. Audience: ${audience}. Source: ${src}\n\nReturn: 12 hooks (first 1-2 seconds), 5 short scripts of 30-60 seconds, on-screen caption text, suggested cut points if timestamps exist, CTA variations, and 5 post captions. Keep every factual claim grounded in the source. Optimize for clarity and retention, not clickbait.`)};
}
function openThumbnailBrief(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Thumbnail Brief Lab','Generate concepts a designer can actually execute: short text, focal point, hierarchy, contrast and image-generation prompts.',`<label class="field"><span>Video title/topic</span><textarea id="thumbTopic" rows="5" maxlength="4000" placeholder="Paste your working title and explain what the viewer should understand instantly…"></textarea></label><div class="form-grid"><label>Brand style<input id="thumbStyle" maxlength="120" placeholder="e.g. premium tech, minimal"></label><label>Audience<input id="thumbAudience" maxlength="120" placeholder="e.g. developers"></label></div>`, 'Create thumbnail concepts');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const topic=(box.querySelector<HTMLTextAreaElement>('#thumbTopic')!).value.trim();if(!topic)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Add the video topic/title first.';const style=(box.querySelector<HTMLInputElement>('#thumbStyle')!).value.trim()||'clean professional';const audience=(box.querySelector<HTMLInputElement>('#thumbAudience')!).value.trim()||'general viewers';void runAiPrompt(box,`Create 3 materially different YouTube thumbnail briefs. Topic/title: ${topic}. Brand style: ${style}. Audience: ${audience}. For each concept provide: 2-5 word thumbnail text, focal subject, background, composition, contrast strategy, what to avoid, and a ready-to-use image-generation prompt. Keep text short and legible. Do not claim any concept will increase CTR; present them as testable variants.`)};
}
function openImageCompressor(box:HTMLElement):void{
 box.innerHTML=`<section class="panel"><div class="row between wrap"><div><span class="eyebrow">LOCAL MEDIA TOOL</span><h2>Image Compressor & Converter</h2><p class="status">Images stay in this browser. Resize, compress and convert to JPEG, PNG or WebP without uploading the original.</p></div><span class="tool-badge">Local</span></div><input id="imgFiles" type="file" accept="image/*" multiple><div class="form-grid"><label>Max width<input id="imgWidth" type="number" min="64" max="10000" value="2400"></label><label>Format<select id="imgFormat"><option value="image/webp">WebP</option><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option></select></label><label>Quality<input id="imgQuality" type="number" min="0.1" max="1" step="0.05" value="0.82"></label></div><button class="primary" id="compressImages" type="button">Compress images</button><div id="imgStatus" class="status" role="status"></div><div id="imgResults" class="list"></div></section>`;
 box.querySelector<HTMLElement>('#compressImages')!.onclick=async()=>{const input=box.querySelector<HTMLInputElement>('#imgFiles')!,files=[...(input.files||[])];const status=box.querySelector<HTMLElement>('#imgStatus')!,results=box.querySelector<HTMLElement>('#imgResults')!;if(!files.length){status.textContent='Choose one or more images first.';return}const width=Math.max(64,Math.min(10000,Number((box.querySelector<HTMLInputElement>('#imgWidth')!).value)||2400));const format=(box.querySelector<HTMLSelectElement>('#imgFormat')!).value;const quality=Math.max(.1,Math.min(1,Number((box.querySelector<HTMLInputElement>('#imgQuality')!).value)||.82));results.innerHTML='';for(const f of files){try{const url=URL.createObjectURL(f),img=new Image();await new Promise<void>((res,rej)=>{img.onload=()=>res();img.onerror=()=>rej(new Error('Could not decode image.'));img.src=url});const scale=Math.min(1,width/img.naturalWidth),w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale)),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d')!.drawImage(img,0,0,w,h);const blob=await new Promise<Blob|null>(r=>canvas.toBlob(r,format,quality));URL.revokeObjectURL(url);if(!blob)throw new Error('Browser could not encode this format.');const outUrl=URL.createObjectURL(blob),ext=format==='image/png'?'png':format==='image/jpeg'?'jpg':'webp',a=document.createElement('a');a.href=outUrl;a.download=`aethexflow-${f.name.replace(/\.[^.]+$/,'')}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(outUrl),15000);results.insertAdjacentHTML('beforeend',`<div class="status">${esc(f.name)} · ${(f.size/1048576).toFixed(2)} MB → ${(blob.size/1048576).toFixed(2)} MB · ${w}×${h}</div>`)}catch(err){results.insertAdjacentHTML('beforeend',`<div class="error">${esc(f.name)}: ${esc((err as Error).message)}</div>`)}}status.textContent='Done. Downloads were generated locally.'};
}

function checkoutButton(url:string,label='Buy AethexFLOW TOOL'){return url?`<a href="${esc(embedCheckout(url))}" class="primary lemonsqueezy-button">${esc(label)}</a>`:''}
function embedCheckout(url:string){try{const u=new URL(String(url||''),location.origin);u.searchParams.set('embed','1');return u.href}catch{return String(url||'')}}
function isPaidStoreTool(t:StoreTool){return t.id==='personal-ai-tool-creator'||t.status==='licensed'||t.badge?.toLowerCase().includes('license')}
function openCreator(box:HTMLElement){const account=currentAccountScope();if(!account||account==='guest'){box.innerHTML='<section class="panel"><h2>Private AI Tool Creator</h2><p>Sign in to use your account-bound private tools. Old unowned tools are preserved but not auto-imported.</p></section>';return;}const toolKey=`aethex.private.tools.v3.scope.${account}`;const saved=JSON.parse(localStorage.getItem(toolKey)||'[]');box.innerHTML=`<section class="panel"><h2>Private AI Tool Creator</h2><div class="form-grid"><label>Tool name<input id="tcName" placeholder="e.g. Proposal Reviewer"></label><label>Input label<input id="tcLabel" value="Input"></label></div><label class="field"><span>Purpose</span><textarea id="tcGoal" rows="4" placeholder="Describe exactly what this private tool should do."></textarea></label><button class="primary" id="tcCreate">Create tool</button>${creatorCheckout?checkoutButton(creatorCheckout,'Buy AethexFLOW TOOL'):''}<div class="status" id="tcStatus"></div><div id="tcSaved" class="list"></div></section>`;const renderSaved=()=>{const rows=JSON.parse(localStorage.getItem(toolKey)||'[]');box.querySelector<HTMLElement>('#tcSaved')!.innerHTML=rows.map((t:any,i:number)=>`<article class="panel"><div class="row between"><div><b>${esc(t.name)}</b><div class="status">${esc(t.desc||'Private tool')}</div></div><div class="row"><button class="tiny" data-run-private="${i}">Run</button><button class="tiny danger" data-del-private="${i}">Delete</button></div></div><div class="private-run hidden" data-private-box="${i}"><textarea rows="3" data-private-input="${i}" placeholder="${esc(t.inputLabel||'Input')}"></textarea><button class="primary" data-private-go="${i}">Run tool</button><pre class="code-result" data-private-out="${i}"></pre></div></article>`).join('')||'<div class="status">No private tools yet.</div>';box.querySelectorAll<HTMLElement>('[data-run-private]').forEach(b=>b.onclick=()=>box.querySelector<HTMLElement>(`[data-private-box="${b.dataset.runPrivate}"]`)?.classList.toggle('hidden'));box.querySelectorAll<HTMLElement>('[data-del-private]').forEach(b=>b.onclick=()=>{const a=JSON.parse(localStorage.getItem(toolKey)||'[]');a.splice(Number(b.dataset.delPrivate),1);localStorage.setItem(toolKey,JSON.stringify(a));renderSaved()});box.querySelectorAll<HTMLElement>('[data-private-go]').forEach(b=>b.onclick=async()=>{const i=Number(b.dataset.privateGo),a=JSON.parse(localStorage.getItem(toolKey)||'[]'),out=box.querySelector<HTMLElement>(`[data-private-out="${i}"]`)!;out.textContent='Running…';try{const d=await api.post('/api/tools/creator',{action:'run',tool:a[i],input:(box.querySelector<HTMLTextAreaElement>(`[data-private-input="${i}"]`)!).value,provider:'aethex-auto'});out.textContent=d.text||'No response'}catch(err){out.textContent=(err as Error).message}})};renderSaved();box.querySelector<HTMLElement>('#tcCreate')!.onclick=async()=>{const st=box.querySelector<HTMLElement>('#tcStatus')!;st.textContent='Creating…';try{const d=await api.post('/api/tools/creator',{action:'create',name:(box.querySelector<HTMLInputElement>('#tcName')!).value,goal:(box.querySelector<HTMLTextAreaElement>('#tcGoal')!).value,inputLabel:(box.querySelector<HTMLInputElement>('#tcLabel')!).value,provider:'aethex-auto'});const a=JSON.parse(localStorage.getItem(toolKey)||'[]');a.unshift(d.spec);localStorage.setItem(toolKey,JSON.stringify(a.slice(0,50)));st.textContent='Created and saved locally.';renderSaved()}catch(err:any){st.textContent=err.code==='TOOLS_CREATOR_REQUIRED'?'Tools Creator license or owner access is required.':err.message}}}

function reportPrint(title:string, content:string):void {
 const popup=window.open('','_blank');
 if(!popup){alert('Allow pop-ups to print or save this report as PDF.');return}
 popup.document.open();
 popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
 body{font:14px/1.55 system-ui,Arial,sans-serif;max-width:850px;margin:32px auto;color:#171717;padding:0 16px}
 h1{border-bottom:3px solid #bd1c25;padding-bottom:12px}h2{margin-top:25px}li{margin:6px 0}
 .note{background:#f5f5f5;padding:13px;border-left:3px solid #bd1c25}table{border-collapse:collapse;width:100%}
 td,th{border:1px solid #ddd;text-align:left;padding:7px}@page{size:A4;margin:16mm}
 @media print{body{margin:0;padding:0}}</style></head><body><h1>${esc(title)}</h1>${content}
 <p class="note">AethexFlow AI · Generated from public observations and explicitly labeled heuristics. Verify consequential decisions independently.</p>
 </body></html>`);
 popup.document.close();
 popup.focus();
 popup.print();
}

function openYoutube(box:HTMLElement):void {
 let printable='';
 let freePrintable='';
 box.innerHTML=`<section class="panel"><h2>YouTube Channel Audit</h2>
 <p class="status">Public channel statistics and a sample of up to 24 recent uploads. No private CTR, retention or impressions.</p>
 <form id="ytForm" class="inline-form"><input id="ytChannel" aria-label="YouTube handle or channel URL" placeholder="@handle or youtube.com/channel/..." maxlength="300" required><button class="primary">Free audit</button></form>
 <div id="ytResult" class="result" role="status"></div><button id="ytFreePrint" class="ghost hidden" type="button">Print / Save free report as PDF</button>
 <details class="panel"><summary>Paid audit + illustrative forecast</summary>
 <p class="status">Requires a valid YouTube Audit or Tools Creator license. Forecast scenarios are assumptions, not measured private analytics.</p>
 ${auditCheckout?checkoutButton(auditCheckout,'Buy AethexFLOW TOOL'):'<p class="status">Monthly single-tool checkout has not been configured. Existing valid license keys still work.</p>'}
 ${creatorCheckout&&creatorCheckout!==auditCheckout?checkoutButton(creatorCheckout,'Buy AethexFLOW TOOL'):''}
 <form id="ytPaidForm"><label class="field"><span>License key</span><input id="ytLicense" type="password" autocomplete="off" maxlength="200" required></label>
 <details><summary>Advanced scenario assumptions (optional)</summary><p class="status">Values 0.75–1.25. All default to 1. Higher competition means a harder environment.</p>
 <div class="form-grid">${['audienceFit','momentum','competition','novelty','packaging','retention','satisfaction'].map(name=>`<label>${esc(name)}<input data-forecast="${name}" type="number" min="0.75" max="1.25" step="0.05" value="1" required></label>`).join('')}</div></details>
 <button class="primary" type="submit">Run paid audit</button></form><div id="ytPaidResult" class="result" role="status"></div>
 <button id="ytPrint" class="ghost hidden" type="button">Print / Save as PDF</button></details></section>`;
 box.querySelector<HTMLFormElement>('#ytForm')!.onsubmit=async e=>{
  e.preventDefault();const out=box.querySelector<HTMLElement>('#ytResult')!;
  freePrintable='';box.querySelector<HTMLElement>('#ytFreePrint')!.classList.add('hidden');
  out.textContent='Auditing public channel data…';
  try{
   const d=await api.post('/api/tools/run',{toolId:'youtube-channel-audit',input:{channel:box.querySelector<HTMLInputElement>('#ytChannel')!.value.trim()}});
   const a=d.audit||{};const metrics=a.metrics||{};
   const points=[['Score',a.score??'Not enough data'],['Grade',a.grade??'—'],['Subscribers',metrics.subscribers??'Hidden'],['Average views',metrics.averageViews??'—'],['Uploads analyzed',metrics.videosAnalyzed??0]];
   out.innerHTML=`<h3>${esc(d.channel?.title||'Channel')}</h3><div class="metric-grid">${points.map(([label,value])=>`<div><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('')}</div>
   <h4>Observed strengths</h4><ul>${(a.strengths||[]).map((item:string)=>`<li>${esc(item)}</li>`).join('')||'<li>No evidence-based strength in this sample.</li>'}</ul>
   <h4>Areas to inspect</h4><ul>${(a.opportunities||[]).map((item:string)=>`<li>${esc(item)}</li>`).join('')}</ul>
   <p class="status">${esc(a.methodology||'')}</p>`;
   freePrintable=out.innerHTML;box.querySelector<HTMLElement>('#ytFreePrint')!.classList.remove('hidden');
  }catch(err){out.innerHTML=`<div class="error">${esc((err as Error).message)}</div>`;}
 };
 box.querySelector<HTMLElement>('#ytFreePrint')!.onclick=()=>{if(freePrintable)reportPrint('YouTube Free Audit',freePrintable)};
 box.querySelector<HTMLFormElement>('#ytPaidForm')!.onsubmit=async e=>{
  e.preventDefault();printable='';box.querySelector<HTMLElement>('#ytPrint')!.classList.add('hidden');
  const out=box.querySelector<HTMLElement>('#ytPaidResult')!;out.textContent='Validating license and gathering public data…';
  try{
   const forecastFactors:Record<string,number>={};
   box.querySelectorAll<HTMLInputElement>('[data-forecast]').forEach(input=>{forecastFactors[input.dataset.forecast||'']=Number(input.value)});
   const d=await api.post('/api/audit/paid',{channel:box.querySelector<HTMLInputElement>('#ytChannel')!.value.trim(),licenseKey:box.querySelector<HTMLInputElement>('#ytLicense')!.value.trim(),forecastFactors});
   box.querySelector<HTMLInputElement>('#ytLicense')!.value='';
   const a=d.paid||{},f=a.forecast||{};
   const metricRows=[['Videos sampled',a.videosAnalyzed],['Median observed lifetime views',a.medianViews],['Avg public engagement',`${a.engagementRatePct}%`],['Avg days between uploads',a.avgDaysBetweenUploads??'Not enough data'],['Short videos in sample',a.shortsCount]];
   const summary=`<h2>${esc(d.channel?.title||'YouTube channel')}</h2><table>${metricRows.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${esc(v??'—')}</td></tr>`).join('')}</table>
    <h2>Priorities</h2><ol>${(a.priorities||[]).map((p:string)=>`<li>${esc(p)}</li>`).join('')}</ol>
    <h2>Illustrative scenario — not a statistical prediction</h2><p>${esc(f.available?`P10: ${f.p10} · P50: ${f.p50} · P90: ${f.p90} · Sample: ${f.sampleSize}`:f.reason||'Unavailable')}</p>
    <p>${esc(f.basis||'')}</p><p class="note">${esc(f.limitation||'')}</p>
    <h2>Sampled uploads (highest public views)</h2><table><tr><th>Title</th><th>Views</th><th>Public engagement</th></tr>${(a.topVideos||[]).slice(0,10).map((v:any)=>`<tr><td>${esc(v.title)}</td><td>${esc(v.views)}</td><td>${esc(v.engagementRate)}%</td></tr>`).join('')}</table>`;
   out.innerHTML=summary;
   printable=summary;box.querySelector<HTMLElement>('#ytPrint')!.classList.remove('hidden');
  }catch(err){box.querySelector<HTMLInputElement>('#ytLicense')!.value='';out.innerHTML=`<div class="error">${esc((err as Error).message)}</div>`;}
 };
 box.querySelector<HTMLElement>('#ytPrint')!.onclick=()=>{if(printable)reportPrint('YouTube Paid Audit',printable)};
}

function openWebsite(box:HTMLElement):void {
 let printable='';
 box.innerHTML=`<section class="panel"><h2>Website Health Check</h2>
 <p class="status">Public HTML, headers and robots/sitemap audit. Optional Google PageSpeed measurement is independent of our heuristic; no legal/security certification.</p>
 <form id="whForm" class="inline-form"><input id="whUrl" aria-label="Website URL" type="text" maxlength="500" placeholder="https://example.com" required><label class="field"><input id="whLighthouse" type="checkbox"> Optional Google Lighthouse (sends public URL to Google, consumes API quota)</label><button class="primary">Check</button></form>
 <div id="whResult" class="result" role="status"></div><button id="whPrint" class="ghost hidden" type="button">Print / Save as PDF</button></section>`;
 box.querySelector<HTMLFormElement>('#whForm')!.onsubmit=async e=>{
  e.preventDefault();const out=box.querySelector<HTMLElement>('#whResult')!;out.textContent='Checking publicly accessible page…';printable='';box.querySelector<HTMLElement>('#whPrint')!.classList.add('hidden');
  try{
   const d=await api.post('/api/tools/run',{toolId:'website-health-check',input:{url:box.querySelector<HTMLInputElement>('#whUrl')!.value.trim(),includeLighthouse:box.querySelector<HTMLInputElement>('#whLighthouse')!.checked}});
   const metricRows=[['Overall heuristic',d.overall],['SEO signals',d.scores?.seo],['Trust signals',d.scores?.trust],['Accessibility basics',d.scores?.accessibility],['Conversion signals',d.scores?.conversion],['Machine readability',d.scores?.machineReadability]];
   const findings=Array.isArray(d.findings)?d.findings:[];
   const lh=d.lighthouse||{status:'not-requested'};
   const lighthouseText=lh.status==='measured'?`<h3>Google Lighthouse — mobile lab measurement</h3><table>${Object.entries(lh.scores||{}).map(([k,v])=>`<tr><th>${esc(k)}</th><td>${v===null?'Unavailable':esc(v)+'/100'}</td></tr>`).join('')}</table><p>Measured: ${esc(lh.measuredAt||'Not supplied')} · Lighthouse ${esc(lh.lighthouseVersion||'unknown')}</p><p>${esc(lh.method||'')}</p><h4>Observed metrics</h4><table>${Object.entries(lh.vitals||{}).map(([k,v]:[string,any])=>`<tr><th>${esc(k)}</th><td>${esc(v?.display||'Unavailable')}</td></tr>`).join('')}</table>`:`<p class="status">Google PageSpeed: ${esc(lh.status||'not-requested')} — ${esc(lh.reason||'No measurement')}</p>`;
   printable=`<h2>${esc(d.url||'Website')}</h2><table>${metricRows.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${esc(v??'—')}/100</td></tr>`).join('')}</table>
    <h2>Observed findings</h2><ol>${findings.map((f:any)=>`<li><strong>${esc(f.title)} (${esc(f.severity)})</strong>: ${esc(f.detail)}</li>`).join('')}</ol>${lighthouseText}
    <p class="note">${esc(d.method||'')}</p>`;
   out.innerHTML=printable;box.querySelector<HTMLElement>('#whPrint')!.classList.remove('hidden');
  }catch(err){out.innerHTML=`<div class="error">${esc((err as Error).message)}</div>`;}
 };
 box.querySelector<HTMLElement>('#whPrint')!.onclick=()=>{if(printable)reportPrint('Website Health Check',printable)};
}


/** Existing vetted, owner-provided single-page audio utility in an isolated same-site frame. */
function openAudioStudio(box:HTMLElement):void{
 box.innerHTML=`<section class="panel"><h2>Rights-Safe Audio Studio</h2><p class="status">Local file processing. Confirm rights before export. The tool is isolated from your account session and does not receive AI credentials.</p><iframe class="embedded-audio-studio" title="AethexFlow Rights-Safe Audio Studio" src="/embedded-tools/audio/index.html" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-downloads" style="display:block;width:100%;min-height:860px;border:0;border-radius:14px"></iframe></section>`;
}
function openVideoFactory(box:HTMLElement):void{
 box.innerHTML='<section class="panel"><h2>Aethex Flow Studio v0.2 · Windows source package</h2><p>This local-first Aethex Flow Studio v0.2 package is separate from the web app. It opens a dark branded editor for idea → script → scenes → preview → render, with manual fallback when local AI is offline. It uses Python/Streamlit, FFmpeg for final render, Ollama optionally, and optional voices. Review the included scripts before setup.</p><p><a class="primary" download="Aethex_Flow_Studio_v0.2.zip" href="/downloads/Aethex_Flow_Studio_v0.2.zip">Download Aethex Flow Studio v0.2 ZIP</a></p><p class="status">For browser-local manual trimming and 9:16 export, use the Shorts Creator card.</p></section>';
}

function openKeywordClusterLab(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Keyword Cluster Lab','Build an intent map from a seed topic. The tool deliberately avoids inventing search-volume numbers.',`<label class="field"><span>Seed topic</span><input id="kwSeed" maxlength="180" placeholder="e.g. offline video dubbing software"></label><label class="field"><span>Audience / market</span><input id="kwAudience" maxlength="180" placeholder="e.g. Windows creators, global audience"></label><label class="field"><span>Known phrases or questions (optional)</span><textarea id="kwKnown" rows="5" maxlength="6000" placeholder="Paste Search Console terms, keyword exports or phrases you already have…"></textarea></label>`,'Build keyword clusters');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const seed=box.querySelector<HTMLInputElement>('#kwSeed')!.value.trim();if(!seed)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Add a seed topic first.';const audience=box.querySelector<HTMLInputElement>('#kwAudience')!.value.trim()||'the target audience';const known=box.querySelector<HTMLTextAreaElement>('#kwKnown')!.value.trim()||'No external keyword dataset supplied.';void runAiPrompt(box,`Build a search-intent keyword map. Seed: ${seed}. Audience/market: ${audience}. Known phrases supplied by the user: ${known}\n\nReturn: 8-12 intent clusters; 5-10 phrases per cluster; intent label; one primary content angle per cluster; suggested title; internal-link relationship between clusters; and a priority framework based ONLY on relevance, specificity and apparent intent. Do not fabricate search volume, CPC, difficulty, ranking positions or trend percentages. If the supplied dataset contains metrics, preserve them and label them as user-supplied.`)};
}
function openContentCalendarEngine(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Content Calendar Engine','Turn strategy into a realistic publishing system across long-form and short-form channels.',`<div class="form-grid"><label>Core niche<input id="calNiche" maxlength="180" placeholder="e.g. developer tools / AI productivity"></label><label>Weeks<input id="calWeeks" type="number" min="1" max="12" value="4"></label><label>Long-form / week<input id="calLong" type="number" min="0" max="7" value="1"></label><label>Shorts / week<input id="calShort" type="number" min="0" max="14" value="3"></label></div><label class="field"><span>Existing topics, offers or constraints</span><textarea id="calContext" rows="7" maxlength="8000" placeholder="Products, audience, launches, topics to avoid, available production time…"></textarea></label>`,'Build calendar');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const niche=box.querySelector<HTMLInputElement>('#calNiche')!.value.trim();if(!niche)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Add a niche first.';const weeks=Number(box.querySelector<HTMLInputElement>('#calWeeks')!.value)||4;const longs=Number(box.querySelector<HTMLInputElement>('#calLong')!.value)||0;const shorts=Number(box.querySelector<HTMLInputElement>('#calShort')!.value)||0;const context=box.querySelector<HTMLTextAreaElement>('#calContext')!.value.trim()||'No additional constraints.';void runAiPrompt(box,`Create a ${weeks}-week creator content calendar for the niche: ${niche}. Weekly cadence: ${longs} long-form videos and ${shorts} Shorts. Context/constraints: ${context}\n\nReturn a schedule with week/slot, platform, format, working title, viewer intent, hook, proof/source needed, CTA, repurposing relationship and production effort. Balance discovery, education, trust and conversion. Do not claim future performance or fabricate facts.`)};
}
function openCompetitorGapLab(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Competitor Gap Lab','Analyze supplied competitor evidence. No hidden scraping and no invented metrics.',`<label class="field"><span>Your channel / product positioning</span><textarea id="gapOwn" rows="5" maxlength="5000" placeholder="Audience, offer, positioning, topics you cover…"></textarea></label><label class="field"><span>Competitor data</span><textarea id="gapData" rows="11" maxlength="18000" placeholder="Paste competitor titles, URLs, dates, views, likes, comments or notes. Keep one item per line when possible."></textarea></label><p class="status">Only information you paste is treated as competitor evidence. Missing metrics remain unknown.</p>`,'Find documented gaps');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const own=box.querySelector<HTMLTextAreaElement>('#gapOwn')!.value.trim();const data=box.querySelector<HTMLTextAreaElement>('#gapData')!.value.trim();if(!own||!data)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Add both your positioning and competitor data.';void runAiPrompt(box,`Perform a competitor content-gap analysis. Our positioning: ${own}\nCompetitor evidence supplied by the user:\n${data}\n\nReturn: observed topic clusters; repeated competitor angles; underserved questions; format gaps; audience-intent gaps; opportunities with rationale; 10 testable content ideas; and a testable-not-guaranteed note for each. Treat only supplied data as evidence. Never invent competitor traffic, subscribers, rankings, search volume, engagement or dates.`)};
}
function openTranscriptCleaner(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Transcript Cleaner','Clean messy speech-to-text output without silently changing factual meaning.',`<label class="field"><span>Raw transcript</span><textarea id="trText" rows="15" maxlength="30000" placeholder="Paste raw transcript, auto-captions or meeting notes…"></textarea></label><div class="form-grid"><label>Output style<select id="trStyle"><option>Readable article</option><option>YouTube script</option><option>Speaker notes</option><option>Show notes</option></select></label><label>Language<select id="trLang"><option>Keep original language</option><option>English</option><option>Urdu</option></select></label></div>`,'Clean transcript');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const src=box.querySelector<HTMLTextAreaElement>('#trText')!.value.trim();if(!src)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Paste a transcript first.';const style=box.querySelector<HTMLSelectElement>('#trStyle')!.value;const lang=box.querySelector<HTMLSelectElement>('#trLang')!.value;void runAiPrompt(box,`Clean this transcript into ${style}. Language instruction: ${lang}. Preserve meaning, names, numbers and claims. Fix obvious transcription errors only when context makes the correction highly reliable; otherwise mark [unclear]. Remove filler only when it does not alter meaning. Return: cleaned transcript, chapter candidates based only on topic transitions, key takeaways, and uncertain terms to manually check. Source:\n${src}`)};
}
function openContentBriefArchitect(box:HTMLElement):void{
 box.innerHTML=aiToolShell('Content Brief & Script Architect','From topic to a production-ready brief, evidence checklist and script structure.',`<label class="field"><span>Topic / working title</span><input id="briefTopic" maxlength="240" placeholder="What are you making?" /></label><div class="form-grid"><label>Audience<input id="briefAudience" maxlength="160" placeholder="Who is it for?"></label><label>Format<select id="briefFormat"><option>YouTube long-form</option><option>YouTube Short</option><option>Blog / SEO article</option><option>Product video</option><option>Newsletter</option></select></label></div><label class="field"><span>Known facts, sources or product details</span><textarea id="briefFacts" rows="8" maxlength="12000" placeholder="Paste reliable facts, URLs, product specs or research notes…"></textarea></label>`,'Build content brief');
 box.querySelector<HTMLElement>('#runAiTool')!.onclick=()=>{const topic=box.querySelector<HTMLInputElement>('#briefTopic')!.value.trim();if(!topic)return(box.querySelector<HTMLElement>('#aiToolStatus')!).textContent='Add a topic first.';const audience=box.querySelector<HTMLInputElement>('#briefAudience')!.value.trim()||'the intended audience';const format=box.querySelector<HTMLSelectElement>('#briefFormat')!.value;const facts=box.querySelector<HTMLTextAreaElement>('#briefFacts')!.value.trim()||'No source material supplied; identify what must be researched before making factual claims.';void runAiPrompt(box,`Build a production-ready content brief for ${format}. Topic: ${topic}. Audience: ${audience}. Supplied facts/sources: ${facts}\n\nReturn: viewer promise; why this matters; user intent; 3 hook options; structured outline; scene/script beats; proof/evidence checklist; claims that require verification; objections; CTA; repurposing ideas; and final QA checklist. Never present unsupplied facts as verified. Mark research gaps clearly.`)};
}
