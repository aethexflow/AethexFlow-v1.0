import { api } from './api.js';

interface MemoryItem {
 id: string; title: string; content: string; summary: string; kind: string;
 status: string; visibility: string; version: number; scope: string;
 sourceRef: string; sourceKind: string; tags: string[]; projectId: string;
 updatedAt: string;
}
const esc=(x:unknown)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const validKind=['preference','fact','project','lesson','procedure','summary','policy'];

export async function renderMemory(root:HTMLElement,ownerMode=false):Promise<void>{
 if(!ownerMode){root.innerHTML='<section class="panel"><h1>Memory · on this device</h1><p>Your personal tasks and workflow memory stay in your local encrypted My Workspace. AethexFlow does not upload them to its server. Your account password reset cannot recover a lost vault passphrase; export an encrypted backup.</p><p>Normal chats and Library are local and account-separated, but not yet encrypted at rest. Avoid sharing this browser profile with another OS user.</p><p><a href="/my-workspace">Open My Workspace</a></p></section>';return;}

 root.innerHTML='<section class="content-head"><span class="eyebrow">PRIVATE ONLINE MEMORY</span><h1>Memory</h1><p>Checking private database and session…</p></section>';
 try{
  const d=await api.get('/api/memory?action=list');
  const items:MemoryItem[]=d.items||[];
  const current=ownerMode?'core':'user';
  if(d.scope!==current)throw new Error(`This session is ${d.scope}; reopen in the correct workspace.`);
  root.innerHTML=`<section class="content-head"><span class="eyebrow">${ownerMode?'OWNER · CORE TRAINING':'YOUR PRIVATE ONLINE MEMORY'}</span><h1>${ownerMode?'Verified knowledge vault':'My Memory'}</h1><p>${ownerMode?'New knowledge stays Candidate until you approve it. Only public-ai Trusted core records reach public chat.':'Your memories live in the private online database, not localStorage. Explicit preferences can be active; factual claims await review.'}</p></section>
    <div class="two-col owner-training memory-workspace">
      <section class="panel" aria-label="Memory editor">
        <h2 id="memoryFormTitle">Teach a new memory</h2>
        <label class="field"><span>Title</span><input id="memTitle" maxlength="160" placeholder="Short, useful title"></label>
        <label class="field"><span>Knowledge / preference</span><textarea id="memContent" rows="7" maxlength="14000" placeholder="One clear idea; never passwords, tokens or private credentials."></textarea></label>
        <label class="field"><span>Short summary (optional)</span><textarea id="memSummary" rows="2" maxlength="1200"></textarea></label>
        <div class="form-grid"><label>Kind<select id="memKind">${validKind.map(k=>`<option value="${k}">${k}</option>`).join('')}</select></label><label>Project (optional)<input id="memProject" maxlength="80"></label></div>
        <label class="field"><span>Original source / evidence</span><input id="memSource" maxlength="450" placeholder="Document URL, owner instruction, or other provenance"></label>
        <label class="field"><span>Tags (comma-separated)</span><input id="memTags" maxlength="600"></label>
        ${ownerMode?'<label class="field">Visibility<select id="memVisibility"><option value="private">Owner only</option><option value="public-ai">Public AI</option></select></label>':'<label class="field"><input type="checkbox" id="memConfirm"> I explicitly want this personal preference remembered</label>'}
        <div class="row wrap"><button class="primary" id="memSave">Save memory</button><button class="ghost" id="memReset">New</button>${ownerMode?'<button class="ghost" id="memLegacy">Import legacy owner teaching as Candidates</button>':''}<button class="ghost" id="memExport">Export this page</button></div>
        <p id="memoryStatus" class="status" role="status"></p>
      </section>
      <section class="panel" aria-label="Online memory records"><div class="row between"><h2>Memories (${items.length})</h2><input id="memSearch" class="small-search" placeholder="Search"></div>
        <div class="row wrap"><button class="ghost" data-memory-filter="">All</button>${['trusted','candidate','archived','rejected'].map(s=>`<button class="ghost" data-memory-filter="${s}">${s}</button>`).join('')}</div>
        <div class="knowledge-list" id="memoryList"></div>
      </section>
    </div>`;
  const input=(id:string)=>root.querySelector<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>(`#${id}`)!;
  const status=()=>root.querySelector<HTMLElement>('#memoryStatus')!;
  let selected:MemoryItem|null=null;
  let filter='';
  const reset=()=>{selected=null;['memTitle','memContent','memSummary','memProject','memSource','memTags'].forEach(k=>input(k).value='');input('memKind').value='preference';if(ownerMode)input('memVisibility').value='private';root.querySelector<HTMLElement>('#memoryFormTitle')!.textContent='Teach a new memory';};
  const refreshList=()=>{
    const search=input('memSearch').value.toLocaleLowerCase();
    const rows=items.filter(x=>(!filter||x.status===filter)&&(!search||[x.title,x.summary,x.content,x.kind,x.sourceRef].join(' ').toLocaleLowerCase().includes(search)));
    root.querySelector<HTMLElement>('#memoryList')!.innerHTML=rows.map(x=>`<article class="knowledge-item"><h3>${esc(x.title)}</h3><p class="status">${esc(x.kind)} · ${esc(x.status)} · v${x.version} · ${esc(x.visibility)} · ${esc(x.updatedAt?.slice(0,10))}</p><p>${esc(x.summary||x.content.slice(0,170))}</p><p class="status">Source: ${esc(x.sourceRef||x.sourceKind)}</p><div class="row wrap"><button class="ghost" data-mem-action="edit" data-mem-id="${esc(x.id)}">Edit</button><button class="ghost" data-mem-action="versions" data-mem-id="${esc(x.id)}">Versions</button>${ownerMode&&x.status==='candidate'?`<button class="primary" data-mem-action="approve" data-mem-id="${esc(x.id)}">Approve</button>`:''}${x.status==='candidate'?`<button class="ghost" data-mem-action="reject" data-mem-id="${esc(x.id)}">Reject</button>`:''}<button class="ghost" data-mem-action="${x.status==='archived'?'restore':'archive'}" data-mem-id="${esc(x.id)}">${x.status==='archived'?'Restore':'Archive'}</button><button class="ghost" data-mem-action="delete" data-mem-id="${esc(x.id)}">Delete permanently</button></div></article>`).join('')||'<p class="status">No matching memories.</p>';
    root.querySelectorAll<HTMLElement>('[data-mem-action]').forEach(b=>b.onclick=async()=>{
      const x=items.find(r=>r.id===b.dataset.memId);if(!x)return;
      const action=b.dataset.memAction||'';
      if(action==='edit'){
        selected=x;input('memTitle').value=x.title;input('memContent').value=x.content;input('memSummary').value=x.summary||'';input('memKind').value=x.kind;input('memProject').value=x.projectId||'';input('memSource').value=x.sourceRef||'';input('memTags').value=(x.tags||[]).join(', ');if(ownerMode)input('memVisibility').value=x.visibility;else {const cb=root.querySelector<HTMLInputElement>('#memConfirm');if(cb)cb.checked=false;}
        root.querySelector<HTMLElement>('#memoryFormTitle')!.textContent=`Edit memory · version ${x.version}`;root.scrollTo({top:0,behavior:'smooth'});return;
      }
      try{
        if(action==='versions'){
          const d=await api.get(`/api/memory?action=versions&id=${encodeURIComponent(x.id)}`);
          const versions=d.versions||[];status().textContent=versions.map((v:any)=>`v${v.version} · ${v.status} · ${v.changedAt}: ${v.title}`).join(' | ')||'No earlier versions.';return;
        }
        if(action==='delete'){
          if(!confirm(`PERMANENTLY delete "${x.title}" and its versions? This cannot be undone.`))return;
          await api.del(`/api/memory?id=${encodeURIComponent(x.id)}&version=${x.version}`);
        }else if(action==='restore'){
          const d=await api.get(`/api/memory?action=versions&id=${encodeURIComponent(x.id)}`);
          const versions=d.versions||[];
          if(!versions.length){status().textContent='No previous version available. Edit or create a new candidate.';return;}
          const v=prompt(`Restore which version as a Candidate? Available: ${versions.map((r:any)=>r.version).join(', ')}`);
          if(!v)return;
          await api.post('/api/memory',{action:'restore',id:x.id,version:x.version,restoreVersion:Number(v)});
        }else if(action==='approve'){
          if(!confirm(`Have you checked the evidence for "${x.title}"? This will make it active for AI retrieval.`))return;
          const evidence=x.kind==='fact'&&!x.sourceRef?prompt('Enter an original-source URL or verifiable reference before approving:')||'':'';
          if(x.kind==='fact'&&!x.sourceRef&&!evidence){status().textContent='Fact approval requires evidence.';return;}
          await api.post('/api/memory',{action,id:x.id,version:x.version,evidence});
        }else await api.post('/api/memory',{action,id:x.id,version:x.version});
        await renderMemory(root,ownerMode);
      }catch(e){status().textContent=e instanceof Error?e.message:String(e)}
    });
  };
  input('memSearch').oninput=refreshList;
  root.querySelectorAll<HTMLElement>('[data-memory-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.memoryFilter||'';refreshList()});
  root.querySelector<HTMLElement>('#memReset')!.onclick=reset;
  root.querySelector<HTMLElement>('#memSave')!.onclick=async()=>{
    const item={title:input('memTitle').value,content:input('memContent').value,summary:input('memSummary').value,kind:input('memKind').value,projectId:input('memProject').value,sourceRef:input('memSource').value,tags:input('memTags').value.split(',').map(v=>v.trim()).filter(Boolean),sourceKind:ownerMode?'owner-explicit':'user-explicit',visibility:ownerMode?input('memVisibility').value:'private',confirmExplicit:!ownerMode&&Boolean((root.querySelector<HTMLInputElement>('#memConfirm'))?.checked)};
    status().textContent='Saving to private online database…';
    try{if(selected)await api.patch('/api/memory',{id:selected.id,version:selected.version,item});else await api.post('/api/memory',{action:'create',item});await renderMemory(root,ownerMode)}catch(e){status().textContent=e instanceof Error?e.message:String(e)}
  };
  root.querySelector<HTMLElement>('#memExport')!.onclick=()=>{const blob=new Blob([JSON.stringify({schema:'aethex-memory-v1',items},null,2)],{type:'application/json'}),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='aethex-memory-export.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)};
  if(ownerMode)root.querySelector<HTMLElement>('#memLegacy')!.onclick=async()=>{
    if(!confirm('Import legacy owner training into private online memory as UNVERIFIED Candidates? No automatic approvals.'))return;
    status().textContent='Importing legacy records as candidates…';let added=0,skipped=0;
    try{const d=await api.get('/api/owner-training');for(const old of (d.items||[]).slice(0,100)){
      if(!old.content){skipped++;continue;}
      const kind=old.type==='instruction'?'policy':old.type==='example'?'lesson':'fact';
      try{await api.post('/api/memory',{action:'create',item:{title:old.title,content:old.content,summary:old.summary,kind,sourceRef:old.source||'Legacy owner training',sourceKind:'legacy-owner-training',tags:old.tags||[],visibility:old.visibility==='owner-only'?'private':'public-ai'}});added++}catch{skipped++}
    }status().textContent=`Legacy import: ${added} candidate(s) created; ${skipped} skipped. Review before approval. Refresh to view.`}
    catch(e){status().textContent=e instanceof Error?e.message:String(e)}
  };
  refreshList();
 }catch(e){root.innerHTML=`<section class="panel"><h2>Private online memory unavailable</h2><p>${esc(e instanceof Error?e.message:String(e))}</p><p>Memory is never silently saved to this browser. Sign in, or configure the private Supabase database and Netlify server secrets.</p></section>`}
}
