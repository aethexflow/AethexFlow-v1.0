import { api } from './api.js';
import { aiChatPanelHtml, bindAiChat, connectorLightsPanelHtml, bindConnectorLights, designConsoleHtml, bindDesignConsole, userToolLinkerHtml, bindUserToolLinker } from './panel-extras.js';

const $ = <T extends HTMLElement = HTMLElement>(s:string,r:ParentNode=document)=>r.querySelector(s) as T|null;
const esc=(v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

type TeamState={ workspace?:any; membership?:any; members:any[]; invites:any[]; tools:any[]; feed:any[]; flags?:any; paymentGateway?:any; error?:string };
let cache:TeamState={members:[],invites:[],tools:[],feed:[]};

async function loadTeam():Promise<TeamState>{
  const [members,tools,feed]=await Promise.all([
    api.get('/api/team/members').catch((e:any)=>({ok:false,error:e?.message||'Members unavailable'})),
    api.get('/api/team/tools').catch((e:any)=>({ok:false,error:e?.message||'Tools unavailable'})),
    api.get('/api/team/feed').catch((e:any)=>({ok:false,error:e?.message||'Feed unavailable'})),
  ]);
  if(!members?.ok) throw new Error(members?.error||'Team workspace unavailable. Sign in first.');
  cache={workspace:members.workspace,membership:members.membership,members:members.members||[],invites:members.invites||[],tools:tools?.tools||[],feed:feed?.feed||[],flags:members.flags||tools?.flags||feed?.flags,paymentGateway:members.paymentGateway};
  return cache;
}

function roleBadge(role:string){return `<span class="badge ${role==='owner'||role==='admin'?'ok':role==='developer'?'pending':'muted'}">${esc(role||'viewer')}</span>`}

function renderLoaded(root:HTMLElement,state:TeamState){
  const canManage=['owner','admin'].includes(state.membership?.role);
  const canBuild=(state.flags?.allowedBuilderRoles||['owner','admin','developer']).includes(state.membership?.role);
  root.innerHTML=`<div class="content-head team-head"><div><span class="eyebrow">TEAM PANEL</span><h1>Team workspace</h1><p>Shared workspace for members, team tools, messages and approvals. Owner controls remain separate from team access.</p></div><div class="row wrap"><button class="ghost" id="teamRefresh">Refresh</button><button class="primary" id="teamPostFocus">Post update</button></div></div>
  <div class="dashboard-grid dashboard-grid-wide team-grid">
    <section class="panel"><div class="row between"><div><span class="eyebrow">WORKSPACE</span><h2>${esc(state.workspace?.name||'Team Workspace')}</h2></div>${roleBadge(state.membership?.role)}</div><p class="status">Seats: ${state.members.filter(m=>m.joinedAt||m.userId).length}/${state.workspace?.maxSeats||state.flags?.maxTeamMembersDefault||5} · Tool limit: ${state.flags?.maxCustomToolsPerTeam||10} · Payment gateway: ${esc(state.paymentGateway?.status||'off')}</p><div class="team-members">${state.members.map(m=>`<div><b>${esc(m.email||m.userId||'member')}</b>${roleBadge(m.role)}<small>Joined</small></div>`).join('')||'<p class="status">No members yet.</p>'}${state.invites.map(i=>`<div><b>${esc(i.email)}</b>${roleBadge(i.role)}<small>Invitation · ${esc(i.status||'pending')}</small></div>`).join('')}</div>${canManage?`<form id="teamInviteForm" class="team-form"><label class="field"><span>Invite email</span><input id="teamInviteEmail" type="email" required placeholder="member@example.com"></label><label class="field"><span>Role</span><select id="teamInviteRole"><option value="viewer">viewer</option><option value="developer">developer</option><option value="admin">admin</option></select></label><button class="primary">Create invitation</button></form>`:'<p class="status">Owner or admin role required to invite members.</p>'}</section>
    <section class="panel"><div class="row between"><div><span class="eyebrow">TEAM TOOLS</span><h2>Tool builder</h2></div><span class="badge ${canBuild?'ok':'muted'}">${canBuild?'Builder enabled':'Read only'}</span></div><div class="team-tools">${state.tools.map(t=>`<button class="team-tool-row" data-run-tool="${esc(t.id)}"><b>${esc(t.toolName)}</b><small>${esc(t.toolSlug)} · ${esc(t.accessLevel)}</small></button>`).join('')||'<p class="status">No team tools yet.</p>'}</div>${canBuild?`<form id="teamToolForm" class="team-form"><label class="field"><span>Tool name</span><input id="teamToolName" required placeholder="Brief Builder"></label><label class="field"><span>Prompt template</span><textarea id="teamToolPrompt" rows="3" placeholder="Create a brief for {{topic}}"></textarea></label><button class="primary">Create team tool</button></form>`:'<p class="status">Developer/Admin/Owner role required to create tools.</p>'}</section>
  </div>
  <section class="panel team-feed-panel"><div class="row between"><div><span class="eyebrow">TEAM INTERACTION</span><h2>Team feed</h2></div><span class="badge muted">Council data isolated</span></div><p class="status">Use this for team updates, tool discussion and approval notes. Secret-looking tokens are blocked server-side.</p><form id="teamFeedForm" class="team-feed-form"><select id="teamFeedType"><option value="message">Message</option><option value="announcement">Announcement</option><option value="tool_discussion">Tool discussion</option><option value="approval_note">Approval note</option></select><textarea id="teamFeedText" rows="3" maxlength="4000" placeholder="Write a team update, @mention a member, or discuss a tool…"></textarea><button class="primary">Post to team</button></form><div class="team-feed-list">${state.feed.map(p=>`<article><div class="row between"><b>${esc(p.authorEmail||'team member')}</b><small>${esc(p.type)} · ${new Date(p.createdAt).toLocaleString()}</small></div><p>${esc(p.text)}</p>${p.toolId?`<small>Tool: ${esc(p.toolId)}</small>`:''}</article>`).join('')||'<p class="status">No team posts yet.</p>'}</div></section>
  <section class="dashboard-grid dashboard-grid-wide">
    ${aiChatPanelHtml('teamAiChat','Team AI chat','Team-scoped AI chat for announcements, tool specs, drafts and project coordination.')}
    ${connectorLightsPanelHtml('teamConnectorLights','Team connector lights')}
  </section>
  <section class="dashboard-grid dashboard-grid-wide">
    ${designConsoleHtml('teamDesignConsole','Team Design Console')}
    ${userToolLinkerHtml('teamUserToolLinker','Private user tool links')}
  </section>
  <section class="panel boundary-card"><span class="eyebrow">ACCESS BOUNDARY</span><h2>Team and owner controls are separate</h2><p>Team members can use only this workspace and its approved tools. Product-owner operations require the separately authorized Owner Workspace.</p></section>`;
  bindTeam(root);
}

function renderError(root:HTMLElement,error:any){root.innerHTML=`<div class="content-head"><div><span class="eyebrow">TEAM PANEL</span><h1>Team workspace unavailable</h1><p>${esc(error?.message||error||'Sign in to use team features.')}</p></div><button class="primary" data-view="account">Sign in</button></div><section class="panel"><h2>Architecture</h2><p class="status">Team panel is separate from Owner Council. Public users do not receive team or Council access.</p></section>`}

function bindTeam(root:HTMLElement){
  $('#teamRefresh',root)?.addEventListener('click',()=>void renderTeamPanel(root));
  $('#teamPostFocus',root)?.addEventListener('click',()=>$('#teamFeedText',root)?.focus());
  $('#teamInviteForm',root)?.addEventListener('submit',async e=>{e.preventDefault();const email=($('#teamInviteEmail',root) as HTMLInputElement)?.value.trim();const role=($('#teamInviteRole',root) as HTMLSelectElement)?.value||'viewer';try{await api.post('/api/team/members',{email,role});await renderTeamPanel(root)}catch(err:any){alert(err?.message||'Invite failed')}});
  $('#teamToolForm',root)?.addEventListener('submit',async e=>{e.preventDefault();const toolName=($('#teamToolName',root) as HTMLInputElement)?.value.trim();const promptTemplate=($('#teamToolPrompt',root) as HTMLTextAreaElement)?.value.trim();try{await api.post('/api/team/tools',{toolName,executionScript:{kind:'prompt',promptTemplate},accessLevel:'team_only'});await renderTeamPanel(root)}catch(err:any){alert(err?.message||'Tool creation failed')}});
  $('#teamFeedForm',root)?.addEventListener('submit',async e=>{e.preventDefault();const text=($('#teamFeedText',root) as HTMLTextAreaElement)?.value.trim();const type=($('#teamFeedType',root) as HTMLSelectElement)?.value||'message';try{await api.post('/api/team/feed',{type,text});await renderTeamPanel(root)}catch(err:any){alert(err?.message||'Team post failed')}});
  bindAiChat(root,'teamAiChat','team',()=>`Team workspace: ${cache.workspace?.name||'team'}. Role: ${cache.membership?.role||'member'}. Tools: ${(cache.tools||[]).map((t:any)=>t.toolName).join(', ')}. Owner-only product controls are not available to team members.`);
  bindConnectorLights(root,'teamConnectorLights');
  bindDesignConsole(root,'teamDesignConsole');
  bindUserToolLinker(root,'teamUserToolLinker');
  root.querySelectorAll<HTMLElement>('[data-run-tool]').forEach(btn=>btn.onclick=async()=>{const toolId=btn.dataset.runTool||'';const topic=prompt('Input topic/value for this tool')||'';try{const res=await api.post('/api/team/tools/run',{toolId,input:{topic}});alert(res?.result?.output?.prompt||JSON.stringify(res?.result||{},null,2))}catch(err:any){alert(err?.message||'Tool run failed')}});
}

export async function renderTeamPanel(root:HTMLElement){
  root.innerHTML='<div class="content-head"><div><span class="eyebrow">TEAM PANEL</span><h1>Loading team workspace…</h1><p>Checking account session and team membership.</p></div></div>';
  try{ renderLoaded(root, await loadTeam()); }
  catch(error){ renderError(root,error); }
}
