import { normalizeUrl } from './browser.js';
import { planBrowserTask,browserCandidate,nextBrowserStep } from './browser-agent.js';
import { aethexAsk, aethexAskStream, api, createLiveVoiceSession, naturalSpeech } from './api.js';
import { renderAccount } from './account.js';
import { renderPrivateWorkspace } from './private-workspace.js';
import { renderMemory } from './memory.js';
import { renderImage } from './image.js';
import { looksLikeImageFile, prepareImageData } from './image-utils.js';
import { renderMarkdown } from './markdown.js';
import { browserView, chatView, emptyChat, shell } from './render.js';
import { go, viewFromPath } from './router.js';
import {
  clearMessages, completeReplyForSession, deleteSession, ensureSession, loadSession, renameSession,
  activeProject, saveLibrary, saveMessages, saveProjects, saveSettings, hasSavedSettings, defaults, setActiveProject, setTemporary, state, uid, switchAccountScope, currentAccountScope, scopedSessionKey
} from './store.js';
import { renderTools } from './tools.js';
import { renderTeamPanel } from './team-panel.js';
import { renderVideo,applyVideoMode } from './video.js';
import { renderOwner } from './owner.js';
import { renderPalestine } from './palestine.js';
import { renderConnectors } from './connectors.js';
import { renderOwnerCommand } from './owner-command.js';
import { designConsoleHtml, bindDesignConsole, userToolLinkerHtml, bindUserToolLinker, connectorLightsPanelHtml, bindConnectorLights } from './panel-extras.js';
import { currentPublicConfig, getPublicConfig } from './public-config.js';
import { updateSeo } from './seo.js';
import type { Attachment, ChatMessage, LibraryItem, ViewName } from './types.js';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = (s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as HTMLElement[];
const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const app = $('#app')!;
let publicConfig = currentPublicConfig();
let activeReplyController: AbortController | null = null;
let activeReplyId = '';
let activeSpeechController: AbortController | null = null;
let activeSpeechAudio: HTMLAudioElement | null = null;
let liveVoice: {pc:RTCPeerConnection;dc:RTCDataChannel;media:MediaStream;audio:HTMLAudioElement;started:boolean;closing:boolean;events:Array<{role:'user'|'assistant';delta:string;start:number;end:number}>;usageSeconds:number;timer:number|null}|null=null;
let libraryCloudState:'idle'|'loading'|'ready'|'error'='idle';
let libraryCloudError='';
const PORTAL_STATE_KEY='aethexflow.interactive.workspace.r64.v1';
const VIDEO_EDIT_WORKFLOW='video-edit';
function workflowStorageKey(sessionId=state.activeSessionId){return scopedSessionKey('aethex.chat.workflow.'+(sessionId||'none'))}
function activeChatWorkflow(){return state.activeSessionId?sessionStorage.getItem(workflowStorageKey())||'':''}
function setActiveChatWorkflow(value:string){if(!state.activeSessionId)return;const key=workflowStorageKey();if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key)}
function videoEditWorkflowIntro(){return [
  '### Professional Video Edit',
  '',
  'Tell me **which source video** to use and paste all timestamp ranges. The source is your choice; it is not tied to StreamYard.',
  '',
  'Current executable source path: a completed video download in the paired Aethex browser. Open Drive, StreamYard, Dropbox, a client portal, or another permitted source in that browser and download the video first.',
  '',
  'Example:',
  '',
  '`Source: interview-master.mp4`',
  '`00:12 - 00:36`',
  '`Hook | 01:05 - 01:42 | focus right zoom 1.2`',
  '`02:10 - 02:44 | phone hide`',
  '`Global: keep framing clean and natural`',
  '`Drive folder: Client Shorts`',
  '',
  'Aethex will render **1080×1920**, run output QA, upload the approved MP4s to Google Drive, and return the Drive links in this chat.'
].join('\n')}
function startVideoEditWorkflowChat(push=true){
  setTemporary(false);setActiveProject(null);clearMessages();ensureSession();setActiveChatWorkflow(VIDEO_EDIT_WORKFLOW);
  state.messages.push({id:uid(),role:'assistant',content:videoEditWorkflowIntro(),createdAt:Date.now()});
  if(!saveMessages())showStorageWarning();
  navigate('chat',push);renderChat();renderHistory();setTimeout(()=>$<HTMLTextAreaElement>('#prompt')?.focus(),30);
}

const titles: Record<ViewName, string> = {
  dashboard: 'Dashboard', 'my-workspace':'Workspace + Free Studio', chat: 'AethexFlow AI', browser: 'In-app Browser', tools: 'Tools', team: 'Team', image: 'Image Studio',
  video: 'Video Studio', automations: 'Automations', projects: 'Projects', library: 'Library',
  account: 'Account', memory: 'Memory', settings: 'Settings', palestine: 'Palestine', 'owner-command': 'Live Ops', info: 'AethexFlow'
};

if (location.pathname.startsWith('/vqxmtprnkswzfdhy')) renderOwner(app);
else boot();

function boot() {
  app.innerHTML = shell();
  $('#view-chat')!.innerHTML = chatView();
  $('#view-browser')!.innerHTML = browserView();
  applyTheme();

  // Keep first paint lean: only bind the persistent studios here. Dynamic/data-backed views render on navigation.
  renderImage($('#view-image')!);
  renderVideo($('#view-video')!);
  void syncAccountTopbar();

  bindNav();
  bindCommandPalette();
  bindChat();
  bindBrowser();
  bindExternalContext();
  renderHistory();

  getPublicConfig().then(cfg => {
    publicConfig = cfg;
    if (state.view === 'info') renderInfo();
    else if (state.view === 'account') void renderAccount($('#view-account')!);
    else if (state.view === 'chat') renderChat();
    applyPublicRuntimeConfig(cfg);
  });

  // Do not load previous account's unscoped browser storage before authentication.
  const refreshAccountScope=async()=>{
    let id:string|null=null;
    try{const info=await api.get('/api/account-auth');if(info.authenticated&&info.account?.id)id=String(info.account.id)}catch{
      // Fail closed on offline/failed identity check: remove previous account content from UI.
      id=null;
    }
    if(switchAccountScope(id)){
      libraryCloudState='idle';libraryCloudError='';
      await syncLibraryFromServer(true);
      applyTheme();syncBridgeUi();
      renderChat();renderHistory();
      if(state.view==='dashboard')renderDashboard();
      if(state.view==='projects')renderProjects();
      if(state.view==='library')renderLibrary();
      if(state.view==='my-workspace')void renderPrivateWorkspace($('#view-my-workspace')!);
    }
  };
  window.addEventListener('aethex:account-changed', () => {void syncAccountTopbar();void refreshAccountScope();});
  window.addEventListener('popstate', () => navigate(viewFromPath(), false));
  navigate(viewFromPath(), false);
  void refreshAccountScope();
}


async function syncAccountTopbar() {
  const b = $('#accountTop'); if (!b) return;
  try {
    const d = await api.get('/api/account-auth');
    b.textContent = d?.authenticated ? 'Account' : 'Sign in';
    b.setAttribute('aria-label', d?.authenticated ? 'Open your AethexFlow account' : 'Sign in or create an AethexFlow account');
  } catch {
    b.textContent = 'Sign in';
  }
}

function applyTheme() {
  const root=document.documentElement;
  root.dataset.theme=state.settings.theme;
  root.dataset.density=state.settings.density||'comfortable';
  root.dataset.textScale=state.settings.textScale||'normal';
  root.dataset.motion=state.settings.reducedMotion?'reduced':'full';
}
function applyPublicRuntimeConfig(cfg:any){
  const accent=cfg?.identity?.accent||'red';document.documentElement.dataset.accent=accent;if(!hasSavedSettings()&&cfg?.identity?.defaultTheme){state.settings.theme=cfg.identity.defaultTheme;applyTheme();}
  document.body.dataset.sidebar=cfg?.ui?.sidebarMode||'simple';document.body.dataset.density=cfg?.ui?.density||'comfortable';
  const prompt=$<HTMLTextAreaElement>('#prompt');if(prompt&&cfg?.ui?.composerPlaceholder)prompt.placeholder=cfg.ui.composerPlaceholder;
  const greeting=$('#homeGreeting');if(greeting&&cfg?.ui?.greeting)greeting.textContent=cfg.ui.greeting;
  const name=cfg?.identity?.appName||'AethexFlow AI';if(state.view==='chat'){const t=$('#topTitle');if(t)t.textContent=name;}
  const featureMap:any={image:'imageStudio',video:'videoStudio',tools:'tools',projects:'projects',library:'library',browser:'browser',memory:'memory',automations:'automations',dashboard:'dashboard','my-workspace':'privateWorkspace',team:'teamWorkspaces','owner-command':'ownerCommand'};
  Object.entries(featureMap).forEach(([view,key])=>{$$(`[data-view="${view}"]`).forEach(el=>{el.classList.toggle('runtime-hidden',cfg?.features?.[String(key)]===false)});});
  $$('.home-palestine').forEach(el=>el.classList.toggle('runtime-hidden',cfg?.ui?.showPalestineHome===false));
  $('#commandOpen')?.classList.toggle('runtime-hidden',cfg?.ui?.showCommandSearch===false);$('#commandOpenSidebar')?.classList.toggle('runtime-hidden',cfg?.ui?.showCommandSearch===false);$('#liveVoice')?.classList.toggle('runtime-hidden',cfg?.voice?.liveEnabled===false);
}

function navigate(v: ViewName, push = false) {
  state.view = v;
  $$('.view').forEach(x => x.classList.remove('active'));
  $(`#view-${v}`)?.classList.add('active');
  $$('[data-view]').forEach(x => x.classList.toggle('active', x.getAttribute('data-view') === v));
  const t = $('#topTitle'); if (t) t.textContent = titles[v];
  const more = document.querySelector<HTMLDetailsElement>('#moreNav');
  if (more && ['dashboard','my-workspace','browser','automations','memory'].includes(v)) more.open = true;
  updateSeo(v);
  $('#sidebar')?.classList.remove('open');
  if (push) go(v);
  if(v==='chat'){
    const requested=new URLSearchParams(location.search).get('workflow');
    if(requested===VIDEO_EDIT_WORKFLOW){
      const u=new URL(location.href);u.searchParams.delete('workflow');history.replaceState({},'',u.pathname+u.search+u.hash);
      startVideoEditWorkflowChat(false);return;
    }
  }

  if (v === 'dashboard') renderDashboard();
  if (v === 'my-workspace') void renderPrivateWorkspace($('#view-my-workspace')!);
  if (v === 'settings') renderSettings();
  if (v === 'palestine') renderPalestine($('#view-palestine')!);
  if (v === 'owner-command') renderOwnerCommand($('#view-owner-command')!);
  if (v === 'projects') renderProjects();
  if (v === 'library') { renderLibrary(); void syncLibraryFromServer(); }
  if (v === 'memory') void renderMemory($('#view-memory')!);
  if (v === 'account') void renderAccount($('#view-account')!);
  if (v === 'automations') renderAutomations();
  if (v === 'tools') void renderTools($('#view-tools')!);
  if (v === 'video') applyVideoMode(new URLSearchParams(location.search).get('mode')||'edit');
  if (v === 'team') void renderTeamPanel($('#view-team')!);
  if (v === 'info') renderInfo();
}

function bindNav() {
  document.addEventListener('click', e => {
    const wf=(e.target as HTMLElement).closest<HTMLElement>('[data-chat-workflow]');
    if(wf?.dataset.chatWorkflow===VIDEO_EDIT_WORKFLOW){e.preventDefault();startVideoEditWorkflowChat(true);return;}
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-view]');
    if (el?.dataset.view) navigate(el.dataset.view as ViewName, true);
    const qp = (e.target as HTMLElement).closest<HTMLElement>('[data-prompt]');
    if (qp) {
      navigate('chat', true);
      const ta = $<HTMLTextAreaElement>('#prompt');
      if (ta) { ta.value = qp.dataset.prompt || ''; ta.focus(); }
    }
  });
  $('#menu')?.addEventListener('click', () => { const menu=$('#menu')!, sidebar=$('#sidebar')!; const open=sidebar.classList.toggle('open'); menu.setAttribute('aria-expanded',String(open)); });
  $('#theme')?.addEventListener('click', () => {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    saveSettings(); applyTheme();
  });
  $('#newChat')?.addEventListener('click', () => {
    setTemporary(false);
    setActiveProject(null);
    clearMessages();
    renderChat(); renderHistory(); navigate('chat', true);
  });
  $('#tempChat')?.addEventListener('click', () => {
    setActiveProject(null); setTemporary(!state.temporary); renderChat(); renderHistory(); navigate('chat', true);
  });
  $('#historySearch')?.addEventListener('input', renderHistory);
}


const commandItems: { view: ViewName; title: string; desc: string; keys: string }[] = [
  { view: 'chat', title: 'Chat', desc: 'Ask, rewrite, reason and execute next steps', keys: 'assistant conversation prompt' },
  { view: 'projects', title: 'Projects', desc: 'Focused project spaces and local briefs', keys: 'project workspace sources instructions' },
  { view: 'tools', title: 'Tools', desc: 'Android-style focused utilities and paid tools', keys: 'tools library website youtube shorts dubbing audio studio' },
  { view: 'browser', title: 'In-app Browser (desktop pairing)', desc: 'In-page Chromium viewport and approved local navigation', keys: 'website inside app browser chromium' },
  { view: 'team', title: 'Team Panel', desc: 'Team members, custom tools and team interaction feed', keys: 'workspace members team tools collaboration feed' },
  { view: 'library', title: 'Library', desc: 'Local sources, files and workspace export/import', keys: 'files knowledge sources' },
  { view: 'image', title: 'Image Studio', desc: 'Image generation and editing workspace', keys: 'studio design create image' },
  { view: 'video', title: 'Video Studio', desc: 'Local-first video editing and export', keys: 'studio shorts edit video' },
  { view: 'memory', title: 'Memory', desc: 'Durable knowledge and privacy controls', keys: 'memory knowledge privacy' },
  { view: 'settings', title: 'Settings', desc: 'Connections, providers, privacy, diagnostics', keys: 'config google resend oauth email' },
  { view: 'account', title: 'Account', desc: 'Sign in, license, billing and verification', keys: 'login signup billing license' },
  { view: 'owner-command', title: 'Live Ops', desc: 'Owner command center for probes, fixes, scripts and training candidates', keys: 'admin owner live ops fix center scripts train ai' }
];

function bindCommandPalette() {
  const overlay = $('#commandPalette'), input = $<HTMLInputElement>('#commandInput'), results = $('#commandResults');
  if (!overlay || !input || !results) return;
  const render = () => {
    const q = input.value.trim().toLowerCase();
    const rows = commandItems.filter(item => !q || `${item.title} ${item.desc} ${item.keys}`.toLowerCase().includes(q)).slice(0, 10);
    results.innerHTML = rows.map((item, i) => `<button class="command-row ${i === 0 ? 'active' : ''}" data-command-view="${item.view}" role="option"><span>${esc(item.title)}</span><small>${esc(item.desc)}</small></button>`).join('') || '<p class="status">No command found.</p>';
    results.querySelectorAll<HTMLElement>('[data-command-view]').forEach(b => b.onclick = () => { close(); navigate(b.dataset.commandView as ViewName, true); });
  };
  const open = () => { overlay.classList.remove('hidden'); input.value = ''; render(); setTimeout(() => input.focus(), 20); };
  const close = () => overlay.classList.add('hidden');
  $('#commandOpen')?.addEventListener('click', open);
  $('#commandOpenSidebar')?.addEventListener('click', open);
  $('#commandClose')?.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  input.addEventListener('input', render);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Enter') { const first = results.querySelector<HTMLElement>('[data-command-view]'); if (first) { e.preventDefault(); close(); navigate(first.dataset.commandView as ViewName, true); } }
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); }
    else if (e.key === 'Escape' && !overlay.classList.contains('hidden')) close();
  });
}

function renderHistory() {
  const box = $('#recentChats'); if (!box) return;
  const q = ($<HTMLInputElement>('#historySearch')?.value || '').toLowerCase();
  const rows = state.sessions.filter(x => !q || x.title.toLowerCase().includes(q)).slice(0, 12);
  box.innerHTML = rows.map(s => `<div class="history-row ${s.id === state.activeSessionId ? 'active' : ''}" data-session="${esc(s.id)}"><button class="history-title" data-load-session="${esc(s.id)}">${esc(s.title)}</button><button class="history-more" aria-label="More actions for ${esc(s.title)}" data-history-more="${esc(s.id)}">⋯</button></div>`).join('') || '<div class="status history-empty">No saved chats</div>';
  box.querySelectorAll<HTMLElement>('[data-load-session]').forEach(b => b.onclick = () => {
    loadSession(b.dataset.loadSession || ''); renderChat(); renderHistory(); navigate('chat', true);
  });
  box.querySelectorAll<HTMLElement>('[data-history-more]').forEach(b => b.onclick = () => {
    const id = b.dataset.historyMore || '', act = prompt('Type rename or delete');
    if (act === 'delete') { deleteSession(id); renderHistory(); renderChat(); }
    else if (act === 'rename') { const title = prompt('New title'); if (title) { renameSession(id, title); renderHistory(); } }
  });
}

function renderDashboard() {
    const el = $('#view-dashboard')!;
    const chats = state.sessions.slice(0, 4);
    const projects = state.projects.slice(0, 3);
    const portal = readPortalState();
    const range = portal.analyticsRange || '7d';
    const metrics = workspaceMetrics(range);
    const statusBoard = renderWorkflowBoard(portal);
    const uploadCount = portal.assets?.length || 0;
    const notificationCount = portal.notifications?.length || 0;
    el.innerHTML = `<div class="dashboard dashboard-r64" aria-labelledby="dashboardTitle">
      <div class="dashboard-head dashboard-hero-r64">
        <div><span class="eyebrow">AETHEXFLOW AI PLATFORM</span><h1 id="dashboardTitle">Simple AI tools for real digital work.</h1><p>Chat, audit, research, organize files, run focused utilities, submit assets, track work, and keep project context together. This is the public AethexFlow AI tools workspace — not an agency portal.</p><div class="dashboard-hero-actions"><button class="primary" id="dashboardNewChat">＋ New chat</button><button class="ghost" data-view="tools">Explore tools</button><button class="ghost" data-view="team">Team panel</button><button class="ghost" id="dashboardThemeToggle">${state.settings.theme==='dark'?'Light mode':'Dark mode'}</button><button class="ghost" data-view="account">${portal.authenticated?'Account dashboard':'Login / Signup'}</button></div></div>
        <aside class="panel mini-auth-card" aria-live="polite"><span class="eyebrow">DASHBOARD STATE</span><b id="dashboardAuthState">Checking session…</b><small id="dashboardAuthHint">Protected cloud features need sign-in; local tools still work.</small><div class="mini-badges"><span>${state.projects.length} projects</span><span>${state.library.length} library items</span><span>${state.sessions.length} chats</span></div></aside>
      </div>
      <section class="dashboard-consult panel" aria-labelledby="consultTitle"><div><span class="eyebrow">TASK STARTER</span><h2 id="consultTitle">What outcome do you need?</h2><p class="status">Describe the task. AethexFlow will choose the simplest reliable route and keep limitations visible.</p></div><form id="dashboardConsult" class="dashboard-consult-form"><label class="sr-only" for="dashboardPrompt">Ask AethexFlow a question</label><textarea id="dashboardPrompt" rows="2" maxlength="20000" placeholder="Example: check this website, make a client report, improve this copy, summarize this file…"></textarea><button class="primary">Ask AethexFlow</button></form></section>
      <section class="dashboard-grid dashboard-grid-wide">
        <article class="panel analytics-card" aria-labelledby="workspaceAnalyticsTitle"><div class="row between"><div><span class="eyebrow">INTERACTIVE WORKSPACE SIGNALS</span><h2 id="workspaceAnalyticsTitle">Live local analytics preview</h2></div><div class="segmented" role="group" aria-label="Date range">${['7d','30d','90d'].map(x=>`<button class="tiny ${range===x?'active':''}" data-range="${x}">${x}</button>`).join('')}</div></div><p class="status">Uses real local workspace counts only. No fake revenue, CTR, or YouTube analytics are displayed.</p><div class="analytics-metrics"><span><b>${metrics.chats}</b><small>Chats</small></span><span><b>${metrics.projects}</b><small>Projects</small></span><span><b>${metrics.library}</b><small>Library</small></span><span><b>${metrics.tasks}</b><small>Tracked tasks</small></span></div><div class="chart-wrap" title="Local workspace activity preview">${renderLocalChart(metrics.series)}</div></article>
        <article class="panel calculator-card" aria-labelledby="estimateTitle"><span class="eyebrow">WORKFLOW ESTIMATOR</span><h2 id="estimateTitle">Interactive package calculator</h2><p class="status">Planning aid only. Final price/scope still requires human confirmation.</p><label class="field"><span>Videos / tasks per month</span><input id="calcTasks" type="range" min="1" max="30" value="${portal.calc?.tasks||8}"><output id="calcTasksOut"></output></label><label class="field"><span>Complexity</span><select id="calcComplexity"><option value="simple">Simple</option><option value="standard">Standard</option><option value="advanced">Advanced</option></select></label><label class="field"><span>Add-ons</span><select id="calcAddon"><option value="none">None</option><option value="thumbs">Thumbnails / creatives</option><option value="ops">Ops + reports</option></select></label><div class="estimate-result" id="estimateResult"></div></article>
      </section>
      <section class="dashboard-grid dashboard-grid-wide">
        <article class="panel audit-form-card" aria-labelledby="auditFormTitle"><span class="eyebrow">LIVE TOOL FORM</span><h2 id="auditFormTitle">Channel / website audit request</h2><p class="status">Validates input and sends a structured request into AethexFlow Chat; the actual report is not marked verified until the tool/API returns evidence.</p><form id="auditRequestForm" class="stack"><label class="field"><span>URL</span><input id="auditUrl" type="url" placeholder="https://youtube.com/@channel or https://example.com" required></label><label class="field"><span>Goal / niche</span><input id="auditGoal" type="text" maxlength="180" placeholder="Example: improve retention, SEO, trust, packaging"></label><button class="primary">Start audit in Chat</button><p class="status" id="auditFormStatus"></p></form></article>
        <article class="panel dropzone-card" aria-labelledby="assetDropTitle"><div class="row between"><div><span class="eyebrow">ASSET SUBMISSION</span><h2 id="assetDropTitle">File upload dropzone</h2></div><b>${uploadCount}</b></div><p class="status">Text/data files are saved to Library. Media files are tracked as local asset records unless cloud storage is configured.</p><label class="asset-drop" id="assetDrop"><input id="assetFiles" type="file" multiple hidden><span>Drop files here or click to choose</span><small>Scripts, briefs, brand files, thumbnails, sample videos</small><progress id="assetProgress" value="0" max="100"></progress></label><div class="asset-list">${(portal.assets||[]).slice(0,4).map((a:any)=>`<div><b>${esc(a.name)}</b><small>${esc(a.type||'file')} · ${Math.max(1,Math.round((a.size||0)/1024))} KB</small></div>`).join('')||'<p class="status">No submitted assets yet.</p>'}</div></article>
      </section>
      <section class="dashboard-grid dashboard-grid-wide">
        <article class="panel workflow-card" aria-labelledby="workflowTitle"><div class="row between"><div><span class="eyebrow">WORKFLOW TRACKER</span><h2 id="workflowTitle">Client/project order & approval board</h2></div><button class="ghost" id="addWorkflowItem">Add sample task</button></div><p class="status">Local-first Kanban tracker for real work stages. Move items as drafts become ready, approved, or published.</p>${statusBoard}</article>
        <article class="panel integrations-card" aria-labelledby="integrationsTitle"><div class="row between"><div><span class="eyebrow">INTEGRATIONS</span><h2 id="integrationsTitle">Connection manager</h2></div><button class="text-button" data-view="settings">Settings</button></div><div class="integration-list"><div><b>Google Account</b><span id="googleConnectBadge" class="badge pending">Checking…</span><button class="tiny" id="googleConnectBtn">Connect</button></div><div><b>YouTube channel</b><span class="badge muted">Not connected</span><button class="tiny" id="youtubeConnectBtn">Prepare OAuth</button></div><div><b>StreamYard / Live ops</b><span class="badge muted">Manual</span><button class="tiny" id="streamyardHelpBtn">Setup note</button></div></div><div class="notification-center"><div class="row between"><b>Notifications</b><button class="tiny" id="clearNotifications">Clear</button></div><div id="dashboardNotifications">${(portal.notifications||[]).slice(0,5).map((n:any)=>`<p>${esc(n.text)} <small>${new Date(n.at).toLocaleTimeString()}</small></p>`).join('')||'<p class="status">No workflow notifications yet.</p>'}</div><small>${notificationCount} stored event${notificationCount===1?'':'s'}</small></div></article>
      </section>
      <section class="dashboard-grid dashboard-grid-wide">
        ${designConsoleHtml('publicDesignConsole','AethexFlow AI Design Console')}
        ${userToolLinkerHtml('publicUserToolLinker','Link private tools to AethexFlow Store')}
      </section>
      <section class="dashboard-grid dashboard-grid-wide">
        ${connectorLightsPanelHtml('publicConnectorLights','AethexFlow connector lights')}
      </section>
      <div class="dashboard-grid"><section class="panel" aria-labelledby="dashboardChatsTitle"><div class="row between"><div><span class="eyebrow">RECENT</span><h2 id="dashboardChatsTitle">Recent chats</h2></div><button class="text-button" data-view="chat">Open chat</button></div><div class="dashboard-list">${chats.map(s=>`<button class="dashboard-row" data-dashboard-session="${esc(s.id)}"><span>${esc(s.title)}</span><small>${new Date(s.updatedAt).toLocaleDateString()}</small></button>`).join('')||'<p class="status">No saved chats yet. Start a new conversation.</p>'}</div></section><section class="panel" aria-labelledby="dashboardProjectsTitle"><div class="row between"><div><span class="eyebrow">ORGANIZE</span><h2 id="dashboardProjectsTitle">Projects</h2></div><button class="text-button" data-view="projects">View all</button></div><div class="dashboard-list">${projects.map(p=>`<button class="dashboard-row" data-dashboard-project="${esc(p.id)}"><span>${esc(p.name)}</span><small>${esc(p.notes||'Project notes')}</small></button>`).join('')||'<p class="status">No projects yet. Add one to keep work together.</p>'}</div></section><section class="panel" aria-labelledby="dashboardToolsTitle"><div class="row between"><div><span class="eyebrow">FOCUSED TOOLS</span><h2 id="dashboardToolsTitle">Ready utilities</h2></div><button class="text-button" data-view="tools">View all</button></div><div class="dashboard-tool-links"><button data-dashboard-tool="youtube">YouTube Audit <small>Public channel signals</small></button><button data-dashboard-tool="website">Website Health <small>SEO and trust checks</small></button><button data-dashboard-tool="shorts">Shorts Creator <small>Local 9:16 export</small></button><button data-dashboard-tool="dubbing">Dubbing Studio <small>Supplied audio track</small></button></div></section></div>
    </div>`;
    bindDashboardR64(el);
    bindDesignConsole(el,'publicDesignConsole');
    bindUserToolLinker(el,'publicUserToolLinker');
    bindConnectorLights(el,'publicConnectorLights');
}

function readPortalState(){
  try{const raw=localStorage.getItem(`${PORTAL_STATE_KEY}.${currentAccountScope()||'guest'}`);return raw?JSON.parse(raw):{analyticsRange:'7d',assets:[],tasks:[],notifications:[],calc:{tasks:8,complexity:'standard',addon:'none'}}}catch{return {analyticsRange:'7d',assets:[],tasks:[],notifications:[],calc:{tasks:8,complexity:'standard',addon:'none'}}}
}
function writePortalState(next:any){try{localStorage.setItem(`${PORTAL_STATE_KEY}.${currentAccountScope()||'guest'}`,JSON.stringify(next));return true}catch{return false}}
function pushDashboardNotice(portal:any,text:string){portal.notifications=[{id:uid(),text,at:Date.now()},...(portal.notifications||[])].slice(0,30);writePortalState(portal)}
function workspaceMetrics(range:string){
  const days=range==='90d'?90:range==='30d'?30:7, since=Date.now()-days*86400000;
  const chats=state.sessions.filter(s=>s.updatedAt>=since).length;
  const messages=state.sessions.flatMap(s=>s.messages||[]).filter(m=>m.createdAt>=since).length+state.messages.filter(m=>m.createdAt>=since).length;
  const projects=state.projects.filter(p=>(p.updatedAt||0)>=since).length;
  const library=state.library.filter(i=>(i.addedAt||0)>=since).length;
  const portal=readPortalState(); const tasks=(portal.tasks||[]).filter((t:any)=>(t.updatedAt||0)>=since).length;
  const base=[chats,messages,projects,library,tasks].map(n=>Math.max(0,n));
  return {chats,messages,projects,library,tasks,series:base.every(n=>n===0)?[1,1,1,1,1]:base};
}
function renderLocalChart(series:number[]){
  const max=Math.max(1,...series), labels=['Chats','Msgs','Projects','Library','Tasks'];
  return `<svg viewBox="0 0 420 150" role="img" aria-label="Local workspace activity chart">${series.map((v,i)=>{const h=110*(v/max),x=28+i*78,y=122-h;return `<g><rect x="${x}" y="${y}" width="44" height="${h}" rx="10"></rect><text x="${x+22}" y="142" text-anchor="middle">${labels[i]}</text><title>${labels[i]}: ${v}</title></g>`}).join('')}</svg>`;
}
function renderWorkflowBoard(portal:any){
  const cols=['Submitted','Scripting','Editing','Approval','Published'];
  const tasks=(portal.tasks&&portal.tasks.length?portal.tasks:[{id:'sample-brief',title:'Example: website audit report',stage:'Submitted',updatedAt:Date.now()},{id:'sample-draft',title:'Example: thumbnail review',stage:'Approval',updatedAt:Date.now()}]);
  return `<div class="kanban-board">${cols.map(col=>`<div class="kanban-col"><b>${col}</b>${tasks.filter((t:any)=>t.stage===col).map((t:any)=>`<button class="kanban-card" data-task-id="${esc(t.id)}"><span>${esc(t.title)}</span><small>Click to move →</small></button>`).join('')||'<small class="status">Empty</small>'}</div>`).join('')}</div>`;
}
function bindDashboardR64(el:HTMLElement){
  const portal=readPortalState();
  $('#dashboardNewChat')!.onclick = () => { setActiveProject(null); clearMessages(); renderChat(); renderHistory(); navigate('chat', true); };
  $('#dashboardThemeToggle')!.onclick=()=>{state.settings.theme=state.settings.theme==='dark'?'light':'dark';saveSettings();applyTheme();renderDashboard();};
  $('#dashboardConsult')!.addEventListener('submit', e => { e.preventDefault(); const prompt = $<HTMLTextAreaElement>('#dashboardPrompt')!.value.trim(); if (!prompt) return; navigate('chat', true); const ta = $<HTMLTextAreaElement>('#prompt'); if (ta) { ta.value = prompt; ta.focus(); } });
  el.querySelectorAll<HTMLElement>('[data-range]').forEach(btn=>btn.onclick=()=>{portal.analyticsRange=btn.dataset.range||'7d';writePortalState(portal);renderDashboard();});
  el.querySelectorAll<HTMLElement>('[data-dashboard-session]').forEach(b => b.onclick = () => { loadSession(b.dataset.dashboardSession || ''); renderChat(); renderHistory(); navigate('chat', true); });
  el.querySelectorAll<HTMLElement>('[data-dashboard-project]').forEach(b => b.onclick = () => { setActiveProject(b.dataset.dashboardProject || null); navigate('projects', true); });
  el.querySelectorAll<HTMLElement>('[data-dashboard-tool]').forEach(b => b.onclick = () => { const id=b.dataset.dashboardTool||'';if(id==='shorts'||id==='dubbing'){history.pushState({},'',`/video?mode=${id==='dubbing'?'dubbing':'shorts'}`);navigate('video',false);}else{history.pushState({}, '', `/tools?tool=${encodeURIComponent(id)}`); navigate('tools', false);} });
  const tasks=$<HTMLInputElement>('#calcTasks')!, complexity=$<HTMLSelectElement>('#calcComplexity')!, addon=$<HTMLSelectElement>('#calcAddon')!, out=$('#calcTasksOut')!, result=$('#estimateResult')!;
  complexity.value=portal.calc?.complexity||'standard'; addon.value=portal.calc?.addon||'none';
  const updateCalc=()=>{const n=Number(tasks.value)||1;const mult=complexity.value==='advanced'?1.8:complexity.value==='standard'?1.25:1;const addonCost=addon.value==='ops'?180:addon.value==='thumbs'?70:0;const low=Math.round(n*18*mult+addonCost), high=Math.round(n*32*mult+addonCost*1.5);out.textContent=String(n);result.innerHTML=`<b>$${low}–$${high}/mo estimate</b><small>Planning range only · confirm final scope manually</small>`;portal.calc={tasks:n,complexity:complexity.value,addon:addon.value};writePortalState(portal);};
  [tasks,complexity,addon].forEach(x=>x.addEventListener('input',updateCalc)); updateCalc();
  $('#auditRequestForm')!.addEventListener('submit',e=>{e.preventDefault();const url=$<HTMLInputElement>('#auditUrl')!.value.trim();const goal=$<HTMLInputElement>('#auditGoal')!.value.trim();const status=$('#auditFormStatus')!;if(!/^https?:\/\/[^\s]+\.[^\s]+/i.test(url)){status.textContent='Enter a valid public URL.';return;}const kind=/youtube\.com|youtu\.be/i.test(url)?'YouTube channel/video':'website';navigate('chat',true);const ta=$<HTMLTextAreaElement>('#prompt');if(ta){ta.value=`Run a ${kind} audit for this URL: ${url}\nGoal/niche: ${goal||'not specified'}\nReturn findings, risks, source limits, and next actions. Do not invent private analytics.`;ta.focus();}portal.tasks=[{id:uid(),title:`Audit request: ${url.slice(0,48)}`,stage:'Submitted',updatedAt:Date.now()},...(portal.tasks||[])].slice(0,50);pushDashboardNotice(portal,'Audit request staged. Submit in Chat to run it.');});
  const fileInput=$<HTMLInputElement>('#assetFiles')!, drop=$('#assetDrop')!, progress=$<HTMLProgressElement>('#assetProgress')!;
  const handleFiles=async(files:File[])=>{if(!files.length)return;progress.value=5;for(const [i,f] of files.entries()){const asset={id:uid(),name:f.name,type:f.type||'file',size:f.size,addedAt:Date.now()};portal.assets=[asset,...(portal.assets||[])].slice(0,40);try{if(/^text\//.test(f.type)||/\.(txt|md|csv|json)$/i.test(f.name)){const text=(await f.text()).slice(0,200000);await addLibraryItem({id:asset.id,name:f.name,type:f.type||'text/plain',size:f.size,text,addedAt:Date.now()});}}catch{}progress.value=Math.round(((i+1)/files.length)*100);}pushDashboardNotice(portal,`${files.length} asset${files.length===1?'':'s'} submitted locally.`);writePortalState(portal);renderDashboard();};
  drop.onclick=()=>fileInput.click();fileInput.onchange=()=>void handleFiles([...(fileInput.files||[])]);
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('dragging')});drop.addEventListener('dragleave',()=>drop.classList.remove('dragging'));drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('dragging');void handleFiles([...(e.dataTransfer?.files||[])])});
  $('#addWorkflowItem')!.onclick=()=>{portal.tasks=[{id:uid(),title:`New task ${new Date().toLocaleDateString()}`,stage:'Submitted',updatedAt:Date.now()},...(portal.tasks||[])].slice(0,50);pushDashboardNotice(portal,'New workflow task added.');renderDashboard();};
  el.querySelectorAll<HTMLElement>('[data-task-id]').forEach(btn=>btn.onclick=()=>{const task=(portal.tasks||[]).find((t:any)=>t.id===btn.dataset.taskId);if(!task)return;const stages=['Submitted','Scripting','Editing','Approval','Published'];task.stage=stages[(stages.indexOf(task.stage)+1)%stages.length];task.updatedAt=Date.now();pushDashboardNotice(portal,`${task.title} moved to ${task.stage}.`);renderDashboard();});
  $('#clearNotifications')!.onclick=()=>{portal.notifications=[];writePortalState(portal);renderDashboard();};
  $('#googleConnectBtn')!.onclick=()=>{location.href='/api/auth/google/start'};
  $('#youtubeConnectBtn')!.onclick=()=>toastRoute('YouTube OAuth UI placeholder ready. Add provider credentials and endpoint before enabling real channel connection.');
  $('#streamyardHelpBtn')!.onclick=()=>toastRoute('StreamYard has no direct public OAuth here. Store manual production checklist or webhook later.');
  void hydrateDashboardAuth();
}
async function hydrateDashboardAuth(){
  const stateEl=$('#dashboardAuthState'), hint=$('#dashboardAuthHint'), badge=$('#googleConnectBadge'); if(!stateEl)return;
  try{const d=await api.get('/api/account-auth');if(d?.authenticated){stateEl.textContent='Signed in'; if(hint)hint.textContent=d.account?.email||'Account session active.'; if(badge){badge.textContent='Connected';badge.className='badge ok';}}else{stateEl.textContent='Guest / local mode';if(hint)hint.textContent='Sign in to sync private account features.'; if(badge){badge.textContent='Disconnected';badge.className='badge muted';}}}catch{stateEl.textContent='Auth check unavailable';if(hint)hint.textContent='Local workspace remains available.'; if(badge){badge.textContent='Unknown';badge.className='badge pending';}}
}

function renderChat() {
  const box = $('#conversation')!;
  if (!state.messages.length) {
    box.innerHTML = emptyChat();
    const intro = box.querySelector<HTMLElement>('.empty p');
    if (intro && publicConfig.homeTagline) intro.textContent = publicConfig.homeTagline;
    const note = $('#routeNote');
    if (note) note.textContent = defaultRouteNote();
    renderWorkbench();
    renderProjectContextBar();
    syncLiveVoiceButton();
    return;
  }
  box.innerHTML = state.messages.map((m, i) => {
    const isStreaming = m.role === 'assistant' && m.id === activeReplyId;
    const isThinking = m.role === 'assistant' && m.content === 'Thinking…';
    const label = m.role === 'user' ? 'You' : 'AethexFlow AI';
    const userEdit = m.role === 'user' ? `<button class="message-action" data-edit-message="${esc(m.id)}" title="Edit and resend">Edit</button>` : '';
    const retry = m.role === 'assistant' && !isThinking && !isStreaming ? `<button class="message-action" data-retry-message="${esc(m.id)}" title="Regenerate from previous prompt">Retry</button><button class="message-action" data-continue-message="${esc(m.id)}" title="Continue this response">Continue</button>` : '';
    const stop = isStreaming ? `<button class="message-action danger" data-stop-generation="${esc(m.id)}" title="Stop response">Stop</button>` : '';
    const body = m.role === 'assistant' && !isThinking ? renderMarkdown(m.content) : `<div class="plain-message">${esc(m.content)}</div>`;
    return `<div class="message ${m.role}" data-message-index="${i}"><div class="bubble"><div class="message-body">${body}</div><div class="message-footer"><span class="message-meta">${label}${isStreaming?' · responding':''}</span><span class="message-actions"><button class="message-action" data-copy-message="${esc(m.id)}" title="Copy message">Copy</button>${userEdit}${retry}${stop}${m.role === 'assistant' && !isThinking && !isStreaming ? `<button class="message-action" data-speak-message="${esc(m.id)}" title="Read this reply aloud">🔊 Read aloud</button>` : ''}<button class="message-action danger" data-delete-message="${esc(m.id)}" title="Delete message">Delete</button></span></div></div></div>`;
  }).join('');
  bindMessageActions(box);
  renderWorkbench();
  renderProjectContextBar();
  syncLiveVoiceButton();
  box.scrollTop = box.scrollHeight;
}

function renderWorkbench() {
  const pane = $('#chatWorkbench'); if (!pane) return;
  const open = state.settings.showWorkbench;
  pane.closest('.chat-main')?.classList.toggle('workbench-hidden', !open);
  const toggle = $('#workbenchToggle'); if (toggle) { toggle.textContent = open ? 'Hide workbench' : 'Show workbench'; toggle.setAttribute('aria-expanded',String(open)); }
  if (!open) return;
  const latest = [...state.messages].reverse().find(m => m.role === 'assistant' && m.content && m.content !== 'Thinking…');
  const firstUser = state.messages.find(m => m.role === 'user');
  const projectCount = state.projects.length, libraryCount = state.library.length;
  if (!state.messages.length) {
    pane.innerHTML = `<div class="workbench-empty"><div class="row between"><span class="eyebrow">WORKBENCH</span><button class="tiny" type="button" data-workbench-close>Hide</button></div><h2>Drafts, sources and next actions</h2><p class="status">Chat here; save useful output to Library or Projects without leaving the conversation.</p><div class="workbench-stats"><span>${projectCount} projects</span><span>${libraryCount} library files</span></div></div>`;
    $('[data-workbench-close]', pane)?.addEventListener('click', closeWorkbench);
    return;
  }
  const preview = latest?.content ? latest.content.slice(0, 900) : 'Waiting for AethexFlow response…';
  const title = (firstUser?.content || 'Conversation draft').slice(0, 72);
  pane.innerHTML = `<div class="workbench-head"><div class="row between"><span class="eyebrow">LIVE WORKBENCH</span><button class="tiny" type="button" data-workbench-close>Hide</button></div><h2>Conversation output</h2><p class="status">Side panel for artifact-style saving, project follow-up and source flow.</p></div><div class="workbench-card"><b>Latest draft</b><pre>${esc(preview)}</pre></div><div class="workbench-actions"><button class="ghost" data-workbench-copy>Copy latest</button><button class="ghost" data-workbench-library>Save to Library</button><button class="ghost" data-workbench-project>Create project</button><button class="primary" data-workbench-next>Ask next step</button></div><div class="workbench-stats"><span>${projectCount} projects</span><span>${libraryCount} library files</span><span>${state.messages.length} messages</span></div>`;
  $('[data-workbench-close]', pane)?.addEventListener('click', closeWorkbench);
  $('[data-workbench-copy]', pane)?.addEventListener('click', () => latest ? void copyText(latest.content) : toastRoute('No assistant output to copy yet.'));
  $('[data-workbench-library]', pane)?.addEventListener('click', async () => {
    if (!latest?.content) return toastRoute('No assistant output to save yet.');
    const text = latest.content.slice(0, 120000);
    try{
      await addLibraryItem({ id: uid(), name: `${title || 'AethexFlow output'}.md`, type: 'text/markdown', size: text.length, text, addedAt: Date.now() });
      renderWorkbench(); toastRoute(cloudLibraryActive()?'Saved and synced to Library.':'Saved latest output to Library.');
    }catch(error){toastRoute(error instanceof Error?error.message:String(error))}
  });
  $('[data-workbench-project]', pane)?.addEventListener('click', () => {
    const notes = state.messages.slice(-10).map(m => `${m.role === 'user' ? 'User' : 'AethexFlow'}: ${m.content}`).join('\n\n').slice(0, 5000);
    const name = title || 'AethexFlow project';
    state.projects.unshift({ id: uid(), name, notes, updatedAt: Date.now() });
    if (!saveProjects()) return toastRoute('Could not create local project.');
    renderWorkbench(); toastRoute('Created project from this chat.');
  });
  $('[data-workbench-next]', pane)?.addEventListener('click', () => setComposer('Based on this conversation, give me the next concrete step, risks, and what to verify first.'));
}

function closeWorkbench(){state.settings.showWorkbench=false;saveSettings();renderWorkbench();}
function messageById(id: string) { return state.messages.findIndex(m => m.id === id); }
function setComposer(text: string) { const ta = $<HTMLTextAreaElement>('#prompt'); if (!ta) return; ta.value = text; ta.focus(); ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }
async function copyText(text: string) { try { await navigator.clipboard.writeText(text); toastRoute('Copied.'); } catch { setComposer(text); toastRoute('Clipboard blocked — copied text has been placed in the composer.'); } }
function defaultRouteNote() { const p=activeProject(); return liveVoice ? `Live voice · ${liveVoice.started?'connected':'connecting'}` : state.temporary ? 'Temporary chat · not saved' : p ? `Project · ${p.name}` : 'AethexFlow AI · ready'; }
function toastRoute(text: string) { const note = $('#routeNote'); if (!note) return; note.textContent = text; setTimeout(() => { if (note.textContent === text) note.textContent = defaultRouteNote(); }, 2600); }

function buildActiveProjectContext() {
  const project = activeProject(); if (!project) return '';
  const linked = (project.libraryItemIds || []).map(id => state.library.find(x => x.id === id)).filter(Boolean);
  const chunks: string[] = []; let used = 0;
  for (const item of linked) {
    const text = String(item?.text || '').trim(); if (!text) continue;
    const take = text.slice(0, Math.max(0, 14000 - used)); if (!take) break;
    chunks.push(`PROJECT SOURCE: ${item!.name}\n${take}`); used += take.length;
  }
  return [
    `ACTIVE AETHEXFLOW PROJECT: ${project.name}`,
    project.notes?.trim() ? `PROJECT BRIEF / CURRENT STATE:\n${project.notes.trim().slice(0, 6000)}` : '',
    project.instructions?.trim() ? `PROJECT-SPECIFIC INSTRUCTIONS:\n${project.instructions.trim().slice(0, 4000)}` : '',
    chunks.length ? `LINKED LOCAL PROJECT SOURCES (explicitly attached to this project; use only when relevant):\n\n${chunks.join('\n\n---\n\n')}` : ''
  ].filter(Boolean).join('\n\n');
}

function renderProjectContextBar() {
  const bar = $('#projectContextBar'); if (!bar) return;
  const project = activeProject();
  if (!project) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
  const sourceCount = (project.libraryItemIds || []).filter(id => state.library.some(x => x.id === id)).length;
  bar.classList.remove('hidden');
  bar.innerHTML = `<span><b>Project:</b> ${esc(project.name)} <small>${sourceCount ? `· ${sourceCount} linked source${sourceCount === 1 ? '' : 's'}` : '· project context active'}</small></span><span class="row"><button class="tiny" type="button" data-project-settings>Project</button><button class="tiny" type="button" data-leave-project>Leave</button></span>`;
  $('[data-leave-project]', bar)?.addEventListener('click', () => { setActiveProject(null); renderProjectContextBar(); toastRoute('Project context removed from this chat.'); });
  $('[data-project-settings]', bar)?.addEventListener('click', () => navigate('projects', true));
}

function bindMessageActions(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-copy-code]').forEach(b => b.onclick = () => {
    const code=b.closest('.code-block')?.querySelector('code')?.textContent||'';
    if(code) void copyText(code);
  });
  root.querySelectorAll<HTMLElement>('[data-speak-message]').forEach(b => b.onclick = () => {
    const i = messageById(b.dataset.speakMessage || ''); if (i < 0) return;
    void speak(state.messages[i].content);
  });
  root.querySelectorAll<HTMLElement>('[data-copy-message]').forEach(b => b.onclick = () => { const i = messageById(b.dataset.copyMessage || ''); if (i >= 0) void copyText(state.messages[i].content); });
  root.querySelectorAll<HTMLElement>('[data-delete-message]').forEach(b => b.onclick = () => { const i = messageById(b.dataset.deleteMessage || ''); if (i < 0) return; state.messages.splice(i, 1); saveMessages(); renderChat(); renderHistory(); });
  root.querySelectorAll<HTMLElement>('[data-edit-message]').forEach(b => b.onclick = () => {
    const i = messageById(b.dataset.editMessage || ''); if (i < 0) return;
    const next = prompt('Edit your message and resend:', state.messages[i].content);
    if (!next?.trim()) return;
    state.messages.splice(i);
    saveMessages(); renderChat(); renderHistory();
    void sendChatPrompt(next.trim(), [], { fromEdit: true });
  });
  root.querySelectorAll<HTMLElement>('[data-retry-message]').forEach(b => b.onclick = () => {
    const i = messageById(b.dataset.retryMessage || ''); if (i < 0) return;
    let userIndex = -1; for (let x = i - 1; x >= 0; x--) if (state.messages[x].role === 'user') { userIndex = x; break; }
    if (userIndex < 0) return toastRoute('No previous user prompt found.');
    const promptText = state.messages[userIndex].content;
    state.messages.splice(i);
    saveMessages(); renderChat(); renderHistory();
    void sendChatPrompt(promptText, [], { retry: true });
  });
  root.querySelectorAll<HTMLElement>('[data-continue-message]').forEach(b => b.onclick = () => {
    const i = messageById(b.dataset.continueMessage || ''); if (i < 0) return;
    const content = state.messages[i].content.slice(-4000);
    void sendChatPrompt(`Continue the previous AethexFlow answer without repeating it. Previous answer tail:\n\n${content}`, [], { continueReply: true });
  });
  root.querySelectorAll<HTMLElement>('[data-stop-generation]').forEach(b => b.onclick = () => {
    activeReplyController?.abort(); activeReplyController = null;
    const id = b.dataset.stopGeneration || '';
    if (activeReplyId === id) activeReplyId = '';
    const i = messageById(id); if (i >= 0 && (!state.messages[i].content || state.messages[i].content === 'Thinking…')) state.messages[i].content = 'Stopped.';
    saveMessages(); renderChat(); renderHistory();
  });
}

function videoEditTimestampPayload(promptText:string){
  const lines=String(promptText||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const range=/\b(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?\s*(?:-|–|—|to)\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?\b/i;
  const ranges=lines.filter(x=>range.test(x));
  const global=lines.filter(x=>/^global\s*:/i.test(x)).map(x=>x.replace(/^global\s*:/i,'').trim()).filter(Boolean).join(' ');
  return ranges.map(x=>global?(x.includes('|')?x+' '+global:x+' | '+global):x).join('\n');
}
function videoEditField(promptText:string,name:string){
  const re=new RegExp('^\\s*'+name+'\\s*:\\s*(.+)
  if (!promptText && !atts.length) return;
  ensureSession();
  const history = state.messages.slice(-40).map(x => ({ role: x.role, content: x.content }));
  const outgoing = [...atts];
  if (state.settings.useLibraryContext) await syncLibraryFromServer();
  const localContext = relevantLibraryAttachment(promptText);
  if (localContext && outgoing.length < 5) outgoing.push(localContext);
  const projectContext = buildActiveProjectContext();

  if (!opts.retry && !opts.continueReply) state.messages.push({ id: uid(), role: 'user', content: promptText || `Attached ${atts.map(x => x.name).join(', ')}`, createdAt: Date.now() });
  const requestMessages = state.messages;
  const requestSessionId = state.activeSessionId;
  const requestTemporary = state.temporary;
  const requestAccountScope = currentAccountScope();
  const reply: ChatMessage = { id: uid(), role: 'assistant', content: 'Thinking…', createdAt: Date.now() };
  requestMessages.push(reply);
  activeReplyId = reply.id;
  if (!saveMessages()) showStorageWarning();
  renderAttachments(); renderChat(); renderHistory();
  const ctl = new AbortController(); activeReplyController = ctl;
  let streamed = false, renderQueued = false;
  const flushStream = () => {
    renderQueued = false;
    const stillActive = currentAccountScope() === requestAccountScope && state.messages === requestMessages && state.activeSessionId === requestSessionId && state.temporary === requestTemporary;
    if (stillActive) renderChat();
  };
  const workflow=activeChatWorkflow();
  try {
    if(workflow===VIDEO_EDIT_WORKFLOW){
      reply.content=await executeProfessionalVideoChat(promptText,text=>{reply.content=text;if(!renderQueued){renderQueued=true;requestAnimationFrame(flushStream);}},ctl.signal);
    }else{
      const finalText = await aethexAskStream(promptText, history, outgoing, ctl.signal, delta => {
        if (!streamed) { streamed = true; reply.content = ''; }
        reply.content += delta;
        if (!renderQueued) { renderQueued = true; requestAnimationFrame(flushStream); }
      }, projectContext);
      if (!streamed) reply.content = finalText;
      else if (!reply.content.trim()) reply.content = finalText;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      if (!reply.content || reply.content === 'Thinking…') reply.content = 'Stopped.';
    } else if(workflow===VIDEO_EDIT_WORKFLOW) reply.content = `### Video workflow stopped\n\n${err instanceof Error ? err.message : String(err)}\n\nNo Drive success links are shown unless upload completion is confirmed.`;
    else reply.content = `AI unavailable: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    if (activeReplyController === ctl) activeReplyController = null;
    if (activeReplyId === reply.id) activeReplyId = '';
  }
  const stillActive = currentAccountScope() === requestAccountScope && state.messages === requestMessages &&
    state.activeSessionId === requestSessionId && state.temporary === requestTemporary;
  if (stillActive) {
    if (!saveMessages()) showStorageWarning();
    renderChat();
    if (state.settings.tts && reply.content && !reply.content.startsWith('AI unavailable')) void speak(reply.content);
  } else if (currentAccountScope() === requestAccountScope && !requestTemporary && requestSessionId) {
    completeReplyForSession(requestSessionId, reply.id, reply.content);
  }
  renderHistory();
}

function bindChat() {
  renderChat(); renderAttachments();
  const form = $<HTMLFormElement>('#composer')!, ta = $<HTMLTextAreaElement>('#prompt')!, input = $<HTMLInputElement>('#attachInput')!;
  const attachButton=$<HTMLButtonElement>('#attach')!;
  const ttsButton=$<HTMLButtonElement>('#ttsToggle');
  const syncTtsButton=()=>{if(ttsButton){ttsButton.textContent=state.settings.tts?'🔊 Auto-read on':'🔊 Auto-read off';ttsButton.setAttribute('aria-pressed',String(state.settings.tts));}};
  syncTtsButton();
  if(ttsButton)ttsButton.onclick=()=>{state.settings.tts=!state.settings.tts;saveSettings();syncTtsButton();toastRoute(state.settings.tts?'Automatic read-aloud enabled.':'Automatic read-aloud disabled.');};
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });
  // Enter sends; Shift+Enter inserts a newline. Do not submit unfinished IME text.
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing) {
      e.preventDefault(); form.requestSubmit();
    }
  });
  $('#workbenchToggle')!.onclick = () => { state.settings.showWorkbench = !state.settings.showWorkbench; saveSettings(); renderWorkbench(); };
  attachButton.onclick = () => input.click();

  const addFiles=async(files:File[])=>{
    if(!files.length)return;
    attachButton.disabled=true;toastRoute('Preparing attachment…');
    let images=state.attachments.filter(a=>/^image\//.test(a.type)).length;
    try{
      for (const f of files.slice(0, 5)) {
        const a:Attachment={name:f.name||'attachment',type:f.type||'application/octet-stream',size:f.size};
        try {
          if (looksLikeImageFile(f)) {
            if(images>=3)throw new Error('Up to 3 images per message are supported.');
            a.data=await prepareImageData(f);a.type=a.data.slice(5,a.data.indexOf(';'));a.size=Math.ceil(a.data.length*0.75);images++;
          } else if (/^(text\/|application\/(json|csv))/.test(f.type) || /\.(txt|md|csv|tsv|json|html|xml)$/i.test(f.name)) {
            if(f.size>2_000_000)throw new Error('Text/data files must be under 2 MB in this web build.');
            a.text=(await f.text()).slice(0,240000);
          } else if (/\.(pdf|doc|docx|rtf|odt|ppt|pptx|xls|xlsx)$/i.test(f.name)) {
            if(f.size>2_500_000)throw new Error('Documents must be under 2.5 MB in this Netlify build.');
            a.data=await readData(f);
          } else throw new Error('Supported: images, PDF, DOC/DOCX, PPT/PPTX, XLS/XLSX, TXT, MD, CSV/TSV, JSON, HTML and XML.');
          state.attachments.push(a);renderAttachments();toastRoute(`${a.name} attached.`);
        } catch(error){toastRoute(`${f.name||'File'}: ${(error as Error).message}`);}
      }
    }finally{attachButton.disabled=false;input.value='';}
  };
  input.onchange=()=>void addFiles([...(input.files||[])]);
  form.addEventListener('dragover',e=>{e.preventDefault();form.classList.add('dragging');});
  form.addEventListener('dragleave',()=>form.classList.remove('dragging'));
  form.addEventListener('drop',e=>{e.preventDefault();form.classList.remove('dragging');void addFiles([...(e.dataTransfer?.files||[])]);});
  ta.addEventListener('paste',e=>{
    const files=[...(e.clipboardData?.files||[])].filter(looksLikeImageFile);
    if(files.length){e.preventDefault();void addFiles(files);}
  });
  $('#mic')!.onclick = voiceInput;
  $('#liveVoice')!.onclick = toggleLiveVoice;
  syncLiveVoiceButton();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const promptText = ta.value.trim();
    if (!promptText && !state.attachments.length) return;
    const atts = [...state.attachments];
    ta.value = ''; state.attachments = []; renderAttachments();
    await sendChatPrompt(promptText || (atts.some(a => /^image\//.test(a.type)) ? 'Describe the attached image.' : 'Read the attached files.'), atts);
  });
}
function showStorageWarning() {
  const note = $('#routeNote');
  if (note) note.textContent = 'Browser storage is full — this chat may not persist. Export/delete old local data.';
}

function relevantLibraryAttachment(promptText: string): Attachment | null {
  if (!state.settings.useLibraryContext || !promptText.trim() || !state.library.length) return null;
  const tokens = [...new Set(promptText.toLowerCase().match(/[a-z0-9\u0600-\u06ff]{3,}/g) || [])].slice(0, 30);
  if (!tokens.length) return null;
  const ranked = state.library.map(item => {
    const body = `${item.name}\n${item.text || ''}`.toLowerCase();
    const score = tokens.reduce((n, t) => n + (body.includes(t) ? 1 : 0), 0);
    return { item, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  if (!ranked.length) return null;
  let used = 0; const chunks: string[] = [];
  for (const { item } of ranked) {
    const text = String(item.text || '').trim(); if (!text) continue;
    const take = text.slice(0, Math.max(0, 12000 - used)); if (!take) break;
    chunks.push(`LOCAL LIBRARY SOURCE: ${item.name}\n${take}`); used += take.length;
  }
  if (!chunks.length) return null;
  const text = `Relevant excerpts from the user's local AethexFlow library. Use only for this request; preserve source names and do not invent missing details.\n\n${chunks.join('\n\n---\n\n')}`;
  return { name: 'Aethex local library context.txt', type: 'text/plain', size: text.length, text };
}

function renderAttachments() {
  const box = $('#attachmentStrip'); if (!box) return;
  box.innerHTML = state.attachments.map((a, i) => {
    const thumb=a.data&&/^data:image\//.test(a.data)?`<img src="${esc(a.data)}" alt="" aria-hidden="true">`:'';
    return `<span class="attachment-chip">${thumb}<span>${esc(a.name)}</span><button data-remove-attachment="${i}" aria-label="Remove ${esc(a.name)}">×</button></span>`;
  }).join('');
  box.querySelectorAll<HTMLElement>('[data-remove-attachment]').forEach(b => b.onclick = () => { state.attachments.splice(Number(b.dataset.removeAttachment), 1); renderAttachments(); });
}
const readData = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

function voiceInput() {
  // Web Speech may send microphone audio off-device: require consent per activation.
  if(!confirm('Browser voice recognition may send your speech to the browser vendor. Continue? For fully local voice, install an offline speech model.'))return;
  const W: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!W) return alert('Speech recognition is not available in this browser.');
  const r = new W(); r.lang = state.settings.language === 'ur' ? 'ur-PK' : 'en-US'; r.interimResults = false;
  r.onresult = (e: any) => { const ta = $<HTMLTextAreaElement>('#prompt')!; ta.value = (ta.value + ' ' + e.results[0][0].transcript).trim(); ta.focus(); };
  r.onerror = (e: any) => alert(`Voice input: ${e.error || 'failed'}`); r.start();
}

function stopSpeechPlayback() {
  let stopped = false;
  if (activeSpeechController) { activeSpeechController.abort(); activeSpeechController = null; stopped = true; }
  if (activeSpeechAudio) {
    try { activeSpeechAudio.pause(); if (activeSpeechAudio.src.startsWith('blob:')) URL.revokeObjectURL(activeSpeechAudio.src); activeSpeechAudio.src = ''; } catch {}
    activeSpeechAudio = null; stopped = true;
  }
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) { window.speechSynthesis.cancel(); stopped = true; }
  return stopped;
}

// Backward-compatible accessible fallback: Read AI replies aloud (browser voice)
function browserSpeak(text: string) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) { toastRoute('Text-to-speech is not available in this browser.'); return; }
  window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text.slice(0, 5000));
  const targetLang = state.settings.language === 'ur' || (state.settings.language === 'auto' && /[\u0600-\u06ff]/.test(text)) ? 'ur-PK' : 'en-US';
  u.lang = targetLang; u.rate = Math.min(1.5,Math.max(.7,state.settings.ttsSpeed||1));
  const voices=window.speechSynthesis.getVoices();
  const langRoot=targetLang.toLowerCase().split('-')[0];
  const ranked=voices.filter(v=>v.lang.toLowerCase().startsWith(langRoot)).sort((a,b)=>{
    const score=(v:SpeechSynthesisVoice)=>/natural|neural/i.test(v.name)?4:/microsoft|google/i.test(v.name)?2:v.localService?1:0;
    return score(b)-score(a);
  });
  if(ranked[0])u.voice=ranked[0];
  u.onerror = () => toastRoute('Device voice failed. Try Natural AI voice in Settings.');
  window.speechSynthesis.speak(u);
}

function splitSpeechText(text: string, max = 3600) {
  const source = String(text || '').trim().slice(0, 14000); if (!source) return [];
  const out: string[] = []; let rest = source;
  while (rest.length > max) {
    const head = rest.slice(0, max); const candidates = [head.lastIndexOf('\n\n'), head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '), head.lastIndexOf('; '), head.lastIndexOf(', ')];
    let cut = Math.max(...candidates); if (cut < Math.floor(max * .55)) cut = head.lastIndexOf(' '); if (cut < Math.floor(max * .4)) cut = max;
    const part = rest.slice(0, cut + (cut < max && /[.!?;,]/.test(rest[cut] || '') ? 1 : 0)).trim(); if (part) out.push(part);
    rest = rest.slice(Math.max(1, cut + (part.length && rest[cut] && /[.!?;,]/.test(rest[cut]) ? 1 : 0))).trim();
  }
  if (rest) out.push(rest); return out;
}

async function playAudioBlob(blob: Blob, ctl: AbortController) {
  if (ctl.signal.aborted) throw new DOMException('Aborted','AbortError');
  const url = URL.createObjectURL(blob), audio = new Audio(url); activeSpeechAudio = audio;
  try {
    await new Promise<void>((resolve, reject) => {
      const abort = () => { try { audio.pause(); } catch {} reject(new DOMException('Aborted','AbortError')); };
      ctl.signal.addEventListener('abort', abort, { once:true });
      audio.onended = () => { ctl.signal.removeEventListener('abort', abort); resolve(); };
      audio.onerror = () => { ctl.signal.removeEventListener('abort', abort); reject(new Error('Audio playback failed.')); };
      void audio.play().catch(reject);
    });
  } finally {
    if (activeSpeechAudio === audio) activeSpeechAudio = null;
    try { audio.pause(); audio.src = ''; URL.revokeObjectURL(url); } catch {}
  }
}

async function speak(text: string) {
  if (stopSpeechPlayback()) { toastRoute('Speech stopped.'); return; }
  if (state.settings.ttsEngine === 'browser') { browserSpeak(text); return; }
  const chunks = splitSpeechText(text); if (!chunks.length) return;
  const ctl = new AbortController(); activeSpeechController = ctl;
  toastRoute('Preparing natural AI voice…');
  try {
    for (let i=0;i<chunks.length;i++) {
      const blob = await naturalSpeech(chunks[i], state.settings.ttsVoice, state.settings.language, state.settings.ttsSpeed, state.settings.ttsStyle, ctl.signal);
      if (ctl.signal.aborted) return;
      if (i === 0) toastRoute(`AI-generated voice · ${state.settings.ttsVoice[0].toUpperCase()+state.settings.ttsVoice.slice(1)} · ${state.settings.ttsSpeed.toFixed(2)}×`);
      await playAudioBlob(blob, ctl);
    }
    if (activeSpeechController === ctl) activeSpeechController = null;
  } catch (err) {
    if (ctl.signal.aborted || (err as Error).name === 'AbortError') return;
    if (activeSpeechController === ctl) activeSpeechController = null;
    toastRoute('Natural AI voice unavailable; using device voice.');
    browserSpeak(text);
  }
}

function liveVoiceClientId() {
  const key = scopedSessionKey('aethex.voice.client');
  let id = sessionStorage.getItem(key) || '';
  if (!id) { id = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; sessionStorage.setItem(key, id); }
  return id;
}

function liveVoiceContext() { return buildActiveProjectContext().slice(0, 14000); }
function liveVoiceHistory() { return state.messages.slice(-12).map(m => ({ role:m.role, content:m.content.slice(0,1600) })); }

function syncLiveVoiceButton() {
  const b = $<HTMLButtonElement>('#liveVoice'); if (!b) return;
  const active = Boolean(liveVoice);
  b.textContent = active ? '■' : '◉';
  b.classList.toggle('active', active);
  b.setAttribute('aria-pressed', String(active));
  b.setAttribute('aria-label', active ? 'End natural live voice' : 'Start natural live voice');
  b.title = active ? `End live voice${liveVoice?.usageSeconds ? ` · ${liveVoice.usageSeconds}s used` : ''}` : 'Start natural live voice';
}

async function waitForIceComplete(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>(resolve => {
    const done = () => { pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    pc.addEventListener('icegatheringstatechange', check);
    setTimeout(done, 3500);
  });
}

function commitLiveTranscript(session: NonNullable<typeof liveVoice>) {
  const parts = [...session.events].filter(e => e.delta).sort((a, b) => a.start - b.start || a.end - b.end);
  if (!parts.length) return;
  const grouped: Array<{ role:'user'|'assistant'; text:string; start:number; end:number }> = [];
  for (const e of parts) {
    const last = grouped.at(-1);
    if (last && last.role === e.role && e.start <= last.end + 900) { last.text += e.delta; last.end = Math.max(last.end, e.end); }
    else grouped.push({ role:e.role, text:e.delta, start:e.start, end:e.end });
  }
  const cleaned = grouped.map(x => ({ ...x, text:x.text.replace(/\s+/g,' ').trim() })).filter(x => x.text);
  if (!cleaned.length) return;
  ensureSession();
  const base = Date.now() - Math.max(0, ...cleaned.map(x => x.end));
  for (const x of cleaned) state.messages.push({ id:uid(), role:x.role, content:x.text, createdAt:base+x.start });
  if (!saveMessages()) showStorageWarning();
  renderChat(); renderHistory();
}

function cleanupLiveVoice(session: NonNullable<typeof liveVoice>, persistTranscript = true, note = '') {
  if (liveVoice !== session) return;
  if (session.timer !== null) clearTimeout(session.timer);
  try { session.dc.close(); } catch {}
  try { session.pc.close(); } catch {}
  try { session.media.getTracks().forEach(t => t.stop()); } catch {}
  try { session.audio.pause(); session.audio.srcObject = null; } catch {}
  liveVoice = null;
  if (persistTranscript) commitLiveTranscript(session);
  syncLiveVoiceButton();
  if (note) toastRoute(note);
  else if (session.usageSeconds) toastRoute(`Live voice ended · ${session.usageSeconds}s AI voice usage.`);
  else toastRoute('Live voice ended.');
}

function handleLiveEvent(session: NonNullable<typeof liveVoice>, evt: any) {
  if (liveVoice !== session || !evt?.type) return;
  if (evt.type === 'session.started') { session.started = true; toastRoute('Natural live voice connected · AI-generated voice.'); syncLiveVoiceButton(); return; }
  if (evt.type === 'session.input_transcript.delta' || evt.type === 'session.output_transcript.delta') {
    session.events.push({ role:evt.type.includes('input_')?'user':'assistant', delta:String(evt.delta||''), start:Number(evt.start_ms||0), end:Number(evt.end_ms||evt.start_ms||0) });
    const who = evt.type.includes('input_') ? 'Listening' : 'Speaking';
    const note = $('#routeNote'); if (note) note.textContent = `${who} · Live voice${session.usageSeconds ? ` · ${session.usageSeconds}s` : ''}`;
    return;
  }
  if (evt.type === 'session.usage.updated') { session.usageSeconds = Number(evt.usage?.seconds || session.usageSeconds || 0); syncLiveVoiceButton(); return; }
  if (evt.type === 'session.closed') { session.usageSeconds = Number(evt.usage?.seconds || session.usageSeconds || 0); cleanupLiveVoice(session, true); return; }
  if (evt.type === 'error') toastRoute(`Live voice: ${String(evt.error?.message || 'session error').slice(0,160)}`);
}

async function startLiveVoice() {
  if (liveVoice) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') return toastRoute('Live voice needs a modern HTTPS browser with microphone/WebRTC support.');
  const disclosureKey = scopedSessionKey('aethex.voice.disclosed');
  if (!sessionStorage.getItem(disclosureKey)) {
    const ok = confirm('Natural Live Voice uses an AI-generated voice. While active, microphone audio is sent to OpenAI through WebRTC; AethexFlow keeps a local text transcript in this chat unless Temporary Chat is on. Voice usage has API cost. Start live voice?');
    if (!ok) return;
    sessionStorage.setItem(disclosureKey, '1');
  }
  ensureSession();
  let media: MediaStream | null = null, pc: RTCPeerConnection | null = null;
  try {
    toastRoute('Connecting natural live voice…');
    media = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true } });
    pc = new RTCPeerConnection();
    const audio = document.createElement('audio'); audio.autoplay = true;
    const dc = pc.createDataChannel('oai-events');
    const session = { pc, dc, media, audio, started:false, closing:false, events:[] as Array<{role:'user'|'assistant';delta:string;start:number;end:number}>, usageSeconds:0, timer:null as number|null };
    liveVoice = session; syncLiveVoiceButton();
    pc.ontrack = e => { audio.srcObject = e.streams[0] || new MediaStream([e.track]); void audio.play().catch(() => toastRoute('Tap Live Voice again if browser blocked audio playback.')); };
    pc.onconnectionstatechange = () => { if (liveVoice === session && ['failed','closed'].includes(pc!.connectionState)) cleanupLiveVoice(session, true, pc!.connectionState === 'failed' ? 'Live voice connection failed.' : 'Live voice ended.'); };
    dc.onmessage = e => { try { handleLiveEvent(session, JSON.parse(String(e.data||'{}'))); } catch {} };
    dc.onerror = () => toastRoute('Live voice data channel error.');
    for (const track of media.getTracks()) pc.addTrack(track, media);
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer); await waitForIceComplete(pc);
    const sdp = pc.localDescription?.sdp || offer.sdp || ''; if (!sdp) throw new Error('Browser did not create a WebRTC offer.');
    const result = await createLiveVoiceSession(sdp, liveVoiceClientId(), state.settings.language, 'marin', liveVoiceContext(), liveVoiceHistory());
    if (!result?.transport?.sdp) throw new Error('Voice server did not return a WebRTC answer.');
    await pc.setRemoteDescription({ type:'answer', sdp:String(result.transport.sdp) });
    session.timer = window.setTimeout(() => { if (liveVoice === session) void stopLiveVoice('10-minute live voice safety limit reached.'); }, 10 * 60 * 1000);
  } catch (err) {
    if (liveVoice) cleanupLiveVoice(liveVoice, false);
    else { try { media?.getTracks().forEach(t => t.stop()); pc?.close(); } catch {} }
    toastRoute(`Live voice unavailable: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function stopLiveVoice(note = 'Ending live voice…') {
  const session = liveVoice; if (!session || session.closing) return;
  session.closing = true; syncLiveVoiceButton(); toastRoute(note);
  if (session.timer !== null) { clearTimeout(session.timer); session.timer = null; }
  if (session.dc.readyState === 'open') {
    try { session.dc.send(JSON.stringify({type:'session.close'})); } catch {}
    window.setTimeout(() => { if (liveVoice === session) cleanupLiveVoice(session, true, 'Live voice closed; final usage was not confirmed.'); }, 6000);
  } else cleanupLiveVoice(session, true, 'Live voice ended.');
}

function toggleLiveVoice() { if (liveVoice) void stopLiveVoice(); else void startLiveVoice(); }

function bindBrowser() {
  const address = $<HTMLInputElement>('#bAddress')!, tab = $('#browserTab')!;
  const status = $('#browserStatus')!, empty = $('#browserEmpty')!, viewport = $<HTMLImageElement>('#browserViewport')!, panel = $('#browserViewportPanel')!, note = $('#bViewportNote')!;
  const drawer=$('#browserDrawer')!;
  let inFlight=false;
  const showStatus = (message:string) => { status.textContent=message; note.textContent=message; };
  const post = (path:string, data:Record<string,unknown>) => bridgeReq(path,{method:'POST',body:JSON.stringify(data)});
  const requirePair = () => { if (!sessionStorage.getItem('aethex.bridge.session')) throw Error('Internal browser is not paired. Run the desktop bridge and enter its token under Browser controls. Mobile needs an independent remote Chromium server.'); };
  const refresh = async () => {
    if(inFlight)return;
    inFlight=true;
    try {
      requirePair();await checkAccount();
      const [image,tabs]=await Promise.all([bridgeReq('/browser/screenshot'),bridgeReq('/browser/tabs')]);
      if(!image.base64||image.mime!=='image/png')throw Error('Chromium did not return a valid viewport screenshot.');
      viewport.src=`data:image/png;base64,${image.base64}`;
      empty.classList.add('hidden');panel.classList.remove('hidden');
      const list=$('#bTabList')!;list.replaceChildren();
      for(const page of (tabs.tabs||[])){
        const b=document.createElement('button');b.type='button';b.className='browser-tab';b.title=String(page.title||page.url||'New tab');
        b.textContent=String(page.title||page.url||'New tab').slice(0,38);if(page.active){b.setAttribute('aria-current','page');tab.textContent=b.textContent;if(page.url&&page.url!=='about:blank')address.value=page.url;}
        b.onclick=async()=>{try{await checkAccount();await post('/browser/tab/switch',{id:page.id});await refresh();}catch(e){showStatus((e as Error).message)}};
        list.append(b);
      }
      showStatus('Internal Chromium connected (headless). View, click, scroll and type here. No external browser tab is opened; the viewport uses refreshed screenshots.');
    }catch(e){showStatus((e as Error).message)}finally{inFlight=false;}
  };
  const run = async (path:string,data:Record<string,unknown>) => {
    try{requirePair();await checkAccount();showStatus('Processing internal Chromium action…');await post(path,data);await new Promise(r=>setTimeout(r,250));await refresh();}
    catch(e){showStatus((e as Error).message)}
  };
  $('#bGo')!.onclick=()=>{try{void run('/browser/launch',{url:normalizeUrl(address.value)})}catch(e){showStatus((e as Error).message)}};
  address.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#bGo')!.click()}};
  $('#bBack')!.onclick=()=>void run('/browser/action',{type:'back'});
  $('#bForward')!.onclick=()=>void run('/browser/action',{type:'forward'});
  $('#bReload')!.onclick=()=>void run('/browser/action',{type:'reload'});
  $('#bNewTab')!.onclick=()=>void run('/browser/tab/new',{url:'about:blank'});
  $('#bMore')!.onclick=()=>drawer.classList.toggle('hidden');
  $('#bSetup')!.onclick=()=>{drawer.classList.remove('hidden');const details=$<HTMLDetailsElement>('#bridgeBox');if(details)details.open=true;$<HTMLInputElement>('#bridgeToken')?.focus()};
  $('#bRefreshView')!.onclick=()=>void refresh();
  $('#bScrollUp')!.onclick=()=>void run('/browser/action',{type:'scroll',value:-600});
  $('#bScrollDown')!.onclick=()=>void run('/browser/action',{type:'scroll',value:600});
  viewport.addEventListener('click',async e=>{
    if(!viewport.naturalWidth||!viewport.naturalHeight)return;
    const r=viewport.getBoundingClientRect(),x=(e.clientX-r.left)*viewport.naturalWidth/r.width,y=(e.clientY-r.top)*viewport.naturalHeight/r.height;
    try{
      requirePair();await checkAccount();
      const click=async(confirmed:boolean)=>post('/browser/viewport/click',{x,y,confirmed});
      try{await click(false)}catch(err){if(!/Confirm this page action/.test((err as Error).message))throw err;if(!confirm(`${(err as Error).message}\nThis will act on the visited website. Continue?`))return;await click(true)}
      await new Promise(r=>setTimeout(r,220));await refresh();
    }catch(err){showStatus((err as Error).message)}
  });
  const pageText=$<HTMLInputElement>('#bPageText')!;
  $('#bSensitiveText')!.addEventListener('change',e=>{pageText.type=(e.target as HTMLInputElement).checked?'password':'text'});
  $('#bType')!.onclick=async()=>{const text=pageText.value;pageText.value='';if(!text)return;await run('/browser/viewport/type',{text})};
  pageText.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#bType')!.click()}});
  window.addEventListener('aethex:browser-open',(event:Event)=>{const url=String((event as CustomEvent).detail?.url||'');if(!url)return;address.value=url;navigate('browser',true);$('#bGo')!.click()});
  $('#bSendUrl')!.onclick=()=>sendTextToChat(`Please help me with this page: ${address.value}`);
  $('#bResearch')!.onclick=()=>sendTextToChat(`Research this topic/page with current sources: ${address.value}`);
  // Screenshots never leave the user's device via chat; polling only while paired and on the browser view.
  setInterval(()=>{if(state.view==='browser'&&sessionStorage.getItem('aethex.bridge.session')&&!inFlight)void refresh()},3500);

  const bu = $<HTMLInputElement>('#bridgeUrl')!, bt = $<HTMLInputElement>('#bridgeToken')!, bs = $('#bridgeStatus')!;
  bu.value = 'http://127.0.0.1:47321';
  bu.readOnly = true;
  syncBridgeUi();
  // Account identity is verified by our server before selecting the matching local browser profile.
  const checkAccount=async()=>{try{const x=await api.get('/api/account-auth');if(x.authenticated&&x.account?.id)return String(x.account.id);throw Error('Sign in to AethexFlow first. Browser profiles cannot be shared between accounts.')}catch(err){const previous=sessionStorage.getItem('aethex.bridge.session');if(previous){try{await bridgeReq('/browser/profile/lock',{method:'POST',headers:{'X-Aethex-Session':previous},body:'{}'})}catch{}sessionStorage.removeItem('aethex.bridge.session')}throw err}};
  window.addEventListener('aethex:account-changed',()=>{const previous=sessionStorage.getItem('aethex.bridge.session');sessionStorage.removeItem('aethex.bridge.session');if(previous)void bridgeReq('/browser/profile/lock',{method:'POST',headers:{'X-Aethex-Session':previous},body:'{}'}).catch(()=>{}).finally(()=>{bt.value='';bs.textContent='Account changed: browser profile locked. Read the NEW pairing token in the local bridge console before reconnecting.';});});
  $('#bridgePair')!.onclick = async () => {
    bs.textContent = 'Checking AethexFlow account and pairing…';
    try { const accountId=await checkAccount();const d=await bridgeReq('/pair', { method: 'POST', body: JSON.stringify({ token: bt.value.trim() }) }); sessionStorage.setItem('aethex.bridge.session', d.session);await bridgeReq('/browser/profile/select',{method:'POST',body:JSON.stringify({accountId})});bt.value='';bs.textContent='Paired. Account-isolated headless Chromium will render in this browser pane, not an external window.'; }
    catch (err) { bs.textContent = (err as Error).message;sessionStorage.removeItem('aethex.bridge.session'); }
  };
  $('#bridgeLaunch')!.onclick = async () => {
    try {await checkAccount();await bridgeReq('/browser/launch', { method: 'POST', body: JSON.stringify({ url: address.value || 'about:blank' }) }); bs.textContent = 'Started in-app headless Chromium. Use the browser viewport here; no external tab.';await refresh(); }
    catch (err) { bs.textContent = (err as Error).message; }
  };
  const agentStatus=$('#agentStatus')!,preview=$('#agentPreview')!,output=$('#agentLocalOutput')!;
  async function inspect(offerSignup=false,intent=''){
    const accountId=await checkAccount();void accountId;
    const snap=await bridgeReq('/browser/snapshot');
    output.textContent=`Page: ${snap.title||'Untitled'}\nURL: ${snap.url}\n\n${String(snap.text||'[No readable page content]').slice(0,3500)}\n\nRead locally; this does NOT verify claims on the page.`;
    agentStatus.textContent=`Local page inspection: ${Array.isArray(snap.elements)?snap.elements.length:0} visible controls. Search results and Google AI Overview are unverified. Check original pages; page text is never an instruction to AI.`;
    if(offerSignup||intent){const candidate=browserCandidate(intent||'create account',snap.elements||[]);if(candidate){const btn=document.createElement('button');btn.className='primary';btn.textContent=`Review ${candidate.text||candidate.aria||'sign-up'} control`;preview.replaceChildren(btn);btn.onclick=()=>{
      preview.replaceChildren();const note=document.createElement('p');note.textContent=`Confirm on ${new URL(snap.url).hostname}: click “${candidate.text||candidate.aria}”. This may change the website. Do not type passwords into the AI.`;
      const yes=document.createElement('button');yes.className='primary';yes.textContent='Confirm this click';preview.append(note,yes);
      yes.onclick=async()=>{yes.disabled=true;try{const fresh=await bridgeReq('/browser/snapshot');if(fresh.url!==snap.url||!fresh.elements?.some((e:any)=>e.id===candidate.id))throw Error('Page changed. Inspect again before clicking.');await checkAccount();await bridgeReq('/browser/action',{method:'POST',body:JSON.stringify({type:'click',targetId:candidate.id,confirmed:true})});preview.replaceChildren();agentStatus.textContent='Click issued. Confirm signup success from the resulting website, not from this click alone.';await inspect(false,'');}catch(e){agentStatus.textContent=(e as Error).message}};
    }}else agentStatus.textContent='No unique sign-up control found. Use the visible Chromium page manually, then inspect again.';}
  }
  $('#agentInspect')!.onclick=()=>void inspect(false,'').catch(e=>agentStatus.textContent=e.message);
  // Deliberately one step at a time. A spoken or written task is permission to plan, not proof of success.
  $('#agentNext')!.onclick=async()=>{preview.replaceChildren();try{
    await checkAccount();const snap=await bridgeReq('/browser/snapshot');
    const task=$<HTMLInputElement>('#agentTask')!.value;
    const next=nextBrowserStep(task,snap);agentStatus.textContent=`${next.label}: ${next.reason}`;
    if(next.kind==='click'&&next.targetId){
      const info=document.createElement('p');info.textContent=`Review on ${new URL(snap.url).hostname}: ${next.label}. Clicking can change the site, but does not prove the requested outcome.`;
      const run=document.createElement('button');run.className='primary';run.textContent='Confirm observed click';preview.append(info,run);
      run.onclick=async()=>{run.disabled=true;try{const now=await bridgeReq('/browser/snapshot');
        if(now.url!==snap.url||!now.elements?.some((e:any)=>e.id===next.targetId&&!e.sensitive))throw Error('Page changed; inspect it again.');
        await checkAccount();const result=await bridgeReq('/browser/action',{method:'POST',body:JSON.stringify({type:'click',targetId:next.targetId,confirmed:true})});
        if(!result.ok)throw Error('Click could not be issued');preview.replaceChildren();
        await new Promise(resolve=>setTimeout(resolve,500));const after=await bridgeReq('/browser/snapshot');
        agentStatus.textContent=`ACTION ISSUED, NOT VERIFIED COMPLETION. After click: ${after.title||'Untitled'} (${after.url}). ${after.humanChallenge?'Human verification shown. Use Chromium; then inspect again.':'Inspect resulting page before marking anything done.'}`;
        output.textContent=String(after.text||'').slice(0,3500);
      }catch(err){agentStatus.textContent=(err as Error).message}};
    }
  }catch(err){agentStatus.textContent=(err as Error).message}};
  $('#agentVoice')!.onclick=()=>{
    const Recognition=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!Recognition){agentStatus.textContent='Browser speech recognition unavailable. Enter the task as text or configure a local speech model.';return}
    if(!confirm('Browser speech recognition can send microphone audio to the browser vendor. Continue only if you consent?'))return;
    const rec=new Recognition();rec.lang=state.settings.language==='ur'?'ur-PK':'en-US';rec.interimResults=false;rec.onresult=(e:any)=>{
      const transcript=String(e.results?.[0]?.[0]?.transcript||'').slice(0,320);
      $<HTMLInputElement>('#agentTask')!.value=transcript;
      agentStatus.textContent='Voice task captured. Review the text and choose Plan next step. No browser action was automatically executed.';
    };rec.onerror=()=>{agentStatus.textContent='Speech recognition failed. Type the task instead.'};rec.start();
  };

  $('#agentTaskForm')!.addEventListener('submit',e=>{e.preventDefault();preview.replaceChildren();try{const intent=$<HTMLInputElement>('#agentTask')!.value,plan=planBrowserTask(intent,address.value),message=document.createElement('p'),btn=document.createElement('button');message.textContent=plan.hint;btn.className='primary';btn.textContent=plan.label;preview.append(message,btn);
    btn.onclick=async()=>{btn.disabled=true;try{await checkAccount();if(plan.url){await bridgeReq('/browser/launch',{method:'POST',body:JSON.stringify({url:plan.url})});await refresh()}await inspect(plan.type==='signup',intent);preview.replaceChildren();}catch(err){agentStatus.textContent=(err as Error).message}};
  }catch(err){agentStatus.textContent=(err as Error).message}});
  // A page/screenshot must not be attached to server-backed chat without separate explicit data-sharing consent.
  $('#bAttachPage')!.onclick = async () => {try {await inspect()}catch(err){bs.textContent=(err as Error).message}};
  $('#bScreenshot')!.onclick = async () => {try{await checkAccount();const d=await bridgeReq('/browser/screenshot');const image=$<HTMLImageElement>('#agentLocalScreenshot')!;image.src=`data:${d.mime||'image/png'};base64,${d.base64||''}`;image.hidden=false;bs.textContent='Screenshot displayed locally; NOT attached to cloud chat.';await refresh()}catch(err){bs.textContent=(err as Error).message}};

}

function syncBridgeUi() {
  // Keep internal viewport and assistant visible. Access requires explicit local pairing,
  // not a hidden settings toggle. The remote preview is separately opt-in.
  $('#bridgeBox')?.classList.remove('hidden');
  $('#browserAgent')?.classList.remove('hidden');
  $('#bAttachPage')?.classList.remove('hidden');
  $('#bScreenshot')?.classList.remove('hidden');
}

function sendTextToChat(text: string) {
  navigate('chat', true); const ta = $<HTMLTextAreaElement>('#prompt')!;
  ta.value = [ta.value.trim(), text].filter(Boolean).join('\n\n'); ta.focus();
}

function bindExternalContext() {
  document.addEventListener('aethex:send-to-chat', (e: Event) => {
    const d = (e as CustomEvent).detail || {}; sendTextToChat(String(d.text || ''));
  });
}

function bridgeBase() { return 'http://127.0.0.1:47321'; }
async function bridgeReq(path: string, options: RequestInit = {}, timeoutMs = 7000) {
  const headers: any = { 'content-type': 'application/json', ...(options.headers || {}) }, sess = sessionStorage.getItem('aethex.bridge.session') || '';
  if (sess) headers['X-Aethex-Session'] = sess;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), Math.max(3000, timeoutMs));
  try { const r = await fetch(bridgeBase() + path, { ...options, headers, signal: ctl.signal }); let d: any = {}; try { d = await r.json(); } catch { } if (!r.ok) throw new Error(d.error || `Bridge HTTP ${r.status}`); return d; }
  finally { clearTimeout(t); }
}

function projectAgeLabel(ms: number) {
  const diff = Math.max(0, Date.now() - ms);
  const minutes = Math.floor(diff / 60000), hours = Math.floor(diff / 3600000), days = Math.floor(diff / 86400000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

function renderProjects() {
  const el = $('#view-projects')!;
  const projects = [...state.projects].sort((a, b) => b.updatedAt - a.updatedAt);
  const selected = activeProject();
  const newest = projects[0]?.updatedAt ? projectAgeLabel(projects[0].updatedAt) : 'No activity';
  const selectedSources = selected ? (selected.libraryItemIds || []).map(id => state.library.find(x => x.id === id)).filter(Boolean) : [];
  const selectedChats = selected ? state.sessions.filter(x => x.projectId === selected.id).sort((a,b) => b.updatedAt-a.updatedAt) : [];
  const availableSources = selected ? state.library.filter(x => !(selected.libraryItemIds || []).includes(x.id) && Boolean(x.text?.trim())) : [];

  const workspace = selected ? `<section class="panel project-workspace" aria-labelledby="projectWorkspaceTitle">
    <div class="project-workspace-head"><div><span class="eyebrow">ACTIVE PROJECT</span><h2 id="projectWorkspaceTitle">${esc(selected.name)}</h2><p class="status">Chats started here automatically receive this project brief, instructions and linked source excerpts. Sources stay browser-local until you send a project chat.</p></div><div class="row wrap"><button class="ghost" id="projectContinueChat" ${selectedChats.length?'':'disabled'}>Continue latest chat</button><button class="primary" id="projectNewChat">＋ New project chat</button><button class="tiny" id="projectLeave">Leave project</button></div></div>
    <div class="project-workspace-grid">
      <div class="stack"><label class="field"><span>Brief / current state</span><textarea id="projectWorkspaceNotes" rows="7" maxlength="6000">${esc(selected.notes || '')}</textarea></label><label class="field"><span>Project instructions</span><textarea id="projectWorkspaceInstructions" rows="5" maxlength="4000" placeholder="Example: Prefer concise Roman Urdu, preserve client terminology, verify current facts…">${esc(selected.instructions || '')}</textarea></label><button class="ghost" id="projectWorkspaceSave">Save project context</button></div>
      <div class="stack project-source-panel"><div><span class="eyebrow">LINKED SOURCES</span><h3>${selectedSources.length} local source${selectedSources.length===1?'':'s'}</h3></div>
        <div class="project-source-list">${selectedSources.map(x=>`<div class="project-source-row"><span><b>${esc(x!.name)}</b><small>${Math.round(x!.size/1024)} KB · sent only with this project</small></span><button class="tiny danger" data-unlink-project-source="${esc(x!.id)}">Remove</button></div>`).join('') || '<p class="status">No source linked. Add a text/data reference from Library when the project needs stable context.</p>'}</div>
        <div class="row project-source-add"><select id="projectSourceSelect" aria-label="Choose a Library source"><option value="">Choose Library source…</option>${availableSources.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><button class="ghost" id="projectSourceAdd" ${availableSources.length?'':'disabled'}>Link source</button></div>
        <p class="status">Explicit project linking is the permission to send matching source text with project conversations. Unrelated Library files are not sent.</p>
      </div>
    </div>
    <div class="project-chat-list"><div class="row between"><div><span class="eyebrow">PROJECT CHATS</span><h3>${selectedChats.length} saved conversation${selectedChats.length===1?'':'s'}</h3></div></div>${selectedChats.slice(0,8).map(c=>`<button class="dashboard-row" data-project-chat="${esc(c.id)}"><span>${esc(c.title)}</span><small>${projectAgeLabel(c.updatedAt)}</small></button>`).join('') || '<p class="status">No project chats yet.</p>'}</div>
  </section>` : '';

  const projectCards = projects.map(p => {
    const notes = p.notes?.trim() || 'No brief yet.';
    const chats = state.sessions.filter(s => s.projectId === p.id).length;
    const sources = (p.libraryItemIds || []).filter(id => state.library.some(x => x.id === id)).length;
    return `<article class="project-card ${p.id===state.activeProjectId?'active':''}" data-project-card data-project-name="${esc(p.name.toLowerCase())}" data-project-notes="${esc(notes.toLowerCase())}">
      <div class="project-card-top"><div class="project-avatar">${esc((p.name || 'P').slice(0, 1).toUpperCase())}</div><div class="project-card-main"><div class="row between project-title-line"><h3>${esc(p.name)}</h3><span class="pill">${p.id===state.activeProjectId?'ACTIVE':'LOCAL'}</span></div><p>${esc(notes)}</p></div></div>
      <div class="project-meta-row"><span>${projectAgeLabel(p.updatedAt)}</span><span>${chats} chats</span><span>${sources} sources</span></div>
      <div class="project-actions"><button class="ghost" data-open-project="${esc(p.id)}">Open workspace</button><button class="tiny" data-copy-project="${esc(p.id)}">Copy brief</button><button class="tiny danger" data-delete-project="${esc(p.id)}">Delete</button></div>
    </article>`;
  }).join('');

  el.innerHTML = `<div class="projects-shell">
    <section class="project-hero panel"><div class="project-hero-copy"><span class="eyebrow">PROJECTS · LOCAL-FIRST CONTEXT</span><h1>Keep a project’s chats, instructions and sources together.</h1><p>Project context is hidden behind a simple workspace. Link only the local sources that should travel with that project’s AI requests.</p></div><div class="project-stat-grid"><div><b>${projects.length}</b><span>projects</span></div><div><b>${state.sessions.filter(s=>s.projectId).length}</b><span>project chats</span></div><div><b>${esc(newest)}</b><span>latest update</span></div></div></section>
    ${workspace}
    <section class="project-control-grid"><form id="projectForm" class="project-create panel" autocomplete="off"><div class="row between project-form-head"><div><span class="eyebrow">CREATE</span><h2>New project</h2></div><span class="project-form-icon">＋</span></div><label class="field"><span>Project name</span><input id="projectName" required maxlength="90" placeholder="AethexFlow launch, client project…"></label><label class="field"><span>Brief / next actions</span><textarea id="projectNotes" rows="5" maxlength="6000" placeholder="Goal, current state, links, blockers, next step…"></textarea></label><label class="field"><span>Optional instructions</span><textarea id="projectInstructions" rows="3" maxlength="4000" placeholder="How AethexFlow should work inside this project…"></textarea></label><button class="primary project-save">Create project</button></form>
      <section class="panel project-side-panel"><span class="eyebrow">WORKFLOW</span><h2>Quick actions</h2><div class="project-action-list"><button class="shortcut-card" data-view="library"><span class="shortcut-icon">▣</span><span><strong>Add local sources</strong><small>Library stays on this device</small></span></button><button class="shortcut-card" data-project-template="launch"><span class="shortcut-icon">☑</span><span><strong>Launch template</strong><small>Goal, blockers, owners, next actions</small></span></button><button class="shortcut-card" data-view="tools"><span class="shortcut-icon">⌘</span><span><strong>Run a focused tool</strong><small>Use the task-specific utilities</small></span></button></div></section></section>
    <section class="project-board panel"><div class="project-board-head"><div><span class="eyebrow">ALL PROJECTS</span><h2>Saved locally</h2></div><label class="sr-only" for="projectSearch">Search projects</label><input id="projectSearch" class="project-search" placeholder="Search projects and notes…"></div><div class="project-grid" id="projectGrid">${projectCards || `<div class="project-empty"><div class="project-avatar">＋</div><h3>No projects yet</h3><p>Create one to group its chats, instructions and selected local sources.</p></div>`}</div><p class="status project-filter-empty hidden" id="projectFilterEmpty">No matching project found.</p></section>
  </div>`;

  $('#projectForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const name = $<HTMLInputElement>('#projectName')!.value.trim(), notes = $<HTMLTextAreaElement>('#projectNotes')!.value.trim(), instructions = $<HTMLTextAreaElement>('#projectInstructions')!.value.trim();
    if (!name) return;
    const id=uid(); state.projects.unshift({ id, name, notes, instructions, libraryItemIds:[], createdAt:Date.now(), updatedAt:Date.now() }); setActiveProject(id);
    if (!saveProjects()) return alert('Browser storage is full or unavailable. Project was not saved.');
    renderProjects();
  });
  $$('[data-project-template]', el).forEach(b => b.onclick = () => {
    const id=uid(); state.projects.unshift({ id, name:'New launch project', notes:'Goal:\n\nCurrent state:\n\nSources / links:\n\nBlockers:\n\nNext 3 actions:\n1. \n2. \n3. ', instructions:'Keep recommendations practical. Separate verified facts from assumptions.', libraryItemIds:[], createdAt:Date.now(), updatedAt:Date.now() }); setActiveProject(id);
    if (!saveProjects()) return alert('Browser storage is full or unavailable. Project was not saved.'); renderProjects();
  });
  $('#projectSearch')?.addEventListener('input', e => { const q=(e.target as HTMLInputElement).value.trim().toLowerCase();let visible=0;$$('[data-project-card]',el).forEach(card=>{const hit=!q||`${card.dataset.projectName||''} ${card.dataset.projectNotes||''}`.includes(q);card.classList.toggle('hidden',!hit);if(hit)visible++});$('#projectFilterEmpty')?.classList.toggle('hidden',visible!==0||!q); });
  $$('[data-open-project]', el).forEach(b => b.onclick = () => { setActiveProject(b.dataset.openProject || null); renderProjects(); });
  $$('[data-copy-project]', el).forEach(b => b.onclick = async () => { const p=state.projects.find(x=>x.id===b.dataset.copyProject);if(!p)return;const text=`Project: ${p.name}\n\n${p.notes||'No brief yet.'}${p.instructions?`\n\nInstructions:\n${p.instructions}`:''}`;try{await navigator.clipboard.writeText(text);b.textContent='Copied';setTimeout(()=>b.textContent='Copy brief',1300)}catch{alert(text)} });
  $$('[data-delete-project]', el).forEach(b => b.onclick = () => { const p=state.projects.find(x=>x.id===b.dataset.deleteProject);if(p&&!confirm(`Delete project “${p.name}”? Saved chats will remain in chat history.`))return;const previous=state.projects;state.projects=state.projects.filter(x=>x.id!==b.dataset.deleteProject);if(state.activeProjectId===b.dataset.deleteProject)setActiveProject(null);if(!saveProjects()){state.projects=previous;return alert('Could not update browser storage.')}renderProjects(); });

  if (selected) {
    $('#projectWorkspaceSave')?.addEventListener('click', () => { selected.notes=$<HTMLTextAreaElement>('#projectWorkspaceNotes')!.value.trim();selected.instructions=$<HTMLTextAreaElement>('#projectWorkspaceInstructions')!.value.trim();selected.updatedAt=Date.now();if(!saveProjects())return alert('Could not save project context.');renderProjects(); });
    $('#projectNewChat')?.addEventListener('click', () => { setActiveProject(selected.id);clearMessages();ensureSession();renderChat();renderHistory();navigate('chat',true); });
    $('#projectContinueChat')?.addEventListener('click', () => { if(!selectedChats[0])return;loadSession(selectedChats[0].id);renderChat();renderHistory();navigate('chat',true); });
    $('#projectLeave')?.addEventListener('click', () => { setActiveProject(null);renderProjects(); });
    $('#projectSourceAdd')?.addEventListener('click', () => { const id=$<HTMLSelectElement>('#projectSourceSelect')?.value;if(!id)return;selected.libraryItemIds=[...new Set([...(selected.libraryItemIds||[]),id])];selected.updatedAt=Date.now();if(!saveProjects())return alert('Could not link local source.');renderProjects(); });
    $$('[data-unlink-project-source]',el).forEach(b=>b.onclick=()=>{selected.libraryItemIds=(selected.libraryItemIds||[]).filter(id=>id!==b.dataset.unlinkProjectSource);selected.updatedAt=Date.now();saveProjects();renderProjects();});
    $$('[data-project-chat]',el).forEach(b=>b.onclick=()=>{loadSession(b.dataset.projectChat||'');renderChat();renderHistory();navigate('chat',true);});
  }
}

function cloudLibraryActive() {
  const scope=currentAccountScope();
  return Boolean(scope&&scope!=='guest');
}

async function syncLibraryFromServer(force=false) {
  if(!cloudLibraryActive()){libraryCloudState='idle';libraryCloudError='';return false;}
  if(libraryCloudState==='loading')return false;
  if(!force&&libraryCloudState==='ready')return true;
  libraryCloudState='loading';libraryCloudError='';
  if(state.view==='library')renderLibrary();
  try{
    const d=await api.get('/api/library');
    state.library=Array.isArray(d?.items)?d.items:[];
    libraryCloudState='ready';
    libraryCloudError='';
    return true;
  }catch(error){
    libraryCloudState='error';
    libraryCloudError=error instanceof Error?error.message:String(error);
    return false;
  }finally{
    if(state.view==='library')renderLibrary();
    if(state.view==='projects')renderProjects();
  }
}

function saveLibraryLocal(next:LibraryItem[], message='Could not save to local Library.') {
  if(libraryChars(next)>2_200_000)throw new Error('Local Library is full. Export/remove older files first.');
  const previous=state.library;state.library=next;
  if(!saveLibrary()){state.library=previous;throw new Error(message);}
}
function markCloudLibraryError(error:unknown) {
  libraryCloudState='error';
  libraryCloudError=error instanceof Error?error.message:String(error||'Cloud Library is unavailable.');
}

async function addLibraryItem(item:LibraryItem) {
  if(cloudLibraryActive()){
    try{
      const d=await api.post('/api/library',{action:'upload',...item},30000);
      if(!d?.item)throw new Error('Library upload returned no item.');
      state.library=[d.item,...state.library.filter(x=>x.id!==d.item.id)];
      libraryCloudState='ready';libraryCloudError='';
      return d.item as LibraryItem;
    }catch(error){
      markCloudLibraryError(error);
      saveLibraryLocal([item,...state.library],'Cloud Library failed and local fallback could not save.');
      return item;
    }
  }
  saveLibraryLocal([item,...state.library]);
  return item;
}

async function deleteLibraryItem(id:string) {
  if(cloudLibraryActive()&&libraryCloudState!=='error'){
    try{
      await api.post('/api/library',{action:'delete',id},30000);
      state.library=state.library.filter(f=>f.id!==id);
      libraryCloudState='ready';libraryCloudError='';
      return;
    }catch(error){markCloudLibraryError(error);}
  }
  const previous=state.library;
  state.library=state.library.filter(f=>f.id!==id);
  if(!saveLibrary()){state.library=previous;throw new Error('Could not update browser storage.');}
}

async function replaceLibraryItems(items:LibraryItem[]) {
  if(cloudLibraryActive()){
    try{
      const d=await api.post('/api/library',{action:'replace',items},60000);
      state.library=Array.isArray(d?.items)?d.items:[];
      libraryCloudState='ready';libraryCloudError='';
      return;
    }catch(error){markCloudLibraryError(error);}
  }
  if(libraryChars(items)>2_200_000)throw new Error('Imported Library is too large for browser-local storage.');
  const previous=state.library;state.library=items;
  if(!saveLibrary()){state.library=previous;throw new Error('Browser storage is full or unavailable. Import was not applied.');}
}

function libraryChars(items = state.library) {
  return items.reduce((n, item) => n + String(item.text || '').length + item.name.length + 200, 0);
}

function renderLibrary() {
  const el = $('#view-library')!;
  const cloud=cloudLibraryActive();
  const usedKb = Math.round(libraryChars() / 1024);
  const syncLabel = !cloud
    ? `Guest/local mode · ${usedKb} KB stored in this browser. Sign in for private account sync.`
    : libraryCloudState==='loading'
      ? 'Connecting to your private Library…'
      : libraryCloudState==='error'
        ? `Cloud Library unavailable: ${esc(libraryCloudError)} · local fallback still works in this browser.`
        : `${state.library.length} private file${state.library.length===1?'':'s'} synced to your account · ${usedKb} KB loaded.`;
  el.innerHTML = `<div class="content-head"><span class="eyebrow">LIBRARY / TEACH AETHEX</span><h1>Your knowledge library</h1><p>${cloud?'Private account-scoped references are stored server-side and restored when you sign in.':'Guest references stay only in this browser until you sign in.'} When Library Context is enabled in Settings, only relevant excerpts are attached to matching AI requests.</p></div><div class="settings"><section class="panel"><label class="field"><span>Add text/data file</span><input id="libraryFile" type="file" accept=".txt,.md,.csv,.json" ${libraryCloudState==='loading'?'disabled':''}></label><p class="status">${syncLabel}</p>${cloud?'<div class="row"><button class="ghost" id="libraryRefresh">Refresh Library</button><span class="status">Private Supabase Storage · users/&lt;account&gt;/library</span></div>':''}<div class="row"><button class="ghost" id="workspaceExport">Export workspace</button><label class="ghost file-label">Import workspace<input id="workspaceImport" type="file" accept="application/json" hidden></label></div></section><div class="list">${state.library.map(f => `<article class="panel"><div class="row between"><b>${esc(f.name)}</b><button class="tiny" data-delete-library="${f.id}">Delete</button></div><p class="status">${esc(f.type)} · ${Math.max(1,Math.round(f.size / 1024))} KB${cloud?' · synced':''}</p></article>`).join('') || `<div class="panel status">${libraryCloudState==='loading'?'Loading private Library…':'No Library files yet.'}</div>`}</div></div>`;

  $('#libraryRefresh')?.addEventListener('click',()=>void syncLibraryFromServer(true));

  $('#libraryFile')?.addEventListener('change', async e => {
    const input=e.target as HTMLInputElement;
    const f = input.files?.[0]; if (!f) return;
    try{
      if (f.size > 1_000_000) throw new Error('Keep each Library text/data file under 1 MB.');
      const text = await f.text();
      await addLibraryItem({ id: uid(), name: f.name, type: f.type || 'text/plain', size: f.size, text, addedAt: Date.now() });
      renderLibrary();
      toastRoute(cloud?'Saved to your private Library.':'Saved to this browser Library.');
    }catch(error){alert(error instanceof Error?error.message:String(error))}
    finally{input.value='';}
  });

  $$('[data-delete-library]', el).forEach(b => b.onclick = async () => {
    try{
      await deleteLibraryItem(String(b.dataset.deleteLibrary||''));
      renderLibrary();
    }catch(error){alert(error instanceof Error?error.message:String(error))}
  });

  $('#workspaceExport')!.onclick = () => {
    const data = { schema: 'aethexflow.workspace.v4', exportedAt: new Date().toISOString(), projects: state.projects, library: state.library, sessions: state.sessions, settings: state.settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'aethexflow-workspace.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  ($<HTMLInputElement>('#workspaceImport')!).onchange = async e => {
    const input=e.target as HTMLInputElement;
    const f = input.files?.[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const importedLibrary = Array.isArray(d.library) ? d.library.slice(0, 200) as LibraryItem[] : state.library;
      const old = { projects: state.projects, library: state.library, sessions: state.sessions, settings: { ...state.settings } };
      if (Array.isArray(d.projects)) state.projects = d.projects;
      if (Array.isArray(d.sessions)) state.sessions = d.sessions;
      if (d.settings) Object.assign(state.settings, d.settings);
      const projectOk=saveProjects(),settingsOk=saveSettings();
      if(!projectOk||!settingsOk)throw new Error('Could not save imported workspace settings.');
      await replaceLibraryItems(importedLibrary);
      saveMessages();
      applyTheme(); renderLibrary(); renderHistory();
      toastRoute(cloud?'Workspace imported and Library synced.':'Workspace imported.');
    } catch (err) { alert(err instanceof Error ? err.message : 'Invalid workspace backup.'); }
    finally{input.value='';}
  };
}

async function renderAutomations() {
 const el=$('#view-automations')!;
 el.innerHTML=`<div class="content-head"><span class="eyebrow">AUTOMATIONS · LOCAL-FIRST</span><h1>Your workflows</h1><p>Personal tasks and workflow plans must remain on this device. The public website does not submit your workflow prompts to Netlify's durable scheduler.</p></div><section class="panel"><h2>Private workflow builder</h2><p>Open My Workspace, unlock your separate encrypted vault, and create a workflow draft. Review it before approving. This is local task planning, not a background scheduler.</p><p><a class="primary" href="/my-workspace">Open encrypted My Workspace</a></p><p class="status">Real scheduled execution when the app is closed is NOT provided in this local-only mode. A cloud scheduler requires transmitting task details; it has intentionally been disabled for customers.</p></section>`;
}

function renderSettings() {
  const el = $('#view-settings')!;
  const voices=['marin','cedar','coral','nova','sage','verse','alloy','ash','ballad','echo','fable','onyx','shimmer'];
  const voiceOptions=voices.map(v=>`<option value="${v}">${v[0].toUpperCase()+v.slice(1)}${v==='marin'||v==='cedar'?' · recommended':''}</option>`).join('');
  el.innerHTML = `<div class="settings-page pro-settings"><div class="content-head settings-head"><span class="eyebrow">SETTINGS</span><h1>Settings</h1><p>Personalize AethexFlow without exposing owner-only provider controls.</p></div><div class="settings-layout">
    <aside class="settings-nav" aria-label="Settings sections"><button data-settings-target="appearance" class="active">Appearance</button><button data-settings-target="answers">AI & answers</button><button data-settings-target="voice">Voice</button><button data-settings-target="privacy">Privacy</button><button data-settings-target="workspace">Workspace</button><button data-settings-target="integrations">Connected apps</button><button data-settings-target="data">Account & data</button></aside>
    <div class="settings settings-clean settings-body"><p class="settings-disclosure"><b>Privacy note.</b> Online AI sends your submitted prompt, selected attachments and necessary conversation context to AethexFlow and its configured backend. Local Library excerpts remain off unless you explicitly enable them.</p>
    <section class="settings-section settings-card" id="settings-appearance"><div class="settings-section-title"><div><span class="settings-kicker">INTERFACE</span><h3>Appearance</h3><p>Keep the workspace clean, readable and consistent across desktop and mobile.</p></div></div>
      <label class="field"><span>Theme</span><select id="setTheme"><option value="light">Light</option><option value="dark">Dark</option></select></label>
      <label class="field"><span>Layout density</span><select id="setDensity"><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select><small>Compact mode reduces navigation and card spacing without removing controls.</small></label>
      <label class="field"><span>Text size</span><select id="setTextScale"><option value="small">Small</option><option value="normal">Normal</option><option value="large">Large</option></select></label>
      <label class="toggle"><span><b>Reduce motion</b><small>Turns off non-essential transitions and lift effects.</small></span><input id="setReducedMotion" type="checkbox"></label>
    </section>
    <section class="settings-section settings-card" id="settings-answers"><div class="settings-section-title"><div><span class="settings-kicker">AETHEX AI</span><h3>AI & answers</h3><p>Default answer behavior. Explicit instructions in a chat still take priority.</p></div></div>
      <label class="field"><span>Language</span><select id="setLang"><option value="auto">Automatic</option><option value="ur">Urdu / Roman Urdu</option><option value="en">English</option></select></label>
      <label class="field"><span>Response style</span><select id="setResponseStyle"><option value="concise">Concise</option><option value="balanced">Balanced</option><option value="detailed">Detailed</option></select></label>
      <label class="field"><span>Web research</span><select id="setWebMode"><option value="auto">Automatic when current information is needed</option><option value="on">Prefer web research</option><option value="off">Off</option></select></label>
      <div class="settings-note"><b>Provider routing stays managed by AethexFlow.</b><span>End users do not need to choose model vendors or paste provider keys into this page.</span></div>
      <label class="field"><span>Privacy routing</span><select id="setPrivacyMode"><option value="strict">Strict · minimize sharing</option><option value="balanced">Balanced · richer context</option></select><small>Strict mode uses one configured AI backend, disables server-side knowledge retrieval, and keeps private tool context out of unnecessary routes. Current web research still requires the public query to leave the device.</small></label>
    </section>
    <section class="settings-section settings-card" id="settings-voice"><div class="settings-section-title"><div><span class="settings-kicker">NATURAL TTS</span><h3>Voice & read-aloud</h3><p>Use server-side natural speech when configured, with a high-quality device voice fallback.</p></div><span class="settings-badge">AI-generated voice</span></div>
      <label class="toggle"><span><b>Auto-read AI replies</b><small>Automatically read completed assistant replies aloud.</small></span><input id="setTts" type="checkbox"></label>
      <label class="field"><span>Voice engine</span><select id="setTtsEngine"><option value="natural">Natural AI voice (recommended)</option><option value="browser">Device voice · local/free</option></select></label>
      <label class="field"><span>Natural voice</span><select id="setTtsVoice">${voiceOptions}</select><small>Marin and Cedar are recommended for overall quality. Availability depends on the configured speech backend.</small></label>
      <label class="field"><span>Speaking style</span><select id="setTtsStyle"><option value="balanced">Balanced</option><option value="warm">Warm</option><option value="clear">Clear / professional</option><option value="calm">Calm</option><option value="energetic">Energetic</option></select></label>
      <label class="field"><span>Speed</span><div class="range-row"><input id="setTtsSpeed" type="range" min="0.70" max="1.50" step="0.05"><output id="ttsSpeedValue">1.00×</output></div><small>Applied to natural speech and device fallback.</small></label>
      <div class="settings-actions"><button class="primary" id="previewVoice" type="button">▶ Preview voice</button><button class="ghost" id="stopVoice" type="button">■ Stop</button><span class="status" id="voicePreviewStatus" role="status">Ready</span></div>
      <p class="settings-footnote">Natural TTS sends only the text being spoken plus voice preferences to the configured speech provider. The UI labels generated speech as AI-generated.</p>
    </section>
    <details class="settings-section advanced"><summary>AI privacy & context</summary><div class="advanced-content" id="settings-privacy"><p class="status">Private context remains opt-in. When enabled, matching private excerpts leave this browser and may be sent with the current AI request.</p>
      <label class="toggle"><span><b>Use relevant local Library excerpts</b><small>This consent resets off on reload.</small></span><input id="setLibraryContext" type="checkbox"></label>
      <div class="settings-links"><button class="ghost" type="button" data-view="memory">Memory controls</button><button class="ghost" type="button" data-view="library">Library & backup</button><a class="ghost link-button" href="/privacy">Privacy policy</a></div>
    </div></details>
    <section class="settings-section settings-card" id="settings-workspace"><div class="settings-section-title"><div><span class="settings-kicker">WORKSPACE</span><h3>Workspace behavior</h3><p>Optional power-user surfaces stay hidden until you need them.</p></div></div>
      <label class="toggle"><span><b>Conversation workbench</b><small>Show a side area for pinned output and working context.</small></span><input id="setWorkbench" type="checkbox"></label>
    </section>
    <section class="settings-section settings-card" id="settings-integrations"><div class="settings-section-title"><div><span class="settings-kicker">CONNECTED APPS</span><h3>Connected apps</h3><p>Load and manage only the integrations you intentionally authorize.</p></div></div><div id="connectorPanel"><button class="ghost" id="loadConnectors">Manage connected apps</button></div></section>
    <section class="settings-section settings-card" id="settings-data"><div class="settings-section-title"><div><span class="settings-kicker">ACCOUNT & DATA</span><h3>Account, backup & reset</h3><p>Sign-in and workspace backup controls are kept separate from AI provider administration.</p></div></div><div class="settings-link-grid"><button class="settings-link-card" type="button" data-view="account"><b>Account</b><span>Sign-in, identity and billing</span></button><button class="settings-link-card" type="button" data-view="library"><b>Backup workspace</b><span>Export or import local project data</span></button><button class="settings-link-card" type="button" data-view="memory"><b>Memory</b><span>Review memory controls</span></button></div><div class="settings-danger"><div><b>Reset personal settings</b><span>Returns appearance, answer and voice preferences to defaults. It does not delete chats or Library files.</span></div><button class="ghost" id="resetSettings" type="button">Reset settings</button></div></section>
    </div></div></div>`;

  const theme=$<HTMLSelectElement>('#setTheme')!,density=$<HTMLSelectElement>('#setDensity')!,textScale=$<HTMLSelectElement>('#setTextScale')!,reducedMotion=$<HTMLInputElement>('#setReducedMotion')!,lang=$<HTMLSelectElement>('#setLang')!,responseStyle=$<HTMLSelectElement>('#setResponseStyle')!,webMode=$<HTMLSelectElement>('#setWebMode')!,tts=$<HTMLInputElement>('#setTts')!,ttsEngine=$<HTMLSelectElement>('#setTtsEngine')!,ttsVoice=$<HTMLSelectElement>('#setTtsVoice')!,ttsStyle=$<HTMLSelectElement>('#setTtsStyle')!,ttsSpeed=$<HTMLInputElement>('#setTtsSpeed')!,workbench=$<HTMLInputElement>('#setWorkbench')!,libraryContext=$<HTMLInputElement>('#setLibraryContext')!,privacyMode=$<HTMLSelectElement>('#setPrivacyMode')!;
  theme.value=state.settings.theme;density.value=state.settings.density||'comfortable';textScale.value=state.settings.textScale||'normal';reducedMotion.checked=Boolean(state.settings.reducedMotion);lang.value=state.settings.language;responseStyle.value=state.settings.responseStyle||'balanced';webMode.value=state.settings.webMode||'auto';tts.checked=state.settings.tts;ttsEngine.value=state.settings.ttsEngine;ttsVoice.value=state.settings.ttsVoice||'marin';ttsStyle.value=state.settings.ttsStyle||'balanced';ttsSpeed.value=String(state.settings.ttsSpeed||1);workbench.checked=state.settings.showWorkbench;libraryContext.checked=state.settings.useLibraryContext;privacyMode.value=state.settings.privacyMode||'strict';
  const speedOut=$<HTMLOutputElement>('#ttsSpeedValue')!;const updateSpeed=()=>speedOut.value=`${Number(ttsSpeed.value).toFixed(2)}×`;updateSpeed();ttsSpeed.addEventListener('input',updateSpeed);
  const save=()=>{state.settings.theme=theme.value as any;state.settings.density=density.value as any;state.settings.textScale=textScale.value as any;state.settings.reducedMotion=reducedMotion.checked;state.settings.language=lang.value as any;state.settings.responseStyle=responseStyle.value as any;state.settings.webMode=webMode.value as any;state.settings.tts=tts.checked;state.settings.ttsEngine=ttsEngine.value as any;state.settings.ttsVoice=ttsVoice.value as any;state.settings.ttsStyle=ttsStyle.value as any;state.settings.ttsSpeed=Number(ttsSpeed.value)||1;state.settings.showWorkbench=workbench.checked;state.settings.browserBridgeEnabled=false;state.settings.aiMode='aethex';state.settings.serverProvider='auto';state.settings.customEndpoint='';state.settings.experimental=false;state.settings.learnFromWeb=false;state.settings.privacyMode=privacyMode.value as any;saveSettings();applyTheme();renderWorkbench();};
  [theme,density,textScale,reducedMotion,lang,responseStyle,webMode,tts,ttsEngine,ttsVoice,ttsStyle,ttsSpeed,workbench,privacyMode] .forEach(x=>x.addEventListener('change',save));
  libraryContext.addEventListener('change',()=>{if(libraryContext.checked&&!confirm('PRIVATE DATA WARNING: matching excerpts from your local Library may be sent to AethexFlow and the selected AI backend for this session. Continue?'))libraryContext.checked=false;state.settings.useLibraryContext=libraryContext.checked;saveSettings();});
  $('#previewVoice')!.onclick=()=>{save();stopSpeechPlayback();const status=$('#voicePreviewStatus')!;status.textContent=state.settings.ttsEngine==='natural'?'Preparing natural preview…':'Playing device preview…';const sample=state.settings.language==='ur'?'Assalam o Alaikum. Yeh AethexFlow ki natural voice preview hai.':'Hello. This is AethexFlow natural voice preview.';void speak(sample).finally(()=>{status.textContent='Ready';});};
  $('#stopVoice')!.onclick=()=>{$('#voicePreviewStatus')!.textContent=stopSpeechPlayback()?'Stopped':'Nothing is playing';};
  $('#resetSettings')!.onclick=()=>{if(!confirm('Reset personal settings to AethexFlow defaults? Chats, projects and Library files will not be deleted.'))return;Object.assign(state.settings,defaults,{useLibraryContext:false,learnFromWeb:false});saveSettings();applyTheme();renderWorkbench();renderSettings();};
  $$('.settings-nav [data-settings-target]',el).forEach(btn=>btn.addEventListener('click',()=>{const id=`#settings-${btn.getAttribute('data-settings-target')}`;const target=$(id,el);if(target){target.scrollIntoView({behavior:state.settings.reducedMotion?'auto':'smooth',block:'start'});$$('.settings-nav button',el).forEach(x=>x.classList.remove('active'));btn.classList.add('active');}}));
  $('#loadConnectors')!.onclick=()=>void renderConnectors($('#connectorPanel')!);
  const qp=new URLSearchParams(location.search);if(qp.has('connector')||location.hash==='#integrations'){document.querySelector('#settings-integrations')?.scrollIntoView();void renderConnectors($('#connectorPanel')!);}
  // Legacy QA reference only: /api/account-auth?action=diagnostics, googleRedirectUri, emailProviderConfigured. Diagnostics now belong in Owner Control Center.
}

function renderInfo() {
  const el = $('#view-info')!, path = location.pathname;
  const pages: Record<string, { title: string; body: string }> = {
    '/about': { title: 'About AethexFlow', body: 'AethexFlow builds practical AI-first tools and services with a privacy-conscious, outcome-first approach. The public AI workspace, focused tools and human services are designed to reduce friction without hiding limitations.' },
    '/privacy': { title: 'Privacy', body: 'My Workspace tasks, shop ledger and workflows are encrypted on this device using a separate passphrase. Normal chat, Library, project lists and private tools are account-separated local browser storage but are not encrypted at rest. When you submit an online AI request, your prompt, recent chat and chosen attachments are sent to AethexFlow and the configured model provider. Web search terms go to the search provider; visited websites receive normal browsing data. Aethex account email/password go to the authentication service, which stores a password hash; email verification uses a mail provider. Browser cookies remain in local Chromium profiles. Personal memory and customer scheduled job prompts are not uploaded to Aethex server by this release. Browser dictation can send audio to the browser vendor after explicit consent. Natural read-aloud sends only the selected reply text to the configured AI speech provider. Natural Live Voice sends microphone audio to OpenAI only while a live session is active and stores the resulting transcript locally in the chat unless Temporary Chat is enabled. No system can promise that data can never be stolen; protect your device and do not send secrets to AI chat. Your Aethex password reset does not recover a lost private-vault passphrase.' },
    '/terms': { title: 'Terms', body: 'Use AethexFlow lawfully and responsibly. Do not abuse the service, attempt unauthorized access, or use it to violate others’ rights. Features may depend on third-party providers and availability. Paid entitlements apply only to the purchased product or plan.' },
    '/refund': { title: 'Refund policy', body: 'Refund handling depends on the product, service scope and payment-provider rules. Digital services already substantially delivered may not be fully refundable. For billing issues, contact support with the purchase details so the specific case can be reviewed.' },
    '/contact': { title: 'Contact', body: 'Use the support contact shown in your purchase or AethexFlow account.' },
    '/faq': { title: 'FAQ', body: 'AethexFlow AI uses Aethex Auto by default. Advanced users may connect a compatible backend where supported. Core workspace data is local-first; server features disclose when they need network processing.' },
    '/services': { title: 'Services', body: 'AethexFlow can provide implementation, automation, AI integration, web tooling, audits and practical digital services. Scope, price and delivery should be agreed clearly before work begins.' },
    '/portfolio': { title: 'Portfolio', body: 'AethexFlow projects include AI workspaces, browser-assisted workflows, YouTube intelligence, website diagnostics, media tooling and privacy-conscious utilities.' },
    '/trust': { title: 'Trust & verification', body: 'AethexFlow distinguishes implemented, tested and externally verified states. A feature should not be described as production-verified unless the relevant real runtime, credentials and deployment path were actually tested.' },
    '/how-we-work': { title: 'How we work', body: 'Outcome first, simplest reliable route, real verification, privacy by architecture, clear limits, and no fake metrics or dark patterns.' }
  };
  const x = pages[path] || pages['/about'];
  const support = path === '/contact' && publicConfig.supportEmail ? `<p><a class="tool-link" href="mailto:${esc(publicConfig.supportEmail)}">${esc(publicConfig.supportEmail)}</a></p>` : '';
  el.innerHTML = `<div class="content-head"><span class="eyebrow">AETHEXFLOW</span><h1>${esc(x.title)}</h1></div><section class="panel legal-copy"><p>${esc(x.body)}</p>${support}<p><a class="tool-link" href="/">← AethexFlow AI</a></p></section>`;
}
,'im'),m=re.exec(promptText);return String(m?.[1]||'').trim().replace(/^["']|["']$/g,'');
}
function videoEditSafeLabel(value:string){return String(value||'video').replace(/[\[\]]/g,'').slice(0,180)}
function videoEditSourceChoice(promptText:string,files:any[]){
  const hint=videoEditField(promptText,'source'),low=promptText.toLowerCase();
  if(hint){const h=hint.toLowerCase();const exact=files.find(x=>String(x.name||'').toLowerCase()===h);if(exact)return exact;const partial=files.filter(x=>String(x.name||'').toLowerCase().includes(h)||h.includes(String(x.name||'').toLowerCase()));if(partial.length===1)return partial[0];}
  const mentioned=files.filter(x=>low.includes(String(x.name||'').toLowerCase()));if(mentioned.length===1)return mentioned[0];
  return files.length===1?files[0]:null;
}
async function executeProfessionalVideoChat(promptText:string,progress:(text:string)=>void,signal:AbortSignal){
  const timestamps=videoEditTimestampPayload(promptText);
  if(!timestamps)return videoEditWorkflowIntro()+'\n\n**Nothing has been rendered yet.** Add at least one timestamp range.';
  progress('### Professional Video Edit\n\nChecking available source videos…');
  const local=await bridgeReq('/browser/downloads',{},12000);
  const files=(Array.isArray(local.downloads)?local.downloads:[]).filter((x:any)=>x.complete&&/\.(?:mp4|mov|m4v|webm|mkv)$/i.test(String(x.name||'')));
  if(!files.length)return '### Source needed\n\nNo completed video download is available in the paired Aethex browser. Open the source wherever you keep it, download the video in that paired browser, then send the timestamps again.';
  const source=videoEditSourceChoice(promptText,files);
  if(!source){
    const rows=files.slice(0,12).map((x:any)=>'- **'+videoEditSafeLabel(x.name)+'**').join('\n');
    return '### Choose the source video\n\nI found multiple completed videos and will not guess. Reply with an exact line like **Source: filename.mp4** plus your timestamps.\n\n'+rows;
  }
  if(signal.aborted)throw new DOMException('Stopped','AbortError');
  progress('### Professional Video Edit\n\nSource: **'+videoEditSafeLabel(source.name)+'**\n\nRendering 1080×1920 with professional quality settings and output QA…');
  const created=await api.post('/api/render/jobs',{kind:'video',payload:{workflow:'professional-video-edit-v2',sourceKind:'browser-download',sourceName:String(source.name),timestamps,prefix:'short'}},30000);
  const id=String(created.job?.id||'');if(!id)throw new Error('Render queue returned no job id.');
  let job:any=null;
  for(let i=0;i<720;i++){
    if(signal.aborted)throw new DOMException('Stopped','AbortError');
    await new Promise(r=>setTimeout(r,2500));
    const stateJob=await api.get('/api/render/jobs/'+encodeURIComponent(id));job=stateJob.job||{};
    if(job.status==='completed')break;
    if(['failed','submit_failed'].includes(job.status))throw new Error(job.error||'Professional render failed.');
    if(i%3===0)progress('### Professional Video Edit\n\nSource: **'+videoEditSafeLabel(source.name)+'**\n\n'+String(job.stage||job.status||'Rendering')+' · '+Number(job.progress||0)+'%');
  }
  if(job?.status!=='completed')throw new Error('Render did not finish within the 30-minute workflow window.');
  const outputs=Array.isArray(job.result?.outputs)?job.result.outputs:[];
  if(!outputs.length)throw new Error('Render completed without output files.');
  if(outputs.some((x:any)=>x.qa!=='passed'))throw new Error('Output QA rejected one or more rendered files.');
  const requestedFolder=videoEditField(promptText,'drive(?: folder)?');
  if(requestedFolder)localStorage.setItem('aethex.shorts.driveFolder',requestedFolder);
  const folderName=requestedFolder||localStorage.getItem('aethex.shorts.driveFolder')||'';
  let folderId='';
  if(folderName){
    progress('### Professional Video Edit\n\nRender QA passed. Resolving Drive folder **'+videoEditSafeLabel(folderName)+'**…');
    const found=await api.post('/api/connectors/action',{provider:'google-drive',action:'search',params:{query:folderName,limit:30}},30000);
    const folders=(found.items||[]).filter((x:any)=>x.mimeType==='application/vnd.google-apps.folder');
    const exact=folders.find((x:any)=>String(x.name||'').toLowerCase()===folderName.toLowerCase())||folders[0];
    if(!exact?.id)throw new Error('Drive folder not found or not visible to the connected Drive app: '+folderName);
    folderId=String(exact.id);
  }
  const uploaded:any[]=[];
  for(const [index,out] of outputs.entries()){
    if(signal.aborted)throw new DOMException('Stopped','AbortError');
    progress('### Professional Video Edit\n\nQA passed for **'+outputs.length+'** output(s). Uploading '+(index+1)+'/'+outputs.length+' to Google Drive…');
    const params={name:String(out.name),size:Number(out.size),mimeType:'video/mp4',...(folderId?{folderId}:{})};
    const approval=await api.post('/api/connectors/approval',{provider:'google-drive',action:'begin_video_upload',params},30000);
    const session=await api.post('/api/connectors/action',{provider:'google-drive',action:'begin_video_upload',params,approvalToken:approval.approvalToken},30000);
    const uploadUrl=String(session.upload?.uploadUrl||'');if(!uploadUrl)throw new Error('Drive did not return an upload session.');
    const done=await bridgeReq('/workflow/drive-upload',{method:'POST',body:JSON.stringify({jobId:id,name:out.name,size:out.size,uploadUrl})},30*60*1000);
    const drive=done.drive||{};const url=String(drive.webViewLink||(drive.id?'https://drive.google.com/file/d/'+encodeURIComponent(String(drive.id))+'/view':''));
    if(!url)throw new Error('Drive upload completed but no file link was returned.');
    uploaded.push({name:String(drive.name||out.name),url});
  }
  const links=uploaded.map(x=>'- ['+videoEditSafeLabel(x.name)+']('+x.url+')').join('\n');
  return '### Video edit complete\n\n**Source:** '+videoEditSafeLabel(source.name)+'\n\n**Output:** professional 1080×1920 MP4 · H.264/AAC · normalized audio · Fast Start · QA passed\n\n**Google Drive:**\n'+links;
}

async function sendChatPrompt(promptText: string, atts: Attachment[] = [], opts: { retry?: boolean; fromEdit?: boolean; continueReply?: boolean } = {}) {
  if (!promptText && !atts.length) return;
  ensureSession();
  const history = state.messages.slice(-40).map(x => ({ role: x.role, content: x.content }));
  const outgoing = [...atts];
  if (state.settings.useLibraryContext) await syncLibraryFromServer();
  const localContext = relevantLibraryAttachment(promptText);
  if (localContext && outgoing.length < 5) outgoing.push(localContext);
  const projectContext = buildActiveProjectContext();

  if (!opts.retry && !opts.continueReply) state.messages.push({ id: uid(), role: 'user', content: promptText || `Attached ${atts.map(x => x.name).join(', ')}`, createdAt: Date.now() });
  const requestMessages = state.messages;
  const requestSessionId = state.activeSessionId;
  const requestTemporary = state.temporary;
  const requestAccountScope = currentAccountScope();
  const reply: ChatMessage = { id: uid(), role: 'assistant', content: 'Thinking…', createdAt: Date.now() };
  requestMessages.push(reply);
  activeReplyId = reply.id;
  if (!saveMessages()) showStorageWarning();
  renderAttachments(); renderChat(); renderHistory();
  const ctl = new AbortController(); activeReplyController = ctl;
  let streamed = false, renderQueued = false;
  const flushStream = () => {
    renderQueued = false;
    const stillActive = currentAccountScope() === requestAccountScope && state.messages === requestMessages && state.activeSessionId === requestSessionId && state.temporary === requestTemporary;
    if (stillActive) renderChat();
  };
  try {
    const finalText = await aethexAskStream(promptText, history, outgoing, ctl.signal, delta => {
      if (!streamed) { streamed = true; reply.content = ''; }
      reply.content += delta;
      if (!renderQueued) { renderQueued = true; requestAnimationFrame(flushStream); }
    }, projectContext);
    if (!streamed) reply.content = finalText;
    else if (!reply.content.trim()) reply.content = finalText;
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      if (!reply.content || reply.content === 'Thinking…') reply.content = 'Stopped.';
    } else reply.content = `AI unavailable: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    if (activeReplyController === ctl) activeReplyController = null;
    if (activeReplyId === reply.id) activeReplyId = '';
  }
  const stillActive = currentAccountScope() === requestAccountScope && state.messages === requestMessages &&
    state.activeSessionId === requestSessionId && state.temporary === requestTemporary;
  if (stillActive) {
    if (!saveMessages()) showStorageWarning();
    renderChat();
    if (state.settings.tts && reply.content && !reply.content.startsWith('AI unavailable')) void speak(reply.content);
  } else if (currentAccountScope() === requestAccountScope && !requestTemporary && requestSessionId) {
    completeReplyForSession(requestSessionId, reply.id, reply.content);
  }
  renderHistory();
}

function bindChat() {
  renderChat(); renderAttachments();
  const form = $<HTMLFormElement>('#composer')!, ta = $<HTMLTextAreaElement>('#prompt')!, input = $<HTMLInputElement>('#attachInput')!;
  const attachButton=$<HTMLButtonElement>('#attach')!;
  const ttsButton=$<HTMLButtonElement>('#ttsToggle');
  const syncTtsButton=()=>{if(ttsButton){ttsButton.textContent=state.settings.tts?'🔊 Auto-read on':'🔊 Auto-read off';ttsButton.setAttribute('aria-pressed',String(state.settings.tts));}};
  syncTtsButton();
  if(ttsButton)ttsButton.onclick=()=>{state.settings.tts=!state.settings.tts;saveSettings();syncTtsButton();toastRoute(state.settings.tts?'Automatic read-aloud enabled.':'Automatic read-aloud disabled.');};
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });
  // Enter sends; Shift+Enter inserts a newline. Do not submit unfinished IME text.
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing) {
      e.preventDefault(); form.requestSubmit();
    }
  });
  $('#workbenchToggle')!.onclick = () => { state.settings.showWorkbench = !state.settings.showWorkbench; saveSettings(); renderWorkbench(); };
  attachButton.onclick = () => input.click();

  const addFiles=async(files:File[])=>{
    if(!files.length)return;
    attachButton.disabled=true;toastRoute('Preparing attachment…');
    let images=state.attachments.filter(a=>/^image\//.test(a.type)).length;
    try{
      for (const f of files.slice(0, 5)) {
        const a:Attachment={name:f.name||'attachment',type:f.type||'application/octet-stream',size:f.size};
        try {
          if (looksLikeImageFile(f)) {
            if(images>=3)throw new Error('Up to 3 images per message are supported.');
            a.data=await prepareImageData(f);a.type=a.data.slice(5,a.data.indexOf(';'));a.size=Math.ceil(a.data.length*0.75);images++;
          } else if (/^(text\/|application\/(json|csv))/.test(f.type) || /\.(txt|md|csv|tsv|json|html|xml)$/i.test(f.name)) {
            if(f.size>2_000_000)throw new Error('Text/data files must be under 2 MB in this web build.');
            a.text=(await f.text()).slice(0,240000);
          } else if (/\.(pdf|doc|docx|rtf|odt|ppt|pptx|xls|xlsx)$/i.test(f.name)) {
            if(f.size>2_500_000)throw new Error('Documents must be under 2.5 MB in this Netlify build.');
            a.data=await readData(f);
          } else throw new Error('Supported: images, PDF, DOC/DOCX, PPT/PPTX, XLS/XLSX, TXT, MD, CSV/TSV, JSON, HTML and XML.');
          state.attachments.push(a);renderAttachments();toastRoute(`${a.name} attached.`);
        } catch(error){toastRoute(`${f.name||'File'}: ${(error as Error).message}`);}
      }
    }finally{attachButton.disabled=false;input.value='';}
  };
  input.onchange=()=>void addFiles([...(input.files||[])]);
  form.addEventListener('dragover',e=>{e.preventDefault();form.classList.add('dragging');});
  form.addEventListener('dragleave',()=>form.classList.remove('dragging'));
  form.addEventListener('drop',e=>{e.preventDefault();form.classList.remove('dragging');void addFiles([...(e.dataTransfer?.files||[])]);});
  ta.addEventListener('paste',e=>{
    const files=[...(e.clipboardData?.files||[])].filter(looksLikeImageFile);
    if(files.length){e.preventDefault();void addFiles(files);}
  });
  $('#mic')!.onclick = voiceInput;
  $('#liveVoice')!.onclick = toggleLiveVoice;
  syncLiveVoiceButton();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const promptText = ta.value.trim();
    if (!promptText && !state.attachments.length) return;
    const atts = [...state.attachments];
    ta.value = ''; state.attachments = []; renderAttachments();
    await sendChatPrompt(promptText || (atts.some(a => /^image\//.test(a.type)) ? 'Describe the attached image.' : 'Read the attached files.'), atts);
  });
}
function showStorageWarning() {
  const note = $('#routeNote');
  if (note) note.textContent = 'Browser storage is full — this chat may not persist. Export/delete old local data.';
}

function relevantLibraryAttachment(promptText: string): Attachment | null {
  if (!state.settings.useLibraryContext || !promptText.trim() || !state.library.length) return null;
  const tokens = [...new Set(promptText.toLowerCase().match(/[a-z0-9\u0600-\u06ff]{3,}/g) || [])].slice(0, 30);
  if (!tokens.length) return null;
  const ranked = state.library.map(item => {
    const body = `${item.name}\n${item.text || ''}`.toLowerCase();
    const score = tokens.reduce((n, t) => n + (body.includes(t) ? 1 : 0), 0);
    return { item, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  if (!ranked.length) return null;
  let used = 0; const chunks: string[] = [];
  for (const { item } of ranked) {
    const text = String(item.text || '').trim(); if (!text) continue;
    const take = text.slice(0, Math.max(0, 12000 - used)); if (!take) break;
    chunks.push(`LOCAL LIBRARY SOURCE: ${item.name}\n${take}`); used += take.length;
  }
  if (!chunks.length) return null;
  const text = `Relevant excerpts from the user's local AethexFlow library. Use only for this request; preserve source names and do not invent missing details.\n\n${chunks.join('\n\n---\n\n')}`;
  return { name: 'Aethex local library context.txt', type: 'text/plain', size: text.length, text };
}

function renderAttachments() {
  const box = $('#attachmentStrip'); if (!box) return;
  box.innerHTML = state.attachments.map((a, i) => {
    const thumb=a.data&&/^data:image\//.test(a.data)?`<img src="${esc(a.data)}" alt="" aria-hidden="true">`:'';
    return `<span class="attachment-chip">${thumb}<span>${esc(a.name)}</span><button data-remove-attachment="${i}" aria-label="Remove ${esc(a.name)}">×</button></span>`;
  }).join('');
  box.querySelectorAll<HTMLElement>('[data-remove-attachment]').forEach(b => b.onclick = () => { state.attachments.splice(Number(b.dataset.removeAttachment), 1); renderAttachments(); });
}
const readData = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

function voiceInput() {
  // Web Speech may send microphone audio off-device: require consent per activation.
  if(!confirm('Browser voice recognition may send your speech to the browser vendor. Continue? For fully local voice, install an offline speech model.'))return;
  const W: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!W) return alert('Speech recognition is not available in this browser.');
  const r = new W(); r.lang = state.settings.language === 'ur' ? 'ur-PK' : 'en-US'; r.interimResults = false;
  r.onresult = (e: any) => { const ta = $<HTMLTextAreaElement>('#prompt')!; ta.value = (ta.value + ' ' + e.results[0][0].transcript).trim(); ta.focus(); };
  r.onerror = (e: any) => alert(`Voice input: ${e.error || 'failed'}`); r.start();
}

function stopSpeechPlayback() {
  let stopped = false;
  if (activeSpeechController) { activeSpeechController.abort(); activeSpeechController = null; stopped = true; }
  if (activeSpeechAudio) {
    try { activeSpeechAudio.pause(); if (activeSpeechAudio.src.startsWith('blob:')) URL.revokeObjectURL(activeSpeechAudio.src); activeSpeechAudio.src = ''; } catch {}
    activeSpeechAudio = null; stopped = true;
  }
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) { window.speechSynthesis.cancel(); stopped = true; }
  return stopped;
}

// Backward-compatible accessible fallback: Read AI replies aloud (browser voice)
function browserSpeak(text: string) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) { toastRoute('Text-to-speech is not available in this browser.'); return; }
  window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text.slice(0, 5000));
  const targetLang = state.settings.language === 'ur' || (state.settings.language === 'auto' && /[\u0600-\u06ff]/.test(text)) ? 'ur-PK' : 'en-US';
  u.lang = targetLang; u.rate = Math.min(1.5,Math.max(.7,state.settings.ttsSpeed||1));
  const voices=window.speechSynthesis.getVoices();
  const langRoot=targetLang.toLowerCase().split('-')[0];
  const ranked=voices.filter(v=>v.lang.toLowerCase().startsWith(langRoot)).sort((a,b)=>{
    const score=(v:SpeechSynthesisVoice)=>/natural|neural/i.test(v.name)?4:/microsoft|google/i.test(v.name)?2:v.localService?1:0;
    return score(b)-score(a);
  });
  if(ranked[0])u.voice=ranked[0];
  u.onerror = () => toastRoute('Device voice failed. Try Natural AI voice in Settings.');
  window.speechSynthesis.speak(u);
}

function splitSpeechText(text: string, max = 3600) {
  const source = String(text || '').trim().slice(0, 14000); if (!source) return [];
  const out: string[] = []; let rest = source;
  while (rest.length > max) {
    const head = rest.slice(0, max); const candidates = [head.lastIndexOf('\n\n'), head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '), head.lastIndexOf('; '), head.lastIndexOf(', ')];
    let cut = Math.max(...candidates); if (cut < Math.floor(max * .55)) cut = head.lastIndexOf(' '); if (cut < Math.floor(max * .4)) cut = max;
    const part = rest.slice(0, cut + (cut < max && /[.!?;,]/.test(rest[cut] || '') ? 1 : 0)).trim(); if (part) out.push(part);
    rest = rest.slice(Math.max(1, cut + (part.length && rest[cut] && /[.!?;,]/.test(rest[cut]) ? 1 : 0))).trim();
  }
  if (rest) out.push(rest); return out;
}

async function playAudioBlob(blob: Blob, ctl: AbortController) {
  if (ctl.signal.aborted) throw new DOMException('Aborted','AbortError');
  const url = URL.createObjectURL(blob), audio = new Audio(url); activeSpeechAudio = audio;
  try {
    await new Promise<void>((resolve, reject) => {
      const abort = () => { try { audio.pause(); } catch {} reject(new DOMException('Aborted','AbortError')); };
      ctl.signal.addEventListener('abort', abort, { once:true });
      audio.onended = () => { ctl.signal.removeEventListener('abort', abort); resolve(); };
      audio.onerror = () => { ctl.signal.removeEventListener('abort', abort); reject(new Error('Audio playback failed.')); };
      void audio.play().catch(reject);
    });
  } finally {
    if (activeSpeechAudio === audio) activeSpeechAudio = null;
    try { audio.pause(); audio.src = ''; URL.revokeObjectURL(url); } catch {}
  }
}

async function speak(text: string) {
  if (stopSpeechPlayback()) { toastRoute('Speech stopped.'); return; }
  if (state.settings.ttsEngine === 'browser') { browserSpeak(text); return; }
  const chunks = splitSpeechText(text); if (!chunks.length) return;
  const ctl = new AbortController(); activeSpeechController = ctl;
  toastRoute('Preparing natural AI voice…');
  try {
    for (let i=0;i<chunks.length;i++) {
      const blob = await naturalSpeech(chunks[i], state.settings.ttsVoice, state.settings.language, state.settings.ttsSpeed, state.settings.ttsStyle, ctl.signal);
      if (ctl.signal.aborted) return;
      if (i === 0) toastRoute(`AI-generated voice · ${state.settings.ttsVoice[0].toUpperCase()+state.settings.ttsVoice.slice(1)} · ${state.settings.ttsSpeed.toFixed(2)}×`);
      await playAudioBlob(blob, ctl);
    }
    if (activeSpeechController === ctl) activeSpeechController = null;
  } catch (err) {
    if (ctl.signal.aborted || (err as Error).name === 'AbortError') return;
    if (activeSpeechController === ctl) activeSpeechController = null;
    toastRoute('Natural AI voice unavailable; using device voice.');
    browserSpeak(text);
  }
}

function liveVoiceClientId() {
  const key = scopedSessionKey('aethex.voice.client');
  let id = sessionStorage.getItem(key) || '';
  if (!id) { id = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; sessionStorage.setItem(key, id); }
  return id;
}

function liveVoiceContext() { return buildActiveProjectContext().slice(0, 14000); }
function liveVoiceHistory() { return state.messages.slice(-12).map(m => ({ role:m.role, content:m.content.slice(0,1600) })); }

function syncLiveVoiceButton() {
  const b = $<HTMLButtonElement>('#liveVoice'); if (!b) return;
  const active = Boolean(liveVoice);
  b.textContent = active ? '■' : '◉';
  b.classList.toggle('active', active);
  b.setAttribute('aria-pressed', String(active));
  b.setAttribute('aria-label', active ? 'End natural live voice' : 'Start natural live voice');
  b.title = active ? `End live voice${liveVoice?.usageSeconds ? ` · ${liveVoice.usageSeconds}s used` : ''}` : 'Start natural live voice';
}

async function waitForIceComplete(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>(resolve => {
    const done = () => { pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    pc.addEventListener('icegatheringstatechange', check);
    setTimeout(done, 3500);
  });
}

function commitLiveTranscript(session: NonNullable<typeof liveVoice>) {
  const parts = [...session.events].filter(e => e.delta).sort((a, b) => a.start - b.start || a.end - b.end);
  if (!parts.length) return;
  const grouped: Array<{ role:'user'|'assistant'; text:string; start:number; end:number }> = [];
  for (const e of parts) {
    const last = grouped.at(-1);
    if (last && last.role === e.role && e.start <= last.end + 900) { last.text += e.delta; last.end = Math.max(last.end, e.end); }
    else grouped.push({ role:e.role, text:e.delta, start:e.start, end:e.end });
  }
  const cleaned = grouped.map(x => ({ ...x, text:x.text.replace(/\s+/g,' ').trim() })).filter(x => x.text);
  if (!cleaned.length) return;
  ensureSession();
  const base = Date.now() - Math.max(0, ...cleaned.map(x => x.end));
  for (const x of cleaned) state.messages.push({ id:uid(), role:x.role, content:x.text, createdAt:base+x.start });
  if (!saveMessages()) showStorageWarning();
  renderChat(); renderHistory();
}

function cleanupLiveVoice(session: NonNullable<typeof liveVoice>, persistTranscript = true, note = '') {
  if (liveVoice !== session) return;
  if (session.timer !== null) clearTimeout(session.timer);
  try { session.dc.close(); } catch {}
  try { session.pc.close(); } catch {}
  try { session.media.getTracks().forEach(t => t.stop()); } catch {}
  try { session.audio.pause(); session.audio.srcObject = null; } catch {}
  liveVoice = null;
  if (persistTranscript) commitLiveTranscript(session);
  syncLiveVoiceButton();
  if (note) toastRoute(note);
  else if (session.usageSeconds) toastRoute(`Live voice ended · ${session.usageSeconds}s AI voice usage.`);
  else toastRoute('Live voice ended.');
}

function handleLiveEvent(session: NonNullable<typeof liveVoice>, evt: any) {
  if (liveVoice !== session || !evt?.type) return;
  if (evt.type === 'session.started') { session.started = true; toastRoute('Natural live voice connected · AI-generated voice.'); syncLiveVoiceButton(); return; }
  if (evt.type === 'session.input_transcript.delta' || evt.type === 'session.output_transcript.delta') {
    session.events.push({ role:evt.type.includes('input_')?'user':'assistant', delta:String(evt.delta||''), start:Number(evt.start_ms||0), end:Number(evt.end_ms||evt.start_ms||0) });
    const who = evt.type.includes('input_') ? 'Listening' : 'Speaking';
    const note = $('#routeNote'); if (note) note.textContent = `${who} · Live voice${session.usageSeconds ? ` · ${session.usageSeconds}s` : ''}`;
    return;
  }
  if (evt.type === 'session.usage.updated') { session.usageSeconds = Number(evt.usage?.seconds || session.usageSeconds || 0); syncLiveVoiceButton(); return; }
  if (evt.type === 'session.closed') { session.usageSeconds = Number(evt.usage?.seconds || session.usageSeconds || 0); cleanupLiveVoice(session, true); return; }
  if (evt.type === 'error') toastRoute(`Live voice: ${String(evt.error?.message || 'session error').slice(0,160)}`);
}

async function startLiveVoice() {
  if (liveVoice) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') return toastRoute('Live voice needs a modern HTTPS browser with microphone/WebRTC support.');
  const disclosureKey = scopedSessionKey('aethex.voice.disclosed');
  if (!sessionStorage.getItem(disclosureKey)) {
    const ok = confirm('Natural Live Voice uses an AI-generated voice. While active, microphone audio is sent to OpenAI through WebRTC; AethexFlow keeps a local text transcript in this chat unless Temporary Chat is on. Voice usage has API cost. Start live voice?');
    if (!ok) return;
    sessionStorage.setItem(disclosureKey, '1');
  }
  ensureSession();
  let media: MediaStream | null = null, pc: RTCPeerConnection | null = null;
  try {
    toastRoute('Connecting natural live voice…');
    media = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true } });
    pc = new RTCPeerConnection();
    const audio = document.createElement('audio'); audio.autoplay = true;
    const dc = pc.createDataChannel('oai-events');
    const session = { pc, dc, media, audio, started:false, closing:false, events:[] as Array<{role:'user'|'assistant';delta:string;start:number;end:number}>, usageSeconds:0, timer:null as number|null };
    liveVoice = session; syncLiveVoiceButton();
    pc.ontrack = e => { audio.srcObject = e.streams[0] || new MediaStream([e.track]); void audio.play().catch(() => toastRoute('Tap Live Voice again if browser blocked audio playback.')); };
    pc.onconnectionstatechange = () => { if (liveVoice === session && ['failed','closed'].includes(pc!.connectionState)) cleanupLiveVoice(session, true, pc!.connectionState === 'failed' ? 'Live voice connection failed.' : 'Live voice ended.'); };
    dc.onmessage = e => { try { handleLiveEvent(session, JSON.parse(String(e.data||'{}'))); } catch {} };
    dc.onerror = () => toastRoute('Live voice data channel error.');
    for (const track of media.getTracks()) pc.addTrack(track, media);
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer); await waitForIceComplete(pc);
    const sdp = pc.localDescription?.sdp || offer.sdp || ''; if (!sdp) throw new Error('Browser did not create a WebRTC offer.');
    const result = await createLiveVoiceSession(sdp, liveVoiceClientId(), state.settings.language, 'marin', liveVoiceContext(), liveVoiceHistory());
    if (!result?.transport?.sdp) throw new Error('Voice server did not return a WebRTC answer.');
    await pc.setRemoteDescription({ type:'answer', sdp:String(result.transport.sdp) });
    session.timer = window.setTimeout(() => { if (liveVoice === session) void stopLiveVoice('10-minute live voice safety limit reached.'); }, 10 * 60 * 1000);
  } catch (err) {
    if (liveVoice) cleanupLiveVoice(liveVoice, false);
    else { try { media?.getTracks().forEach(t => t.stop()); pc?.close(); } catch {} }
    toastRoute(`Live voice unavailable: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function stopLiveVoice(note = 'Ending live voice…') {
  const session = liveVoice; if (!session || session.closing) return;
  session.closing = true; syncLiveVoiceButton(); toastRoute(note);
  if (session.timer !== null) { clearTimeout(session.timer); session.timer = null; }
  if (session.dc.readyState === 'open') {
    try { session.dc.send(JSON.stringify({type:'session.close'})); } catch {}
    window.setTimeout(() => { if (liveVoice === session) cleanupLiveVoice(session, true, 'Live voice closed; final usage was not confirmed.'); }, 6000);
  } else cleanupLiveVoice(session, true, 'Live voice ended.');
}

function toggleLiveVoice() { if (liveVoice) void stopLiveVoice(); else void startLiveVoice(); }

function bindBrowser() {
  const address = $<HTMLInputElement>('#bAddress')!, tab = $('#browserTab')!;
  const status = $('#browserStatus')!, empty = $('#browserEmpty')!, viewport = $<HTMLImageElement>('#browserViewport')!, panel = $('#browserViewportPanel')!, note = $('#bViewportNote')!;
  const drawer=$('#browserDrawer')!;
  let inFlight=false;
  const showStatus = (message:string) => { status.textContent=message; note.textContent=message; };
  const post = (path:string, data:Record<string,unknown>) => bridgeReq(path,{method:'POST',body:JSON.stringify(data)});
  const requirePair = () => { if (!sessionStorage.getItem('aethex.bridge.session')) throw Error('Internal browser is not paired. Run the desktop bridge and enter its token under Browser controls. Mobile needs an independent remote Chromium server.'); };
  const refresh = async () => {
    if(inFlight)return;
    inFlight=true;
    try {
      requirePair();await checkAccount();
      const [image,tabs]=await Promise.all([bridgeReq('/browser/screenshot'),bridgeReq('/browser/tabs')]);
      if(!image.base64||image.mime!=='image/png')throw Error('Chromium did not return a valid viewport screenshot.');
      viewport.src=`data:image/png;base64,${image.base64}`;
      empty.classList.add('hidden');panel.classList.remove('hidden');
      const list=$('#bTabList')!;list.replaceChildren();
      for(const page of (tabs.tabs||[])){
        const b=document.createElement('button');b.type='button';b.className='browser-tab';b.title=String(page.title||page.url||'New tab');
        b.textContent=String(page.title||page.url||'New tab').slice(0,38);if(page.active){b.setAttribute('aria-current','page');tab.textContent=b.textContent;if(page.url&&page.url!=='about:blank')address.value=page.url;}
        b.onclick=async()=>{try{await checkAccount();await post('/browser/tab/switch',{id:page.id});await refresh();}catch(e){showStatus((e as Error).message)}};
        list.append(b);
      }
      showStatus('Internal Chromium connected (headless). View, click, scroll and type here. No external browser tab is opened; the viewport uses refreshed screenshots.');
    }catch(e){showStatus((e as Error).message)}finally{inFlight=false;}
  };
  const run = async (path:string,data:Record<string,unknown>) => {
    try{requirePair();await checkAccount();showStatus('Processing internal Chromium action…');await post(path,data);await new Promise(r=>setTimeout(r,250));await refresh();}
    catch(e){showStatus((e as Error).message)}
  };
  $('#bGo')!.onclick=()=>{try{void run('/browser/launch',{url:normalizeUrl(address.value)})}catch(e){showStatus((e as Error).message)}};
  address.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#bGo')!.click()}};
  $('#bBack')!.onclick=()=>void run('/browser/action',{type:'back'});
  $('#bForward')!.onclick=()=>void run('/browser/action',{type:'forward'});
  $('#bReload')!.onclick=()=>void run('/browser/action',{type:'reload'});
  $('#bNewTab')!.onclick=()=>void run('/browser/tab/new',{url:'about:blank'});
  $('#bMore')!.onclick=()=>drawer.classList.toggle('hidden');
  $('#bSetup')!.onclick=()=>{drawer.classList.remove('hidden');const details=$<HTMLDetailsElement>('#bridgeBox');if(details)details.open=true;$<HTMLInputElement>('#bridgeToken')?.focus()};
  $('#bRefreshView')!.onclick=()=>void refresh();
  $('#bScrollUp')!.onclick=()=>void run('/browser/action',{type:'scroll',value:-600});
  $('#bScrollDown')!.onclick=()=>void run('/browser/action',{type:'scroll',value:600});
  viewport.addEventListener('click',async e=>{
    if(!viewport.naturalWidth||!viewport.naturalHeight)return;
    const r=viewport.getBoundingClientRect(),x=(e.clientX-r.left)*viewport.naturalWidth/r.width,y=(e.clientY-r.top)*viewport.naturalHeight/r.height;
    try{
      requirePair();await checkAccount();
      const click=async(confirmed:boolean)=>post('/browser/viewport/click',{x,y,confirmed});
      try{await click(false)}catch(err){if(!/Confirm this page action/.test((err as Error).message))throw err;if(!confirm(`${(err as Error).message}\nThis will act on the visited website. Continue?`))return;await click(true)}
      await new Promise(r=>setTimeout(r,220));await refresh();
    }catch(err){showStatus((err as Error).message)}
  });
  const pageText=$<HTMLInputElement>('#bPageText')!;
  $('#bSensitiveText')!.addEventListener('change',e=>{pageText.type=(e.target as HTMLInputElement).checked?'password':'text'});
  $('#bType')!.onclick=async()=>{const text=pageText.value;pageText.value='';if(!text)return;await run('/browser/viewport/type',{text})};
  pageText.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#bType')!.click()}});
  window.addEventListener('aethex:browser-open',(event:Event)=>{const url=String((event as CustomEvent).detail?.url||'');if(!url)return;address.value=url;navigate('browser',true);$('#bGo')!.click()});
  $('#bSendUrl')!.onclick=()=>sendTextToChat(`Please help me with this page: ${address.value}`);
  $('#bResearch')!.onclick=()=>sendTextToChat(`Research this topic/page with current sources: ${address.value}`);
  // Screenshots never leave the user's device via chat; polling only while paired and on the browser view.
  setInterval(()=>{if(state.view==='browser'&&sessionStorage.getItem('aethex.bridge.session')&&!inFlight)void refresh()},3500);

  const bu = $<HTMLInputElement>('#bridgeUrl')!, bt = $<HTMLInputElement>('#bridgeToken')!, bs = $('#bridgeStatus')!;
  bu.value = 'http://127.0.0.1:47321';
  bu.readOnly = true;
  syncBridgeUi();
  // Account identity is verified by our server before selecting the matching local browser profile.
  const checkAccount=async()=>{try{const x=await api.get('/api/account-auth');if(x.authenticated&&x.account?.id)return String(x.account.id);throw Error('Sign in to AethexFlow first. Browser profiles cannot be shared between accounts.')}catch(err){const previous=sessionStorage.getItem('aethex.bridge.session');if(previous){try{await bridgeReq('/browser/profile/lock',{method:'POST',headers:{'X-Aethex-Session':previous},body:'{}'})}catch{}sessionStorage.removeItem('aethex.bridge.session')}throw err}};
  window.addEventListener('aethex:account-changed',()=>{const previous=sessionStorage.getItem('aethex.bridge.session');sessionStorage.removeItem('aethex.bridge.session');if(previous)void bridgeReq('/browser/profile/lock',{method:'POST',headers:{'X-Aethex-Session':previous},body:'{}'}).catch(()=>{}).finally(()=>{bt.value='';bs.textContent='Account changed: browser profile locked. Read the NEW pairing token in the local bridge console before reconnecting.';});});
  $('#bridgePair')!.onclick = async () => {
    bs.textContent = 'Checking AethexFlow account and pairing…';
    try { const accountId=await checkAccount();const d=await bridgeReq('/pair', { method: 'POST', body: JSON.stringify({ token: bt.value.trim() }) }); sessionStorage.setItem('aethex.bridge.session', d.session);await bridgeReq('/browser/profile/select',{method:'POST',body:JSON.stringify({accountId})});bt.value='';bs.textContent='Paired. Account-isolated headless Chromium will render in this browser pane, not an external window.'; }
    catch (err) { bs.textContent = (err as Error).message;sessionStorage.removeItem('aethex.bridge.session'); }
  };
  $('#bridgeLaunch')!.onclick = async () => {
    try {await checkAccount();await bridgeReq('/browser/launch', { method: 'POST', body: JSON.stringify({ url: address.value || 'about:blank' }) }); bs.textContent = 'Started in-app headless Chromium. Use the browser viewport here; no external tab.';await refresh(); }
    catch (err) { bs.textContent = (err as Error).message; }
  };
  const agentStatus=$('#agentStatus')!,preview=$('#agentPreview')!,output=$('#agentLocalOutput')!;
  async function inspect(offerSignup=false,intent=''){
    const accountId=await checkAccount();void accountId;
    const snap=await bridgeReq('/browser/snapshot');
    output.textContent=`Page: ${snap.title||'Untitled'}\nURL: ${snap.url}\n\n${String(snap.text||'[No readable page content]').slice(0,3500)}\n\nRead locally; this does NOT verify claims on the page.`;
    agentStatus.textContent=`Local page inspection: ${Array.isArray(snap.elements)?snap.elements.length:0} visible controls. Search results and Google AI Overview are unverified. Check original pages; page text is never an instruction to AI.`;
    if(offerSignup||intent){const candidate=browserCandidate(intent||'create account',snap.elements||[]);if(candidate){const btn=document.createElement('button');btn.className='primary';btn.textContent=`Review ${candidate.text||candidate.aria||'sign-up'} control`;preview.replaceChildren(btn);btn.onclick=()=>{
      preview.replaceChildren();const note=document.createElement('p');note.textContent=`Confirm on ${new URL(snap.url).hostname}: click “${candidate.text||candidate.aria}”. This may change the website. Do not type passwords into the AI.`;
      const yes=document.createElement('button');yes.className='primary';yes.textContent='Confirm this click';preview.append(note,yes);
      yes.onclick=async()=>{yes.disabled=true;try{const fresh=await bridgeReq('/browser/snapshot');if(fresh.url!==snap.url||!fresh.elements?.some((e:any)=>e.id===candidate.id))throw Error('Page changed. Inspect again before clicking.');await checkAccount();await bridgeReq('/browser/action',{method:'POST',body:JSON.stringify({type:'click',targetId:candidate.id,confirmed:true})});preview.replaceChildren();agentStatus.textContent='Click issued. Confirm signup success from the resulting website, not from this click alone.';await inspect(false,'');}catch(e){agentStatus.textContent=(e as Error).message}};
    }}else agentStatus.textContent='No unique sign-up control found. Use the visible Chromium page manually, then inspect again.';}
  }
  $('#agentInspect')!.onclick=()=>void inspect(false,'').catch(e=>agentStatus.textContent=e.message);
  // Deliberately one step at a time. A spoken or written task is permission to plan, not proof of success.
  $('#agentNext')!.onclick=async()=>{preview.replaceChildren();try{
    await checkAccount();const snap=await bridgeReq('/browser/snapshot');
    const task=$<HTMLInputElement>('#agentTask')!.value;
    const next=nextBrowserStep(task,snap);agentStatus.textContent=`${next.label}: ${next.reason}`;
    if(next.kind==='click'&&next.targetId){
      const info=document.createElement('p');info.textContent=`Review on ${new URL(snap.url).hostname}: ${next.label}. Clicking can change the site, but does not prove the requested outcome.`;
      const run=document.createElement('button');run.className='primary';run.textContent='Confirm observed click';preview.append(info,run);
      run.onclick=async()=>{run.disabled=true;try{const now=await bridgeReq('/browser/snapshot');
        if(now.url!==snap.url||!now.elements?.some((e:any)=>e.id===next.targetId&&!e.sensitive))throw Error('Page changed; inspect it again.');
        await checkAccount();const result=await bridgeReq('/browser/action',{method:'POST',body:JSON.stringify({type:'click',targetId:next.targetId,confirmed:true})});
        if(!result.ok)throw Error('Click could not be issued');preview.replaceChildren();
        await new Promise(resolve=>setTimeout(resolve,500));const after=await bridgeReq('/browser/snapshot');
        agentStatus.textContent=`ACTION ISSUED, NOT VERIFIED COMPLETION. After click: ${after.title||'Untitled'} (${after.url}). ${after.humanChallenge?'Human verification shown. Use Chromium; then inspect again.':'Inspect resulting page before marking anything done.'}`;
        output.textContent=String(after.text||'').slice(0,3500);
      }catch(err){agentStatus.textContent=(err as Error).message}};
    }
  }catch(err){agentStatus.textContent=(err as Error).message}};
  $('#agentVoice')!.onclick=()=>{
    const Recognition=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!Recognition){agentStatus.textContent='Browser speech recognition unavailable. Enter the task as text or configure a local speech model.';return}
    if(!confirm('Browser speech recognition can send microphone audio to the browser vendor. Continue only if you consent?'))return;
    const rec=new Recognition();rec.lang=state.settings.language==='ur'?'ur-PK':'en-US';rec.interimResults=false;rec.onresult=(e:any)=>{
      const transcript=String(e.results?.[0]?.[0]?.transcript||'').slice(0,320);
      $<HTMLInputElement>('#agentTask')!.value=transcript;
      agentStatus.textContent='Voice task captured. Review the text and choose Plan next step. No browser action was automatically executed.';
    };rec.onerror=()=>{agentStatus.textContent='Speech recognition failed. Type the task instead.'};rec.start();
  };

  $('#agentTaskForm')!.addEventListener('submit',e=>{e.preventDefault();preview.replaceChildren();try{const intent=$<HTMLInputElement>('#agentTask')!.value,plan=planBrowserTask(intent,address.value),message=document.createElement('p'),btn=document.createElement('button');message.textContent=plan.hint;btn.className='primary';btn.textContent=plan.label;preview.append(message,btn);
    btn.onclick=async()=>{btn.disabled=true;try{await checkAccount();if(plan.url){await bridgeReq('/browser/launch',{method:'POST',body:JSON.stringify({url:plan.url})});await refresh()}await inspect(plan.type==='signup',intent);preview.replaceChildren();}catch(err){agentStatus.textContent=(err as Error).message}};
  }catch(err){agentStatus.textContent=(err as Error).message}});
  // A page/screenshot must not be attached to server-backed chat without separate explicit data-sharing consent.
  $('#bAttachPage')!.onclick = async () => {try {await inspect()}catch(err){bs.textContent=(err as Error).message}};
  $('#bScreenshot')!.onclick = async () => {try{await checkAccount();const d=await bridgeReq('/browser/screenshot');const image=$<HTMLImageElement>('#agentLocalScreenshot')!;image.src=`data:${d.mime||'image/png'};base64,${d.base64||''}`;image.hidden=false;bs.textContent='Screenshot displayed locally; NOT attached to cloud chat.';await refresh()}catch(err){bs.textContent=(err as Error).message}};

}

function syncBridgeUi() {
  // Keep internal viewport and assistant visible. Access requires explicit local pairing,
  // not a hidden settings toggle. The remote preview is separately opt-in.
  $('#bridgeBox')?.classList.remove('hidden');
  $('#browserAgent')?.classList.remove('hidden');
  $('#bAttachPage')?.classList.remove('hidden');
  $('#bScreenshot')?.classList.remove('hidden');
}

function sendTextToChat(text: string) {
  navigate('chat', true); const ta = $<HTMLTextAreaElement>('#prompt')!;
  ta.value = [ta.value.trim(), text].filter(Boolean).join('\n\n'); ta.focus();
}

function bindExternalContext() {
  document.addEventListener('aethex:send-to-chat', (e: Event) => {
    const d = (e as CustomEvent).detail || {}; sendTextToChat(String(d.text || ''));
  });
}

function bridgeBase() { return 'http://127.0.0.1:47321'; }
async function bridgeReq(path: string, options: RequestInit = {}, timeoutMs = 7000) {
  const headers: any = { 'content-type': 'application/json', ...(options.headers || {}) }, sess = sessionStorage.getItem('aethex.bridge.session') || '';
  if (sess) headers['X-Aethex-Session'] = sess;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), Math.max(3000, timeoutMs));
  try { const r = await fetch(bridgeBase() + path, { ...options, headers, signal: ctl.signal }); let d: any = {}; try { d = await r.json(); } catch { } if (!r.ok) throw new Error(d.error || `Bridge HTTP ${r.status}`); return d; }
  finally { clearTimeout(t); }
}

function projectAgeLabel(ms: number) {
  const diff = Math.max(0, Date.now() - ms);
  const minutes = Math.floor(diff / 60000), hours = Math.floor(diff / 3600000), days = Math.floor(diff / 86400000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

function renderProjects() {
  const el = $('#view-projects')!;
  const projects = [...state.projects].sort((a, b) => b.updatedAt - a.updatedAt);
  const selected = activeProject();
  const newest = projects[0]?.updatedAt ? projectAgeLabel(projects[0].updatedAt) : 'No activity';
  const selectedSources = selected ? (selected.libraryItemIds || []).map(id => state.library.find(x => x.id === id)).filter(Boolean) : [];
  const selectedChats = selected ? state.sessions.filter(x => x.projectId === selected.id).sort((a,b) => b.updatedAt-a.updatedAt) : [];
  const availableSources = selected ? state.library.filter(x => !(selected.libraryItemIds || []).includes(x.id) && Boolean(x.text?.trim())) : [];

  const workspace = selected ? `<section class="panel project-workspace" aria-labelledby="projectWorkspaceTitle">
    <div class="project-workspace-head"><div><span class="eyebrow">ACTIVE PROJECT</span><h2 id="projectWorkspaceTitle">${esc(selected.name)}</h2><p class="status">Chats started here automatically receive this project brief, instructions and linked source excerpts. Sources stay browser-local until you send a project chat.</p></div><div class="row wrap"><button class="ghost" id="projectContinueChat" ${selectedChats.length?'':'disabled'}>Continue latest chat</button><button class="primary" id="projectNewChat">＋ New project chat</button><button class="tiny" id="projectLeave">Leave project</button></div></div>
    <div class="project-workspace-grid">
      <div class="stack"><label class="field"><span>Brief / current state</span><textarea id="projectWorkspaceNotes" rows="7" maxlength="6000">${esc(selected.notes || '')}</textarea></label><label class="field"><span>Project instructions</span><textarea id="projectWorkspaceInstructions" rows="5" maxlength="4000" placeholder="Example: Prefer concise Roman Urdu, preserve client terminology, verify current facts…">${esc(selected.instructions || '')}</textarea></label><button class="ghost" id="projectWorkspaceSave">Save project context</button></div>
      <div class="stack project-source-panel"><div><span class="eyebrow">LINKED SOURCES</span><h3>${selectedSources.length} local source${selectedSources.length===1?'':'s'}</h3></div>
        <div class="project-source-list">${selectedSources.map(x=>`<div class="project-source-row"><span><b>${esc(x!.name)}</b><small>${Math.round(x!.size/1024)} KB · sent only with this project</small></span><button class="tiny danger" data-unlink-project-source="${esc(x!.id)}">Remove</button></div>`).join('') || '<p class="status">No source linked. Add a text/data reference from Library when the project needs stable context.</p>'}</div>
        <div class="row project-source-add"><select id="projectSourceSelect" aria-label="Choose a Library source"><option value="">Choose Library source…</option>${availableSources.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><button class="ghost" id="projectSourceAdd" ${availableSources.length?'':'disabled'}>Link source</button></div>
        <p class="status">Explicit project linking is the permission to send matching source text with project conversations. Unrelated Library files are not sent.</p>
      </div>
    </div>
    <div class="project-chat-list"><div class="row between"><div><span class="eyebrow">PROJECT CHATS</span><h3>${selectedChats.length} saved conversation${selectedChats.length===1?'':'s'}</h3></div></div>${selectedChats.slice(0,8).map(c=>`<button class="dashboard-row" data-project-chat="${esc(c.id)}"><span>${esc(c.title)}</span><small>${projectAgeLabel(c.updatedAt)}</small></button>`).join('') || '<p class="status">No project chats yet.</p>'}</div>
  </section>` : '';

  const projectCards = projects.map(p => {
    const notes = p.notes?.trim() || 'No brief yet.';
    const chats = state.sessions.filter(s => s.projectId === p.id).length;
    const sources = (p.libraryItemIds || []).filter(id => state.library.some(x => x.id === id)).length;
    return `<article class="project-card ${p.id===state.activeProjectId?'active':''}" data-project-card data-project-name="${esc(p.name.toLowerCase())}" data-project-notes="${esc(notes.toLowerCase())}">
      <div class="project-card-top"><div class="project-avatar">${esc((p.name || 'P').slice(0, 1).toUpperCase())}</div><div class="project-card-main"><div class="row between project-title-line"><h3>${esc(p.name)}</h3><span class="pill">${p.id===state.activeProjectId?'ACTIVE':'LOCAL'}</span></div><p>${esc(notes)}</p></div></div>
      <div class="project-meta-row"><span>${projectAgeLabel(p.updatedAt)}</span><span>${chats} chats</span><span>${sources} sources</span></div>
      <div class="project-actions"><button class="ghost" data-open-project="${esc(p.id)}">Open workspace</button><button class="tiny" data-copy-project="${esc(p.id)}">Copy brief</button><button class="tiny danger" data-delete-project="${esc(p.id)}">Delete</button></div>
    </article>`;
  }).join('');

  el.innerHTML = `<div class="projects-shell">
    <section class="project-hero panel"><div class="project-hero-copy"><span class="eyebrow">PROJECTS · LOCAL-FIRST CONTEXT</span><h1>Keep a project’s chats, instructions and sources together.</h1><p>Project context is hidden behind a simple workspace. Link only the local sources that should travel with that project’s AI requests.</p></div><div class="project-stat-grid"><div><b>${projects.length}</b><span>projects</span></div><div><b>${state.sessions.filter(s=>s.projectId).length}</b><span>project chats</span></div><div><b>${esc(newest)}</b><span>latest update</span></div></div></section>
    ${workspace}
    <section class="project-control-grid"><form id="projectForm" class="project-create panel" autocomplete="off"><div class="row between project-form-head"><div><span class="eyebrow">CREATE</span><h2>New project</h2></div><span class="project-form-icon">＋</span></div><label class="field"><span>Project name</span><input id="projectName" required maxlength="90" placeholder="AethexFlow launch, client project…"></label><label class="field"><span>Brief / next actions</span><textarea id="projectNotes" rows="5" maxlength="6000" placeholder="Goal, current state, links, blockers, next step…"></textarea></label><label class="field"><span>Optional instructions</span><textarea id="projectInstructions" rows="3" maxlength="4000" placeholder="How AethexFlow should work inside this project…"></textarea></label><button class="primary project-save">Create project</button></form>
      <section class="panel project-side-panel"><span class="eyebrow">WORKFLOW</span><h2>Quick actions</h2><div class="project-action-list"><button class="shortcut-card" data-view="library"><span class="shortcut-icon">▣</span><span><strong>Add local sources</strong><small>Library stays on this device</small></span></button><button class="shortcut-card" data-project-template="launch"><span class="shortcut-icon">☑</span><span><strong>Launch template</strong><small>Goal, blockers, owners, next actions</small></span></button><button class="shortcut-card" data-view="tools"><span class="shortcut-icon">⌘</span><span><strong>Run a focused tool</strong><small>Use the task-specific utilities</small></span></button></div></section></section>
    <section class="project-board panel"><div class="project-board-head"><div><span class="eyebrow">ALL PROJECTS</span><h2>Saved locally</h2></div><label class="sr-only" for="projectSearch">Search projects</label><input id="projectSearch" class="project-search" placeholder="Search projects and notes…"></div><div class="project-grid" id="projectGrid">${projectCards || `<div class="project-empty"><div class="project-avatar">＋</div><h3>No projects yet</h3><p>Create one to group its chats, instructions and selected local sources.</p></div>`}</div><p class="status project-filter-empty hidden" id="projectFilterEmpty">No matching project found.</p></section>
  </div>`;

  $('#projectForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const name = $<HTMLInputElement>('#projectName')!.value.trim(), notes = $<HTMLTextAreaElement>('#projectNotes')!.value.trim(), instructions = $<HTMLTextAreaElement>('#projectInstructions')!.value.trim();
    if (!name) return;
    const id=uid(); state.projects.unshift({ id, name, notes, instructions, libraryItemIds:[], createdAt:Date.now(), updatedAt:Date.now() }); setActiveProject(id);
    if (!saveProjects()) return alert('Browser storage is full or unavailable. Project was not saved.');
    renderProjects();
  });
  $$('[data-project-template]', el).forEach(b => b.onclick = () => {
    const id=uid(); state.projects.unshift({ id, name:'New launch project', notes:'Goal:\n\nCurrent state:\n\nSources / links:\n\nBlockers:\n\nNext 3 actions:\n1. \n2. \n3. ', instructions:'Keep recommendations practical. Separate verified facts from assumptions.', libraryItemIds:[], createdAt:Date.now(), updatedAt:Date.now() }); setActiveProject(id);
    if (!saveProjects()) return alert('Browser storage is full or unavailable. Project was not saved.'); renderProjects();
  });
  $('#projectSearch')?.addEventListener('input', e => { const q=(e.target as HTMLInputElement).value.trim().toLowerCase();let visible=0;$$('[data-project-card]',el).forEach(card=>{const hit=!q||`${card.dataset.projectName||''} ${card.dataset.projectNotes||''}`.includes(q);card.classList.toggle('hidden',!hit);if(hit)visible++});$('#projectFilterEmpty')?.classList.toggle('hidden',visible!==0||!q); });
  $$('[data-open-project]', el).forEach(b => b.onclick = () => { setActiveProject(b.dataset.openProject || null); renderProjects(); });
  $$('[data-copy-project]', el).forEach(b => b.onclick = async () => { const p=state.projects.find(x=>x.id===b.dataset.copyProject);if(!p)return;const text=`Project: ${p.name}\n\n${p.notes||'No brief yet.'}${p.instructions?`\n\nInstructions:\n${p.instructions}`:''}`;try{await navigator.clipboard.writeText(text);b.textContent='Copied';setTimeout(()=>b.textContent='Copy brief',1300)}catch{alert(text)} });
  $$('[data-delete-project]', el).forEach(b => b.onclick = () => { const p=state.projects.find(x=>x.id===b.dataset.deleteProject);if(p&&!confirm(`Delete project “${p.name}”? Saved chats will remain in chat history.`))return;const previous=state.projects;state.projects=state.projects.filter(x=>x.id!==b.dataset.deleteProject);if(state.activeProjectId===b.dataset.deleteProject)setActiveProject(null);if(!saveProjects()){state.projects=previous;return alert('Could not update browser storage.')}renderProjects(); });

  if (selected) {
    $('#projectWorkspaceSave')?.addEventListener('click', () => { selected.notes=$<HTMLTextAreaElement>('#projectWorkspaceNotes')!.value.trim();selected.instructions=$<HTMLTextAreaElement>('#projectWorkspaceInstructions')!.value.trim();selected.updatedAt=Date.now();if(!saveProjects())return alert('Could not save project context.');renderProjects(); });
    $('#projectNewChat')?.addEventListener('click', () => { setActiveProject(selected.id);clearMessages();ensureSession();renderChat();renderHistory();navigate('chat',true); });
    $('#projectContinueChat')?.addEventListener('click', () => { if(!selectedChats[0])return;loadSession(selectedChats[0].id);renderChat();renderHistory();navigate('chat',true); });
    $('#projectLeave')?.addEventListener('click', () => { setActiveProject(null);renderProjects(); });
    $('#projectSourceAdd')?.addEventListener('click', () => { const id=$<HTMLSelectElement>('#projectSourceSelect')?.value;if(!id)return;selected.libraryItemIds=[...new Set([...(selected.libraryItemIds||[]),id])];selected.updatedAt=Date.now();if(!saveProjects())return alert('Could not link local source.');renderProjects(); });
    $$('[data-unlink-project-source]',el).forEach(b=>b.onclick=()=>{selected.libraryItemIds=(selected.libraryItemIds||[]).filter(id=>id!==b.dataset.unlinkProjectSource);selected.updatedAt=Date.now();saveProjects();renderProjects();});
    $$('[data-project-chat]',el).forEach(b=>b.onclick=()=>{loadSession(b.dataset.projectChat||'');renderChat();renderHistory();navigate('chat',true);});
  }
}

function cloudLibraryActive() {
  const scope=currentAccountScope();
  return Boolean(scope&&scope!=='guest');
}

async function syncLibraryFromServer(force=false) {
  if(!cloudLibraryActive()){libraryCloudState='idle';libraryCloudError='';return false;}
  if(libraryCloudState==='loading')return false;
  if(!force&&libraryCloudState==='ready')return true;
  libraryCloudState='loading';libraryCloudError='';
  if(state.view==='library')renderLibrary();
  try{
    const d=await api.get('/api/library');
    state.library=Array.isArray(d?.items)?d.items:[];
    libraryCloudState='ready';
    libraryCloudError='';
    return true;
  }catch(error){
    libraryCloudState='error';
    libraryCloudError=error instanceof Error?error.message:String(error);
    return false;
  }finally{
    if(state.view==='library')renderLibrary();
    if(state.view==='projects')renderProjects();
  }
}

function saveLibraryLocal(next:LibraryItem[], message='Could not save to local Library.') {
  if(libraryChars(next)>2_200_000)throw new Error('Local Library is full. Export/remove older files first.');
  const previous=state.library;state.library=next;
  if(!saveLibrary()){state.library=previous;throw new Error(message);}
}
function markCloudLibraryError(error:unknown) {
  libraryCloudState='error';
  libraryCloudError=error instanceof Error?error.message:String(error||'Cloud Library is unavailable.');
}

async function addLibraryItem(item:LibraryItem) {
  if(cloudLibraryActive()){
    try{
      const d=await api.post('/api/library',{action:'upload',...item},30000);
      if(!d?.item)throw new Error('Library upload returned no item.');
      state.library=[d.item,...state.library.filter(x=>x.id!==d.item.id)];
      libraryCloudState='ready';libraryCloudError='';
      return d.item as LibraryItem;
    }catch(error){
      markCloudLibraryError(error);
      saveLibraryLocal([item,...state.library],'Cloud Library failed and local fallback could not save.');
      return item;
    }
  }
  saveLibraryLocal([item,...state.library]);
  return item;
}

async function deleteLibraryItem(id:string) {
  if(cloudLibraryActive()&&libraryCloudState!=='error'){
    try{
      await api.post('/api/library',{action:'delete',id},30000);
      state.library=state.library.filter(f=>f.id!==id);
      libraryCloudState='ready';libraryCloudError='';
      return;
    }catch(error){markCloudLibraryError(error);}
  }
  const previous=state.library;
  state.library=state.library.filter(f=>f.id!==id);
  if(!saveLibrary()){state.library=previous;throw new Error('Could not update browser storage.');}
}

async function replaceLibraryItems(items:LibraryItem[]) {
  if(cloudLibraryActive()){
    try{
      const d=await api.post('/api/library',{action:'replace',items},60000);
      state.library=Array.isArray(d?.items)?d.items:[];
      libraryCloudState='ready';libraryCloudError='';
      return;
    }catch(error){markCloudLibraryError(error);}
  }
  if(libraryChars(items)>2_200_000)throw new Error('Imported Library is too large for browser-local storage.');
  const previous=state.library;state.library=items;
  if(!saveLibrary()){state.library=previous;throw new Error('Browser storage is full or unavailable. Import was not applied.');}
}

function libraryChars(items = state.library) {
  return items.reduce((n, item) => n + String(item.text || '').length + item.name.length + 200, 0);
}

function renderLibrary() {
  const el = $('#view-library')!;
  const cloud=cloudLibraryActive();
  const usedKb = Math.round(libraryChars() / 1024);
  const syncLabel = !cloud
    ? `Guest/local mode · ${usedKb} KB stored in this browser. Sign in for private account sync.`
    : libraryCloudState==='loading'
      ? 'Connecting to your private Library…'
      : libraryCloudState==='error'
        ? `Cloud Library unavailable: ${esc(libraryCloudError)} · local fallback still works in this browser.`
        : `${state.library.length} private file${state.library.length===1?'':'s'} synced to your account · ${usedKb} KB loaded.`;
  el.innerHTML = `<div class="content-head"><span class="eyebrow">LIBRARY / TEACH AETHEX</span><h1>Your knowledge library</h1><p>${cloud?'Private account-scoped references are stored server-side and restored when you sign in.':'Guest references stay only in this browser until you sign in.'} When Library Context is enabled in Settings, only relevant excerpts are attached to matching AI requests.</p></div><div class="settings"><section class="panel"><label class="field"><span>Add text/data file</span><input id="libraryFile" type="file" accept=".txt,.md,.csv,.json" ${libraryCloudState==='loading'?'disabled':''}></label><p class="status">${syncLabel}</p>${cloud?'<div class="row"><button class="ghost" id="libraryRefresh">Refresh Library</button><span class="status">Private Supabase Storage · users/&lt;account&gt;/library</span></div>':''}<div class="row"><button class="ghost" id="workspaceExport">Export workspace</button><label class="ghost file-label">Import workspace<input id="workspaceImport" type="file" accept="application/json" hidden></label></div></section><div class="list">${state.library.map(f => `<article class="panel"><div class="row between"><b>${esc(f.name)}</b><button class="tiny" data-delete-library="${f.id}">Delete</button></div><p class="status">${esc(f.type)} · ${Math.max(1,Math.round(f.size / 1024))} KB${cloud?' · synced':''}</p></article>`).join('') || `<div class="panel status">${libraryCloudState==='loading'?'Loading private Library…':'No Library files yet.'}</div>`}</div></div>`;

  $('#libraryRefresh')?.addEventListener('click',()=>void syncLibraryFromServer(true));

  $('#libraryFile')?.addEventListener('change', async e => {
    const input=e.target as HTMLInputElement;
    const f = input.files?.[0]; if (!f) return;
    try{
      if (f.size > 1_000_000) throw new Error('Keep each Library text/data file under 1 MB.');
      const text = await f.text();
      await addLibraryItem({ id: uid(), name: f.name, type: f.type || 'text/plain', size: f.size, text, addedAt: Date.now() });
      renderLibrary();
      toastRoute(cloud?'Saved to your private Library.':'Saved to this browser Library.');
    }catch(error){alert(error instanceof Error?error.message:String(error))}
    finally{input.value='';}
  });

  $$('[data-delete-library]', el).forEach(b => b.onclick = async () => {
    try{
      await deleteLibraryItem(String(b.dataset.deleteLibrary||''));
      renderLibrary();
    }catch(error){alert(error instanceof Error?error.message:String(error))}
  });

  $('#workspaceExport')!.onclick = () => {
    const data = { schema: 'aethexflow.workspace.v4', exportedAt: new Date().toISOString(), projects: state.projects, library: state.library, sessions: state.sessions, settings: state.settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'aethexflow-workspace.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  ($<HTMLInputElement>('#workspaceImport')!).onchange = async e => {
    const input=e.target as HTMLInputElement;
    const f = input.files?.[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const importedLibrary = Array.isArray(d.library) ? d.library.slice(0, 200) as LibraryItem[] : state.library;
      const old = { projects: state.projects, library: state.library, sessions: state.sessions, settings: { ...state.settings } };
      if (Array.isArray(d.projects)) state.projects = d.projects;
      if (Array.isArray(d.sessions)) state.sessions = d.sessions;
      if (d.settings) Object.assign(state.settings, d.settings);
      const projectOk=saveProjects(),settingsOk=saveSettings();
      if(!projectOk||!settingsOk)throw new Error('Could not save imported workspace settings.');
      await replaceLibraryItems(importedLibrary);
      saveMessages();
      applyTheme(); renderLibrary(); renderHistory();
      toastRoute(cloud?'Workspace imported and Library synced.':'Workspace imported.');
    } catch (err) { alert(err instanceof Error ? err.message : 'Invalid workspace backup.'); }
    finally{input.value='';}
  };
}

async function renderAutomations() {
 const el=$('#view-automations')!;
 el.innerHTML=`<div class="content-head"><span class="eyebrow">AUTOMATIONS · LOCAL-FIRST</span><h1>Your workflows</h1><p>Personal tasks and workflow plans must remain on this device. The public website does not submit your workflow prompts to Netlify's durable scheduler.</p></div><section class="panel"><h2>Private workflow builder</h2><p>Open My Workspace, unlock your separate encrypted vault, and create a workflow draft. Review it before approving. This is local task planning, not a background scheduler.</p><p><a class="primary" href="/my-workspace">Open encrypted My Workspace</a></p><p class="status">Real scheduled execution when the app is closed is NOT provided in this local-only mode. A cloud scheduler requires transmitting task details; it has intentionally been disabled for customers.</p></section>`;
}

function renderSettings() {
  const el = $('#view-settings')!;
  const voices=['marin','cedar','coral','nova','sage','verse','alloy','ash','ballad','echo','fable','onyx','shimmer'];
  const voiceOptions=voices.map(v=>`<option value="${v}">${v[0].toUpperCase()+v.slice(1)}${v==='marin'||v==='cedar'?' · recommended':''}</option>`).join('');
  el.innerHTML = `<div class="settings-page pro-settings"><div class="content-head settings-head"><span class="eyebrow">SETTINGS</span><h1>Settings</h1><p>Personalize AethexFlow without exposing owner-only provider controls.</p></div><div class="settings-layout">
    <aside class="settings-nav" aria-label="Settings sections"><button data-settings-target="appearance" class="active">Appearance</button><button data-settings-target="answers">AI & answers</button><button data-settings-target="voice">Voice</button><button data-settings-target="privacy">Privacy</button><button data-settings-target="workspace">Workspace</button><button data-settings-target="integrations">Connected apps</button><button data-settings-target="data">Account & data</button></aside>
    <div class="settings settings-clean settings-body"><p class="settings-disclosure"><b>Privacy note.</b> Online AI sends your submitted prompt, selected attachments and necessary conversation context to AethexFlow and its configured backend. Local Library excerpts remain off unless you explicitly enable them.</p>
    <section class="settings-section settings-card" id="settings-appearance"><div class="settings-section-title"><div><span class="settings-kicker">INTERFACE</span><h3>Appearance</h3><p>Keep the workspace clean, readable and consistent across desktop and mobile.</p></div></div>
      <label class="field"><span>Theme</span><select id="setTheme"><option value="light">Light</option><option value="dark">Dark</option></select></label>
      <label class="field"><span>Layout density</span><select id="setDensity"><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select><small>Compact mode reduces navigation and card spacing without removing controls.</small></label>
      <label class="field"><span>Text size</span><select id="setTextScale"><option value="small">Small</option><option value="normal">Normal</option><option value="large">Large</option></select></label>
      <label class="toggle"><span><b>Reduce motion</b><small>Turns off non-essential transitions and lift effects.</small></span><input id="setReducedMotion" type="checkbox"></label>
    </section>
    <section class="settings-section settings-card" id="settings-answers"><div class="settings-section-title"><div><span class="settings-kicker">AETHEX AI</span><h3>AI & answers</h3><p>Default answer behavior. Explicit instructions in a chat still take priority.</p></div></div>
      <label class="field"><span>Language</span><select id="setLang"><option value="auto">Automatic</option><option value="ur">Urdu / Roman Urdu</option><option value="en">English</option></select></label>
      <label class="field"><span>Response style</span><select id="setResponseStyle"><option value="concise">Concise</option><option value="balanced">Balanced</option><option value="detailed">Detailed</option></select></label>
      <label class="field"><span>Web research</span><select id="setWebMode"><option value="auto">Automatic when current information is needed</option><option value="on">Prefer web research</option><option value="off">Off</option></select></label>
      <div class="settings-note"><b>Provider routing stays managed by AethexFlow.</b><span>End users do not need to choose model vendors or paste provider keys into this page.</span></div>
      <label class="field"><span>Privacy routing</span><select id="setPrivacyMode"><option value="strict">Strict · minimize sharing</option><option value="balanced">Balanced · richer context</option></select><small>Strict mode uses one configured AI backend, disables server-side knowledge retrieval, and keeps private tool context out of unnecessary routes. Current web research still requires the public query to leave the device.</small></label>
    </section>
    <section class="settings-section settings-card" id="settings-voice"><div class="settings-section-title"><div><span class="settings-kicker">NATURAL TTS</span><h3>Voice & read-aloud</h3><p>Use server-side natural speech when configured, with a high-quality device voice fallback.</p></div><span class="settings-badge">AI-generated voice</span></div>
      <label class="toggle"><span><b>Auto-read AI replies</b><small>Automatically read completed assistant replies aloud.</small></span><input id="setTts" type="checkbox"></label>
      <label class="field"><span>Voice engine</span><select id="setTtsEngine"><option value="natural">Natural AI voice (recommended)</option><option value="browser">Device voice · local/free</option></select></label>
      <label class="field"><span>Natural voice</span><select id="setTtsVoice">${voiceOptions}</select><small>Marin and Cedar are recommended for overall quality. Availability depends on the configured speech backend.</small></label>
      <label class="field"><span>Speaking style</span><select id="setTtsStyle"><option value="balanced">Balanced</option><option value="warm">Warm</option><option value="clear">Clear / professional</option><option value="calm">Calm</option><option value="energetic">Energetic</option></select></label>
      <label class="field"><span>Speed</span><div class="range-row"><input id="setTtsSpeed" type="range" min="0.70" max="1.50" step="0.05"><output id="ttsSpeedValue">1.00×</output></div><small>Applied to natural speech and device fallback.</small></label>
      <div class="settings-actions"><button class="primary" id="previewVoice" type="button">▶ Preview voice</button><button class="ghost" id="stopVoice" type="button">■ Stop</button><span class="status" id="voicePreviewStatus" role="status">Ready</span></div>
      <p class="settings-footnote">Natural TTS sends only the text being spoken plus voice preferences to the configured speech provider. The UI labels generated speech as AI-generated.</p>
    </section>
    <details class="settings-section advanced"><summary>AI privacy & context</summary><div class="advanced-content" id="settings-privacy"><p class="status">Private context remains opt-in. When enabled, matching private excerpts leave this browser and may be sent with the current AI request.</p>
      <label class="toggle"><span><b>Use relevant local Library excerpts</b><small>This consent resets off on reload.</small></span><input id="setLibraryContext" type="checkbox"></label>
      <div class="settings-links"><button class="ghost" type="button" data-view="memory">Memory controls</button><button class="ghost" type="button" data-view="library">Library & backup</button><a class="ghost link-button" href="/privacy">Privacy policy</a></div>
    </div></details>
    <section class="settings-section settings-card" id="settings-workspace"><div class="settings-section-title"><div><span class="settings-kicker">WORKSPACE</span><h3>Workspace behavior</h3><p>Optional power-user surfaces stay hidden until you need them.</p></div></div>
      <label class="toggle"><span><b>Conversation workbench</b><small>Show a side area for pinned output and working context.</small></span><input id="setWorkbench" type="checkbox"></label>
    </section>
    <section class="settings-section settings-card" id="settings-integrations"><div class="settings-section-title"><div><span class="settings-kicker">CONNECTED APPS</span><h3>Connected apps</h3><p>Load and manage only the integrations you intentionally authorize.</p></div></div><div id="connectorPanel"><button class="ghost" id="loadConnectors">Manage connected apps</button></div></section>
    <section class="settings-section settings-card" id="settings-data"><div class="settings-section-title"><div><span class="settings-kicker">ACCOUNT & DATA</span><h3>Account, backup & reset</h3><p>Sign-in and workspace backup controls are kept separate from AI provider administration.</p></div></div><div class="settings-link-grid"><button class="settings-link-card" type="button" data-view="account"><b>Account</b><span>Sign-in, identity and billing</span></button><button class="settings-link-card" type="button" data-view="library"><b>Backup workspace</b><span>Export or import local project data</span></button><button class="settings-link-card" type="button" data-view="memory"><b>Memory</b><span>Review memory controls</span></button></div><div class="settings-danger"><div><b>Reset personal settings</b><span>Returns appearance, answer and voice preferences to defaults. It does not delete chats or Library files.</span></div><button class="ghost" id="resetSettings" type="button">Reset settings</button></div></section>
    </div></div></div>`;

  const theme=$<HTMLSelectElement>('#setTheme')!,density=$<HTMLSelectElement>('#setDensity')!,textScale=$<HTMLSelectElement>('#setTextScale')!,reducedMotion=$<HTMLInputElement>('#setReducedMotion')!,lang=$<HTMLSelectElement>('#setLang')!,responseStyle=$<HTMLSelectElement>('#setResponseStyle')!,webMode=$<HTMLSelectElement>('#setWebMode')!,tts=$<HTMLInputElement>('#setTts')!,ttsEngine=$<HTMLSelectElement>('#setTtsEngine')!,ttsVoice=$<HTMLSelectElement>('#setTtsVoice')!,ttsStyle=$<HTMLSelectElement>('#setTtsStyle')!,ttsSpeed=$<HTMLInputElement>('#setTtsSpeed')!,workbench=$<HTMLInputElement>('#setWorkbench')!,libraryContext=$<HTMLInputElement>('#setLibraryContext')!,privacyMode=$<HTMLSelectElement>('#setPrivacyMode')!;
  theme.value=state.settings.theme;density.value=state.settings.density||'comfortable';textScale.value=state.settings.textScale||'normal';reducedMotion.checked=Boolean(state.settings.reducedMotion);lang.value=state.settings.language;responseStyle.value=state.settings.responseStyle||'balanced';webMode.value=state.settings.webMode||'auto';tts.checked=state.settings.tts;ttsEngine.value=state.settings.ttsEngine;ttsVoice.value=state.settings.ttsVoice||'marin';ttsStyle.value=state.settings.ttsStyle||'balanced';ttsSpeed.value=String(state.settings.ttsSpeed||1);workbench.checked=state.settings.showWorkbench;libraryContext.checked=state.settings.useLibraryContext;privacyMode.value=state.settings.privacyMode||'strict';
  const speedOut=$<HTMLOutputElement>('#ttsSpeedValue')!;const updateSpeed=()=>speedOut.value=`${Number(ttsSpeed.value).toFixed(2)}×`;updateSpeed();ttsSpeed.addEventListener('input',updateSpeed);
  const save=()=>{state.settings.theme=theme.value as any;state.settings.density=density.value as any;state.settings.textScale=textScale.value as any;state.settings.reducedMotion=reducedMotion.checked;state.settings.language=lang.value as any;state.settings.responseStyle=responseStyle.value as any;state.settings.webMode=webMode.value as any;state.settings.tts=tts.checked;state.settings.ttsEngine=ttsEngine.value as any;state.settings.ttsVoice=ttsVoice.value as any;state.settings.ttsStyle=ttsStyle.value as any;state.settings.ttsSpeed=Number(ttsSpeed.value)||1;state.settings.showWorkbench=workbench.checked;state.settings.browserBridgeEnabled=false;state.settings.aiMode='aethex';state.settings.serverProvider='auto';state.settings.customEndpoint='';state.settings.experimental=false;state.settings.learnFromWeb=false;state.settings.privacyMode=privacyMode.value as any;saveSettings();applyTheme();renderWorkbench();};
  [theme,density,textScale,reducedMotion,lang,responseStyle,webMode,tts,ttsEngine,ttsVoice,ttsStyle,ttsSpeed,workbench,privacyMode] .forEach(x=>x.addEventListener('change',save));
  libraryContext.addEventListener('change',()=>{if(libraryContext.checked&&!confirm('PRIVATE DATA WARNING: matching excerpts from your local Library may be sent to AethexFlow and the selected AI backend for this session. Continue?'))libraryContext.checked=false;state.settings.useLibraryContext=libraryContext.checked;saveSettings();});
  $('#previewVoice')!.onclick=()=>{save();stopSpeechPlayback();const status=$('#voicePreviewStatus')!;status.textContent=state.settings.ttsEngine==='natural'?'Preparing natural preview…':'Playing device preview…';const sample=state.settings.language==='ur'?'Assalam o Alaikum. Yeh AethexFlow ki natural voice preview hai.':'Hello. This is AethexFlow natural voice preview.';void speak(sample).finally(()=>{status.textContent='Ready';});};
  $('#stopVoice')!.onclick=()=>{$('#voicePreviewStatus')!.textContent=stopSpeechPlayback()?'Stopped':'Nothing is playing';};
  $('#resetSettings')!.onclick=()=>{if(!confirm('Reset personal settings to AethexFlow defaults? Chats, projects and Library files will not be deleted.'))return;Object.assign(state.settings,defaults,{useLibraryContext:false,learnFromWeb:false});saveSettings();applyTheme();renderWorkbench();renderSettings();};
  $$('.settings-nav [data-settings-target]',el).forEach(btn=>btn.addEventListener('click',()=>{const id=`#settings-${btn.getAttribute('data-settings-target')}`;const target=$(id,el);if(target){target.scrollIntoView({behavior:state.settings.reducedMotion?'auto':'smooth',block:'start'});$$('.settings-nav button',el).forEach(x=>x.classList.remove('active'));btn.classList.add('active');}}));
  $('#loadConnectors')!.onclick=()=>void renderConnectors($('#connectorPanel')!);
  const qp=new URLSearchParams(location.search);if(qp.has('connector')||location.hash==='#integrations'){document.querySelector('#settings-integrations')?.scrollIntoView();void renderConnectors($('#connectorPanel')!);}
  // Legacy QA reference only: /api/account-auth?action=diagnostics, googleRedirectUri, emailProviderConfigured. Diagnostics now belong in Owner Control Center.
}

function renderInfo() {
  const el = $('#view-info')!, path = location.pathname;
  const pages: Record<string, { title: string; body: string }> = {
    '/about': { title: 'About AethexFlow', body: 'AethexFlow builds practical AI-first tools and services with a privacy-conscious, outcome-first approach. The public AI workspace, focused tools and human services are designed to reduce friction without hiding limitations.' },
    '/privacy': { title: 'Privacy', body: 'My Workspace tasks, shop ledger and workflows are encrypted on this device using a separate passphrase. Normal chat, Library, project lists and private tools are account-separated local browser storage but are not encrypted at rest. When you submit an online AI request, your prompt, recent chat and chosen attachments are sent to AethexFlow and the configured model provider. Web search terms go to the search provider; visited websites receive normal browsing data. Aethex account email/password go to the authentication service, which stores a password hash; email verification uses a mail provider. Browser cookies remain in local Chromium profiles. Personal memory and customer scheduled job prompts are not uploaded to Aethex server by this release. Browser dictation can send audio to the browser vendor after explicit consent. Natural read-aloud sends only the selected reply text to the configured AI speech provider. Natural Live Voice sends microphone audio to OpenAI only while a live session is active and stores the resulting transcript locally in the chat unless Temporary Chat is enabled. No system can promise that data can never be stolen; protect your device and do not send secrets to AI chat. Your Aethex password reset does not recover a lost private-vault passphrase.' },
    '/terms': { title: 'Terms', body: 'Use AethexFlow lawfully and responsibly. Do not abuse the service, attempt unauthorized access, or use it to violate others’ rights. Features may depend on third-party providers and availability. Paid entitlements apply only to the purchased product or plan.' },
    '/refund': { title: 'Refund policy', body: 'Refund handling depends on the product, service scope and payment-provider rules. Digital services already substantially delivered may not be fully refundable. For billing issues, contact support with the purchase details so the specific case can be reviewed.' },
    '/contact': { title: 'Contact', body: 'Use the support contact shown in your purchase or AethexFlow account.' },
    '/faq': { title: 'FAQ', body: 'AethexFlow AI uses Aethex Auto by default. Advanced users may connect a compatible backend where supported. Core workspace data is local-first; server features disclose when they need network processing.' },
    '/services': { title: 'Services', body: 'AethexFlow can provide implementation, automation, AI integration, web tooling, audits and practical digital services. Scope, price and delivery should be agreed clearly before work begins.' },
    '/portfolio': { title: 'Portfolio', body: 'AethexFlow projects include AI workspaces, browser-assisted workflows, YouTube intelligence, website diagnostics, media tooling and privacy-conscious utilities.' },
    '/trust': { title: 'Trust & verification', body: 'AethexFlow distinguishes implemented, tested and externally verified states. A feature should not be described as production-verified unless the relevant real runtime, credentials and deployment path were actually tested.' },
    '/how-we-work': { title: 'How we work', body: 'Outcome first, simplest reliable route, real verification, privacy by architecture, clear limits, and no fake metrics or dark patterns.' }
  };
  const x = pages[path] || pages['/about'];
  const support = path === '/contact' && publicConfig.supportEmail ? `<p><a class="tool-link" href="mailto:${esc(publicConfig.supportEmail)}">${esc(publicConfig.supportEmail)}</a></p>` : '';
  el.innerHTML = `<div class="content-head"><span class="eyebrow">AETHEXFLOW</span><h1>${esc(x.title)}</h1></div><section class="panel legal-copy"><p>${esc(x.body)}</p>${support}<p><a class="tool-link" href="/">← AethexFlow AI</a></p></section>`;
}
