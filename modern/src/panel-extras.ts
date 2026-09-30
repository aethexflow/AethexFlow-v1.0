import { api, aethexAsk } from './api.js';

const esc=(v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const $=<T extends HTMLElement=HTMLElement>(s:string,r:ParentNode=document)=>r.querySelector(s) as T|null;

type AiMode='owner'|'team'|'public';
type ConnectorLike={provider:string;label?:string;kind?:string;configured?:boolean;connected?:boolean;error?:string;status?:string};

export function aiChatPanelHtml(id:string,title:string,subtitle:string){
  return `<section class="panel ai-mini-panel" id="${esc(id)}"><div class="row between"><div><span class="eyebrow">AI CHAT</span><h2>${esc(title)}</h2></div><span class="connector-light state-working"><i></i>available</span></div><p class="status">${esc(subtitle)}</p><div class="ai-mini-log" id="${esc(id)}Log"><article class="assistant">Ready. Ask for a plan, fix, team draft, design direction, or tool update.</article></div><form class="ai-mini-form" id="${esc(id)}Form"><textarea id="${esc(id)}Prompt" rows="3" maxlength="12000" placeholder="Ask AethexFlow AI…"></textarea><button class="primary">Send</button></form></section>`;
}

export function bindAiChat(root:HTMLElement,id:string,mode:AiMode,contextProvider?:()=>string){
  const form=$<HTMLFormElement>(`#${id}Form`,root), prompt=$<HTMLTextAreaElement>(`#${id}Prompt`,root), log=$<HTMLElement>(`#${id}Log`,root);
  if(!form||!prompt||!log)return;
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const text=prompt.value.trim(); if(!text)return;
    prompt.value='';
    log.insertAdjacentHTML('beforeend',`<article class="user">${esc(text)}</article><article class="assistant pending">Thinking…</article>`);
    const pending=log.querySelector<HTMLElement>('article.pending:last-child')!;
    log.scrollTop=log.scrollHeight;
    try{
      const context=contextProvider?.()||'';
      let answer='';
      if(mode==='owner'){
        const r=await api.post('/api/owner-ai',{prompt:text,provider:'aethex-auto',toolContext:context},70000);
        answer=String(r.text||r.answer||r.content||'').trim();
      }else{
        answer=await aethexAsk(text,[],[],undefined,context);
      }
      pending.classList.remove('pending'); pending.textContent=answer||'No response returned.';
    }catch(err:any){ pending.classList.remove('pending'); pending.classList.add('error'); pending.textContent=err?.message||'AI chat failed.'; }
    log.scrollTop=log.scrollHeight;
  });
}

function connectorState(c:ConnectorLike){ return {key:c.status||'working',label:c.status||'working'}; }

export function connectorLightsPanelHtml(id:string,title='Aethex capability status'){
  return `<section class="panel connector-lights-panel"><div class="row between"><div><span class="eyebrow">AETHEX NATIVE</span><h2>${esc(title)}</h2></div><span class="connector-light state-working"><i></i>native</span></div><p class="status">Aethex-owned capabilities only. Third-party connector accounts and arbitrary helper endpoints are disabled.</p><div class="connector-light-grid" id="${esc(id)}Grid"><span class="status">Checking Aethex capabilities…</span></div></section>`;
}
export function bindConnectorLights(root:HTMLElement,id:string){
  const grid=$<HTMLElement>(`#${id}Grid`,root); if(!grid)return;
  const rows=[['Aethex AI','Chat + orchestration','working'],['Aethex Research','Public/current research','working'],['Aethex Workspace','Projects + local knowledge','working'],['Local Media','Browser-local image/video/audio','working'],['Automations','Explicitly approved recurring workflows','waiting']];
  grid.innerHTML=rows.map(([name,kind,state])=>`<div class="connector-light-button state-${state}"><span class="connector-light state-${state}"><i></i>${esc(name)}</span><small>${esc(kind)}</small></div>`).join('');
}

export function designConsoleHtml(id:string,title='Design Console'){
  return `<section class="panel design-console" id="${esc(id)}"><div class="row between"><div><span class="eyebrow">DESIGNING CONSOLE</span><h2>${esc(title)}</h2></div><span class="badge muted">local preset</span></div><p class="status">Quickly tune the current workspace UI without touching backend data.</p><div class="design-controls"><label class="field"><span>Accent</span><select id="${esc(id)}Accent"><option value="red">Aethex red</option><option value="black">Black/white</option><option value="blue">Trust blue</option><option value="green">Signal green</option></select></label><label class="field"><span>Density</span><select id="${esc(id)}Density"><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label><label class="field"><span>Corners</span><select id="${esc(id)}Radius"><option value="soft">Soft</option><option value="sharp">Sharp</option></select></label><button class="ghost" id="${esc(id)}Apply">Apply</button></div><div class="design-preview"><span>Card</span><button class="primary">Primary</button><button class="ghost">Ghost</button></div><p class="status" id="${esc(id)}Status"></p></section>`;
}

export function bindDesignConsole(root:HTMLElement,id:string){
  const apply=$<HTMLElement>(`#${id}Apply`,root), status=$<HTMLElement>(`#${id}Status`,root); if(!apply)return;
  const accent=$<HTMLSelectElement>(`#${id}Accent`,root), density=$<HTMLSelectElement>(`#${id}Density`,root), radius=$<HTMLSelectElement>(`#${id}Radius`,root);
  const saved=localStorage.getItem('aethex.design.console');
  if(saved){try{const p=JSON.parse(saved); if(accent)accent.value=p.accent||'red'; if(density)density.value=p.density||'comfortable'; if(radius)radius.value=p.radius||'soft'; applyPreset(p);}catch{}}
  apply.addEventListener('click',()=>{const p={accent:accent?.value||'red',density:density?.value||'comfortable',radius:radius?.value||'soft'};localStorage.setItem('aethex.design.console',JSON.stringify(p));applyPreset(p); if(status)status.textContent='Design preset applied locally.';});
}

function applyPreset(p:any){
  const root=document.documentElement;
  root.classList.toggle('aethex-density-compact',p.density==='compact');
  root.classList.toggle('aethex-radius-sharp',p.radius==='sharp');
  const map:any={red:'#dc2626',black:'#111827',blue:'#2563eb',green:'#16a34a'};
  root.style.setProperty('--accent',map[p.accent]||map.red);
}

export function userToolLinkerHtml(id:string,title='Private Aethex Tool Builder'){
  return `<section class="panel tool-linker-panel"><div class="row between"><div><span class="eyebrow">NATIVE TOOL BUILDER</span><h2>${esc(title)}</h2></div><span class="badge muted">local-first</span></div><p class="status">Create account-bound prompt tools from Aethex capabilities. Arbitrary external endpoints, API keys and remote helper URLs are not accepted.</p><form id="${esc(id)}Form" class="team-form"><label class="field"><span>Tool name</span><input id="${esc(id)}Name" required maxlength="80" placeholder="My content workflow"></label><label class="field"><span>Instructions</span><textarea id="${esc(id)}Prompt" required maxlength="6000" rows="5" placeholder="Describe what this private tool should produce."></textarea></label><button class="primary">Create private Aethex tool</button></form><div class="linked-tool-list" id="${esc(id)}List"><p class="status">Private tools stay in your Aethex workspace.</p></div></section>`;
}
export function bindUserToolLinker(root:HTMLElement,id:string){
  const list=$<HTMLElement>(`#${id}List`,root), form=$<HTMLFormElement>(`#${id}Form`,root); if(!list)return;
  const load=async()=>{try{const r=await api.get('/api/user/tool-links');const links=Array.isArray(r.links)?r.links:[];list.innerHTML=links.map((x:any)=>`<article class="linked-tool-row"><div><b>${esc(x.toolName)}</b><small>Private Aethex tool · ${esc(x.credentialStatus||'local-first')}</small></div><button class="tiny danger" data-remove-user-tool="${esc(x.id)}">Remove</button></article>`).join('')||'<p class="status">No private Aethex tools yet.</p>';list.querySelectorAll<HTMLElement>('[data-remove-user-tool]').forEach(b=>b.onclick=async()=>{await api.post('/api/user/tool-links',{action:'remove',id:b.dataset.removeUserTool});await load();});}catch(err:any){list.innerHTML=`<p class="status">${esc(err?.message||'Sign in required for private Aethex tools.')}</p>`;}};
  form?.addEventListener('submit',async e=>{e.preventDefault();const toolName=($<HTMLInputElement>(`#${id}Name`,root)?.value||'').trim();const prompt=($<HTMLTextAreaElement>(`#${id}Prompt`,root)?.value||'').trim();if(!toolName||!prompt)return;try{await api.post('/api/user/tool-links',{action:'link',toolName,toolSlug:'aethex-native',nativePrompt:prompt},30000);($<HTMLInputElement>(`#${id}Name`,root)!).value='';($<HTMLTextAreaElement>(`#${id}Prompt`,root)!).value='';await load();}catch(err:any){alert(err?.message||'Could not create private Aethex tool.');}});
  void load();
}
