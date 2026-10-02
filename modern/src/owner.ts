import{api}from'./api.js';
const esc=(v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

export async function renderOwner(root:HTMLElement){
  document.body.classList.add('owner-mode');
  root.innerHTML=`<div class="owner-wrap"><header class="owner-head"><div class="brand"><img src="/logo.png" alt=""><span>Aethex<span>Flow</span> <em>Owner</em></span></div><div class="owner-actions"><a class="ghost" href="/dashboard">Dashboard</a><a class="ghost" href="/team">Team</a><a class="ghost" href="/">Public AI</a></div></header><main id="ownerMain"><div class="center-card">Checking owner access…</div></main></div>`;
  try{
    const auth=await api.get('/api/account-auth');
    if(!auth?.authenticated){renderSignIn(root);return}
    if(auth?.account?.role!=='owner'){renderDenied(root,auth?.account?.email);return}
    await renderDashboard(root,auth.account);
  }catch(error){renderFailure(root,error)}
}
function renderSignIn(root:HTMLElement){
  const m=root.querySelector<HTMLElement>('#ownerMain')!;
  m.innerHTML=`<section class="center-card owner-login-card"><span class="eyebrow">OWNER ACCESS</span><h1>Sign in first</h1><p class="status">Owner access uses the same Supabase account session as AethexFlow. The signed-in email must be present in the Cloudflare <code>AETHEX_OWNER_EMAILS</code> allowlist.</p><a class="primary link-button" href="/account">Open account sign in</a></section>`;
}
function renderDenied(root:HTMLElement,email=''){
  const m=root.querySelector<HTMLElement>('#ownerMain')!;
  m.innerHTML=`<section class="center-card owner-login-card"><span class="eyebrow">OWNER ACCESS</span><h1>Owner access not enabled</h1><p class="status">${esc(email||'This account')} is signed in but is not in the Cloudflare owner allowlist.</p><p>Add the owner email to the <code>AETHEX_OWNER_EMAILS</code> Cloudflare secret/binding, then sign out and back in.</p><div class="row wrap"><a class="ghost link-button" href="/account">Account</a><a class="ghost link-button" href="/">Public AI</a></div></section>`;
}
function renderFailure(root:HTMLElement,error:any){
  const m=root.querySelector<HTMLElement>('#ownerMain')!;
  m.innerHTML=`<section class="center-card"><span class="eyebrow">OWNER ACCESS</span><h1>Owner status unavailable</h1><p class="error">${esc(error?.message||error||'Could not verify the Cloudflare account session.')}</p><a class="ghost link-button" href="/account">Open account</a></section>`;
}
async function renderDashboard(root:HTMLElement,account:any){
  const m=root.querySelector<HTMLElement>('#ownerMain')!;
  m.innerHTML=`<div class="owner-cloud-shell"><aside class="owner-cloud-nav"><div><span class="eyebrow">CONTROL PLANE</span><h2>Owner Console</h2><p class="status">${esc(account?.email||'Owner')}</p></div><button class="active" data-owner-view="overview">Overview</button><button data-owner-view="product">Product</button><button data-owner-view="data">Data & teams</button><button data-owner-view="environment">Environment</button><button data-owner-view="diagnostics">Diagnostics</button><div class="owner-cloud-nav-foot"><button class="ghost" id="ownerLogout">Sign out</button></div></aside><section class="owner-cloud-content" id="ownerCloudContent"></section></div>`;
  const open=async(view:string)=>{
    m.querySelectorAll<HTMLElement>('[data-owner-view]').forEach(x=>x.classList.toggle('active',x.dataset.ownerView===view));
    const c=m.querySelector<HTMLElement>('#ownerCloudContent')!;
    if(view==='product')return product(c);
    if(view==='data')return data(c);
    if(view==='environment')return environment(c);
    if(view==='diagnostics')return diagnostics(c);
    return overview(c,account);
  };
  m.querySelectorAll<HTMLElement>('[data-owner-view]').forEach(b=>b.onclick=()=>void open(b.dataset.ownerView||'overview'));
  m.querySelector<HTMLElement>('#ownerLogout')!.onclick=async()=>{await api.post('/api/account-auth',{action:'logout'});location.href='/account'};
  await open('overview');
}
async function overview(c:HTMLElement,account:any){
  c.innerHTML='<div class="status">Loading Cloudflare production state…</div>';
  const [health,tools,team]=await Promise.all([
    api.get('/__aethex_cf_gateway_health').catch((e:any)=>({ok:false,error:e.message})),
    api.get('/api/tools/registry?surface=website').catch((e:any)=>({ok:false,error:e.message,tools:[]})),
    api.get('/api/team/members').catch((e:any)=>({ok:false,error:e.message,members:[]})),
  ]);
  c.innerHTML=`<div class="content-head owner-hero"><div><span class="eyebrow">CLOUDFLARE OWNER</span><h1>Production control overview</h1><p>Current public frontend, Supabase application data, core feature readiness and owner access — without exposing secrets.</p></div><span class="owner-live ${health.ok?'':'bad'}">${health.ok?'Cloudflare responding':'Needs attention'}</span></div>
  <div class="owner-metrics"><article><span>Owner</span><b>${esc(account.email)}</b><small>Allowlisted account</small></article><article><span>Supabase</span><b>${health.supabaseConfigured?'Configured':'Missing'}</b><small>Auth + RLS data layer</small></article><article><span>AI</span><b>${health.aiConfigured?'Configured':'Missing'}</b><small>Cloudflare provider secret</small></article><article><span>Tools</span><b>${Number(tools.tools?.length||0)}</b><small>Public registry entries</small></article></div>
  <section class="panel"><div class="row between"><div><span class="eyebrow">TEAM</span><h2>${esc(team.workspace?.name||'Workspace')}</h2></div><a class="ghost link-button" href="/team">Open team panel</a></div><p class="status">${team.ok?`${team.members?.length||0} workspace member record(s) visible through RLS.`:esc(team.error||'Team state unavailable.')}</p></section>
  <section class="panel owner-checklist"><span class="eyebrow">PHASE 1</span><h2>Production readiness</h2><div class="owner-check-row"><b>Account adapter</b><span class="badge ${health.supabaseConfigured?'ok':'pending'}">${health.supabaseConfigured?'Ready':'Binding required'}</span></div><div class="owner-check-row"><b>Memory / automation / team persistence</b><span class="badge ${health.supabaseConfigured?'ok':'pending'}">${health.supabaseConfigured?'Supabase RLS':'Binding required'}</span></div><div class="owner-check-row"><b>AI / Image provider</b><span class="badge ${health.aiConfigured?'ok':'pending'}">${health.aiConfigured?'Configured':'OPENAI_API_KEY required'}</span></div></section>`;
}
function product(c:HTMLElement){
  c.innerHTML=`<div class="content-head owner-hero"><div><span class="eyebrow">PRODUCT</span><h1>Public product surfaces</h1><p>Jump directly to the user-facing areas that matter for Phase 1 verification.</p></div></div><div class="owner-quick-grid"><a href="/dashboard"><b>Dashboard</b><span>Premium workspace home and status</span></a><a href="/tools"><b>Tools</b><span>Public/local utility registry</span></a><a href="/settings"><b>Settings</b><span>User controls and connected apps</span></a><a href="/palestine"><b>Humanitarian evidence library</b><span>Source-based records and references</span></a></div>`;
}
async function data(c:HTMLElement){
  c.innerHTML='<div class="status">Checking account-scoped Supabase data…</div>';
  const [memory,team]=await Promise.all([api.get('/api/memory?action=list').catch((e:any)=>({ok:false,error:e.message,items:[]})),api.get('/api/team/members').catch((e:any)=>({ok:false,error:e.message,members:[]}))]);
  c.innerHTML=`<div class="content-head owner-hero"><div><span class="eyebrow">DATA & TEAMS</span><h1>Supabase application state</h1><p>RLS-scoped records visible to this owner account.</p></div></div><div class="owner-metrics"><article><span>Memory</span><b>${memory.ok?memory.items?.length||0:'—'}</b><small>${memory.ok?'Private records':'Unavailable'}</small></article><article><span>Team members</span><b>${team.ok?team.members?.length||0:'—'}</b><small>${team.ok?'Current workspace':'Unavailable'}</small></article></div><div class="row wrap"><a class="primary link-button" href="/memory">Memory</a><a class="ghost link-button" href="/team">Team</a><a class="ghost link-button" href="/projects">Projects</a><a class="ghost link-button" href="/library">Library</a></div>`;
}
async function environment(c:HTMLElement){
  const h=await api.get('/__aethex_cf_gateway_health').catch((e:any)=>({ok:false,error:e.message}));
  c.innerHTML=`<div class="content-head owner-hero"><div><span class="eyebrow">ENVIRONMENT</span><h1>Cloudflare bindings</h1><p>Readiness only. Secret values are never returned to the browser.</p></div></div><section class="panel"><div class="owner-check-row"><b>SUPABASE_URL + publishable key</b><span class="badge ${h.supabaseConfigured?'ok':'pending'}">${h.supabaseConfigured?'Present':'Missing'}</span></div><div class="owner-check-row"><b>OPENAI_API_KEY</b><span class="badge ${h.aiConfigured?'ok':'pending'}">${h.aiConfigured?'Present':'Missing'}</span></div><div class="owner-check-row"><b>AETHEX_OWNER_EMAILS</b><span class="badge ok">Active for this session</span></div></section><section class="panel"><h2>Required Cloudflare bindings</h2><p><code>SUPABASE_URL</code>, <code>SUPABASE_PUBLISHABLE_KEY</code> (or <code>SUPABASE_ANON_KEY</code>), <code>AETHEX_OWNER_EMAILS</code>, and an AI provider secret when AI/image generation is enabled.</p><p class="status">Keep service-role/database secrets server-only. User data routes use the signed-in Supabase JWT so RLS remains the authorization boundary.</p></section>`;
}
async function diagnostics(c:HTMLElement){
  c.innerHTML='<div class="status">Running safe checks…</div>';
  const checks:any[]=[];
  for(const [name,url] of [['Gateway','/__aethex_cf_gateway_health'],['Account','/api/account-auth'],['Tools','/api/tools/registry?surface=website'],['Memory','/api/memory?action=status'],['Team','/api/team/members']]){
    try{const d=await api.get(url);checks.push({name,ok:true,detail:d.mode||d.provider||d.scope||d.workspace?.name||'responding'})}catch(e:any){checks.push({name,ok:false,detail:e.message})}
  }
  c.innerHTML=`<div class="content-head owner-hero"><div><span class="eyebrow">DIAGNOSTICS</span><h1>Safe production probes</h1><p>No credentials or private payloads are displayed.</p></div><button class="ghost" id="ownerDiagRefresh">Run again</button></div><div class="ops-checks">${checks.map(x=>`<article class="ops-check ${x.ok?'ok':'high'}"><b>${esc(x.name)}</b><span>${x.ok?'READY':'BLOCKED'}</span><small>${esc(x.detail)}</small></article>`).join('')}</div>`;
  c.querySelector<HTMLElement>('#ownerDiagRefresh')!.onclick=()=>void diagnostics(c);
}
