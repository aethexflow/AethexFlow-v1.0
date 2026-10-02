import {api} from './api.js';
const esc=(v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

export async function renderOwner(root:HTMLElement){
 document.body.classList.add('owner-mode');
 root.innerHTML=`<div class="owner-wrap"><header class="owner-head"><div class="brand"><img src="/logo.png" alt=""><span>Aethex<span>Flow</span> <em>Owner</em></span></div><div class="owner-actions"><span class="owner-head-note">Cloudflare control surface</span><a class="ghost" href="/">Open workspace</a></div></header><main id="ownerMain"><div class="center-card">Checking owner access…</div></main></div>`;
 const main=root.querySelector<HTMLElement>('#ownerMain')!;
 try{
  const access=await api.get('/api/owner/access');
  if(!access.authorized)throw new Error('Owner access denied.');
  await dashboard(main,access);
 }catch(err:any){
  const status=Number(err?.status||0),code=String(err?.code||'');
  if(status===401){
   main.innerHTML=`<section class="center-card owner-login-card"><span class="eyebrow">AETHEXFLOW OWNER</span><h1>Sign in first</h1><p class="status">Owner access now uses the same Supabase-authenticated AethexFlow account as the rest of the Cloudflare application.</p><a class="primary link-button block" href="/account">Open account sign-in</a><p class="status">After signing in with the configured owner account, return to this private route.</p></section>`;
   return;
  }
  main.innerHTML=`<section class="center-card owner-login-card"><span class="eyebrow">AETHEXFLOW OWNER</span><h1>Owner access unavailable</h1><p class="status">${esc(err?.message||'Owner identity is not configured.')}</p><div class="owner-login-help"><span>Required Cloudflare variable</span><code>AETHEX_OWNER_EMAIL</code></div><p class="status">Set it to the email of the AethexFlow account that should control this panel. No second owner password is stored in the browser.</p><a class="ghost link-button block" href="/account">Account</a></section>`;
 }
}
async function dashboard(main:HTMLElement,access:any){
 main.innerHTML=`<div class="owner-content" style="max-width:1180px;margin:0 auto">
  <div class="content-head owner-hero"><div><span class="eyebrow">OWNER · CLOUDFLARE</span><h1>Owner Workspace</h1><p>Private operational view for the configured owner account. It shows real service readiness and owner-scoped data without exposing platform secrets to the browser.</p></div><span class="owner-live">Authenticated</span></div>
  <section class="panel"><div class="row between wrap"><div><h2>Runtime overview</h2><p class="status" id="ownerIdentity">${esc(access.account?.email||'Owner account')}</p></div><button class="primary" id="ownerRefresh">Refresh</button></div><div id="ownerOverview" class="status">Loading Cloudflare and Supabase state…</div></section>
  <section class="owner-quick-grid">
   <button data-owner-link="/team"><b>Team workspace</b><span>Members, team tools and feed</span></button>
   <button data-owner-link="/settings"><b>Product settings</b><span>Workspace, AI, privacy and voice controls</span></button>
   <button data-owner-link="/memory"><b>Memory controls</b><span>Local personal memory and knowledge boundaries</span></button>
   <button data-owner-link="/tools"><b>Tools library</b><span>Inspect the public tool surface</span></button>
  </section>
  <section class="panel"><span class="eyebrow">SECURITY BOUNDARY</span><h2>Secrets stay in Cloudflare</h2><p>Provider credentials and Cloudflare bindings are not readable or editable from this browser panel. Configure bindings and secrets in the Cloudflare project, then use this panel to verify the resulting runtime state.</p></section>
 </div>`;
 main.querySelectorAll<HTMLElement>('[data-owner-link]').forEach(b=>b.onclick=()=>location.href=b.dataset.ownerLink||'/');
 const refresh=async()=>{const out=main.querySelector<HTMLElement>('#ownerOverview')!;out.textContent='Checking…';try{const d=await api.get('/api/owner/overview');const s=d.services||{},n=d.counts||{};out.innerHTML=`<div class="owner-metrics"><article><span>Cloudflare</span><b>${s.cloudflare?'Ready':'Check'}</b><small>Application runtime</small></article><article><span>Supabase</span><b>${s.supabase?'Ready':'Check'}</b><small>Auth + RLS data</small></article><article><span>Workers AI</span><b>${s.workersAI?'Ready':'Needs binding'}</b><small>Chat and image AI</small></article><article><span>Workspace data</span><b>${Number(n.projects||0)+Number(n.library||0)}</b><small>${n.projects||0} projects · ${n.library||0} library items</small></article></div><p class="status">${n.automations||0} automation drafts · ${n.workspaces||0} owner workspace(s)</p>`;}catch(e){out.textContent=e instanceof Error?e.message:String(e)}};
 main.querySelector<HTMLElement>('#ownerRefresh')!.onclick=()=>void refresh();await refresh();
}