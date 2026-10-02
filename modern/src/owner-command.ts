import { api } from './api.js';
import { renderOwnerTeamConsole } from './owner-team-console.js';
import { aiChatPanelHtml, bindAiChat, connectorLightsPanelHtml, bindConnectorLights, designConsoleHtml, bindDesignConsole } from './panel-extras.js';

const esc = (v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

type OpsStatus = {ok:boolean; authenticated?:boolean; summary?:Record<string,unknown>; checks?:Array<Record<string,unknown>>; message?:string};

export function renderOwnerCommand(root: HTMLElement){
  if(location.pathname === '/admin/team') return void renderOwnerTeamConsole(root);
  root.innerHTML = `<div class="content-head owner-command-head"><div><span class="eyebrow">OWNER COMMAND CENTER</span><h1>AethexFlow Live Ops</h1><p>Real backend preview, fix center, script manager, updater gate, Train AI controls, and private Owner Council bridge. Owner session required for detailed operations.</p></div><div class="row wrap"><a class="ghost" href="/vqxmtprnkswzfdhy/studio">Owner login</a><a class="ghost" href="/admin/team">Team Console</a><a class="ghost" href="/admin/council">Council</a><button class="primary" id="opsRefresh">Refresh live status</button></div></div>
  <section class="ops-grid">
    <article class="panel ops-card"><h2>Live Preview</h2><div id="opsSummary" class="status">Checking owner session and backend status…</div><div id="opsChecks" class="ops-checks"></div></article>
    <article class="panel ops-card"><h2>Fix Center</h2><p class="status">Controlled repairs only. Risky actions require owner session + confirmation + audit log.</p><div id="opsFixes" class="ops-list"></div></article>
    <article class="panel ops-card"><h2>Script Manager</h2><p class="status">No raw shell access. Each script uses a registered safe runner.</p><div id="opsScripts" class="ops-list"></div></article>
    <article class="panel ops-card"><h2>Train AI</h2><p class="status">Knowledge candidates require owner approval before use in retrieval.</p><form id="trainCandidate" class="stack"><label class="field"><span>Candidate note</span><textarea id="trainText" rows="4" placeholder="Paste owner rule, architecture note, failed approach, or verified workflow…"></textarea></label><button class="ghost">Save candidate</button><button class="ghost" type="button" id="importMasterPack">Import curated verified pack</button><div id="trainStatus" class="status"></div></form></article>
    <article class="panel ops-card" id="councilCard"><h2>Aethex Council</h2><p class="status">Owner-only bridge to the separately deployed private Aethex Council. No private Council kernel, memory or agent storage is included here. Status stays BLOCKED until HTTPS endpoint and server-side bridge key are configured.</p><div id="councilStatus" class="status">Checking bridge…</div><div class="row wrap"><button class="ghost" type="button" id="councilHealth">Health</button><button class="ghost" type="button" id="councilAgents">Agents</button><button class="ghost" type="button" id="councilMemory">Memory</button><button class="ghost" type="button" id="councilAutomation">Automation check</button></div><form id="councilCommand" class="stack"><label class="field"><span>Owner command</span><textarea id="councilPrompt" rows="4" placeholder="Dispatch a private Council instruction…"></textarea></label><button class="primary">Dispatch Council</button></form></article>
    ${aiChatPanelHtml('ownerOpsAi','Owner AI chat','Private owner AI chat for admin operations. Uses owner-only /api/owner-ai and does not expose Council secrets.')}
    ${connectorLightsPanelHtml('ownerConnectorLights','Owner connector lights')}
    ${designConsoleHtml('ownerDesignConsole','Owner/Admin Design Console')}
    <article class="panel ops-card wide"><h2>Audit / Debug log</h2><pre id="opsLog" class="code-result">No checks yet.</pre></article>
  </section>`;
  root.querySelector('#opsRefresh')?.addEventListener('click',()=>void load(root));
  root.querySelector<HTMLFormElement>('#trainCandidate')?.addEventListener('submit', async e=>{
    e.preventDefault();
    const st=root.querySelector<HTMLElement>('#trainStatus')!, text=root.querySelector<HTMLTextAreaElement>('#trainText')!.value.trim();
    if(!text){st.textContent='Add a candidate note first.';return;}
    try{const r=await api.post('/api/ops/train/candidate',{type:'owner-note',title:text.slice(0,80),content:text},30000);st.textContent=`Candidate saved: ${r.id||'queued for owner review'}`;root.querySelector<HTMLTextAreaElement>('#trainText')!.value='';}
    catch(err){st.textContent=(err as Error).message}
  });
  root.querySelector<HTMLButtonElement>('#importMasterPack')?.addEventListener('click', async()=>{
    const st=root.querySelector<HTMLElement>('#trainStatus')!;
    st.textContent='Importing curated verified pack…';
    try{const r=await api.post('/api/ops/train/import-master',{confirm:true},30000);st.textContent=`Curated pack imported: ${r.id||r.item?.id||'candidate created'}`;}
    catch(err){st.textContent=(err as Error).message}
  });
  root.querySelector<HTMLButtonElement>('#councilHealth')?.addEventListener('click', async()=>void councilHealth(root));
  root.querySelector<HTMLButtonElement>('#councilAgents')?.addEventListener('click', async()=>void councilAction(root,'agents'));
  root.querySelector<HTMLButtonElement>('#councilMemory')?.addEventListener('click', async()=>void councilAction(root,'memory'));
  root.querySelector<HTMLButtonElement>('#councilAutomation')?.addEventListener('click', async()=>void councilAction(root,'automation'));
  root.querySelector<HTMLFormElement>('#councilCommand')?.addEventListener('submit', async e=>{
    e.preventDefault();
    const st=root.querySelector<HTMLElement>('#councilStatus')!, log=root.querySelector<HTMLElement>('#opsLog')!, prompt=root.querySelector<HTMLTextAreaElement>('#councilPrompt')!.value.trim();
    if(!prompt){st.textContent='Add a Council command first.';return;}
    st.textContent='Dispatching to private Council bridge…';
    try{const r=await api.post('/api/ops/council/bridge',{action:'dispatch',prompt},60000);st.textContent=`Council bridge status: ${r.status||'returned'}`;log.textContent=JSON.stringify(r,null,2);}
    catch(err){st.textContent=(err as Error).message}
  });
  bindAiChat(root,'ownerOpsAi','owner',()=> 'Owner Command Center context: live ops, fixes, scripts, updater, training, Council health, connector states.');
  bindConnectorLights(root,'ownerConnectorLights');
  bindDesignConsole(root,'ownerDesignConsole');
  void load(root);
  void councilHealth(root);
}

async function councilAction(root:HTMLElement, action:string){
  const st=root.querySelector<HTMLElement>('#councilStatus'), log=root.querySelector<HTMLElement>('#opsLog'); if(!st)return;
  st.textContent=`Running Council ${action}…`;
  try{const r=await api.post('/api/ops/council/bridge',{action,task:'admin-console-check'},60000);st.textContent=`Council ${action}: ${r.status||'returned'} · ${r.mode||''}`; if(log) log.textContent=JSON.stringify(r,null,2);}
  catch(err){st.textContent=(err as Error).message}
}

async function councilHealth(root:HTMLElement){
  const st=root.querySelector<HTMLElement>('#councilStatus'), log=root.querySelector<HTMLElement>('#opsLog'); if(!st)return;
  st.textContent='Checking private Council bridge…';
  try{const r=await api.get('/api/ops/council/bridge');st.textContent=`Council: ${r.status||'UNKNOWN'} · ${r.mode||r.config?.mode||'mode'} · ${r.endpoint||r.config?.endpoint||r.safe_hint||''}`; if(log) log.textContent=JSON.stringify(r,null,2);}
  catch(err){st.textContent=(err as Error).message}
}

async function load(root:HTMLElement){
  const summary=root.querySelector<HTMLElement>('#opsSummary')!, checks=root.querySelector<HTMLElement>('#opsChecks')!, fixes=root.querySelector<HTMLElement>('#opsFixes')!, scripts=root.querySelector<HTMLElement>('#opsScripts')!, log=root.querySelector<HTMLElement>('#opsLog')!;
  summary.textContent='Checking live ops status…'; checks.innerHTML=''; fixes.innerHTML=''; scripts.innerHTML='';
  try{
    const d:OpsStatus=await api.get('/api/ops/status');
    if(!d.authenticated){summary.innerHTML=`<b>Owner login required.</b><br><span class="status">Open Owner login first, then return here. Public users cannot see detailed ENV/provider/blockage data.</span>`;}
    else summary.innerHTML=Object.entries(d.summary||{}).map(([k,v])=>`<div class="ops-kv"><b>${esc(k)}</b><span>${esc(String(v))}</span></div>`).join('')||'No summary returned.';
    checks.innerHTML=(d.checks||[]).map(x=>card(String(x.id||x.label||'check'),String(x.status||'unknown'),String(x.safe_hint||x.reason||''),String(x.severity||'info'))).join('');
    const fixData=await api.get('/api/ops/fixes').catch((e:any)=>({items:[],error:e.message}));
    fixes.innerHTML=(fixData.items||[]).map((x:any)=>`<button class="ops-action" data-fix="${esc(x.id)}"><b>${esc(x.label)}</b><span>${esc(x.risk)} · ${esc(x.runner)}</span></button>`).join('')||`<p class="status">${esc(fixData.error||'No fixes available.')}</p>`;
    fixes.querySelectorAll<HTMLElement>('[data-fix]').forEach(btn=>btn.onclick=async()=>{const id=btn.dataset.fix||'';const ok=confirm(`Run: ${id}? Checks report real results; actions with no server implementation say so and change nothing.`);if(!ok)return;const r=await api.post('/api/ops/fix/run',{id,confirm:false},30000).catch((e:any)=>({ok:false,error:e.message}));log.textContent=JSON.stringify(r,null,2);});
    const scriptData=await api.get('/api/ops/scripts').catch((e:any)=>({items:[],error:e.message}));
    scripts.innerHTML=(scriptData.items||[]).map((x:any)=>`<button class="ops-action" data-script="${esc(x.id)}"><b>${esc(x.label)}</b><span>${esc(x.type)} · ${esc(x.risk)} · ${esc(x.runner)}</span></button>`).join('')||`<p class="status">${esc(scriptData.error||'No scripts available.')}</p>`;
    scripts.querySelectorAll<HTMLElement>('[data-script]').forEach(btn=>btn.onclick=async()=>{const id=btn.dataset.script||'';const r=await api.post('/api/ops/scripts/run',{id,dryRun:true},30000).catch((e:any)=>({ok:false,error:e.message}));log.textContent=JSON.stringify(r,null,2);});
    log.textContent=JSON.stringify({status:d, fixes:fixData.items?.length||0, scripts:scriptData.items?.length||0},null,2);
  }catch(err){summary.innerHTML=`<b>Live Ops blocked.</b><br><span class="status">${esc((err as Error).message)}</span>`;log.textContent=(err as Error).stack||String(err)}
}

function card(id:string,status:string,hint:string,severity:string){return `<div class="ops-check ${esc(severity)}"><b>${esc(id)}</b><span>${esc(status)}</span><small>${esc(hint)}</small></div>`}
