// AethexFlow Cloudflare Pages advanced-mode application gateway.
// Cloudflare owns the public frontend and the user-facing API surface.
// Supabase Auth + PostgREST provide identity and RLS-protected persistence.
const json=(status,body,extra={})=>{
  const headers=new Headers({'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra});
  return new Response(JSON.stringify(body),{status,headers});
};
const privatePage=p=>/^(?:\/account|\/settings|\/projects|\/library|\/memory|\/automations|\/my-workspace|\/chat|\/team|\/owner|\/admin)(?:\/|$)/.test(p);
const csp="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://assets.lemonsqueezy.com https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https: http://127.0.0.1:47321; frame-src 'self' https://www.photopea.com blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
function secureAssetResponse(response,url){
  const headers=new Headers(response.headers);
  headers.set('x-content-type-options','nosniff');
  headers.set('referrer-policy','strict-origin-when-cross-origin');
  headers.set('permissions-policy','camera=(self), microphone=(self), geolocation=()');
  if(!headers.has('content-security-policy'))headers.set('content-security-policy',csp);
  if(privatePage(url.pathname)){headers.set('x-robots-tag','noindex, nofollow, noarchive');headers.set('cache-control','no-store');}
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function serveAsset(req,env,url){
  let r=await env.ASSETS.fetch(req);
  if(r.status===404&&['GET','HEAD'].includes(req.method)&&(!url.pathname.includes('.')||url.pathname.endsWith('.html'))){
    const legal=new Set(['/privacy','/terms','/data-deletion','/cookie-policy','/refund-policy']);
    const route=legal.has(url.pathname.replace(/\/$/,''))?url.pathname.replace(/\/$/,'')+'/index.html':'/index.html';
    r=await env.ASSETS.fetch(new Request(new URL(route,url),req));
  }
  return secureAssetResponse(r,url);
}
function cfg(env){
  const base=String(env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL||'https://rdwjmyoqtyjlwjujofir.supabase.co').replace(/\/$/,'');
  const key=String(env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY||env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'sb_publishable_5ocWy82gJ0DJTaoNOIqAyg_3axAWykA');
  if(!/^https:\/\/[-a-z0-9]+\.supabase\.co$/i.test(base)||!key)return null;
  return {base,key};
}
const cookies=req=>Object.fromEntries(String(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf('=');return [decodeURIComponent(i<0?x:x.slice(0,i)),decodeURIComponent(i<0?'':x.slice(i+1))]}));
const cookie=(name,value,maxAge)=>`${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function withCookies(response,list=[]){const h=new Headers(response.headers);for(const c of list)h.append('set-cookie',c);return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});}
async function sbAuth(env,path,{method='GET',body,token}={}){
  const c=cfg(env);if(!c)return {ok:false,status:503,data:{error:'Cloudflare Supabase bindings are not configured.',code:'SUPABASE_NOT_CONFIGURED'}};
  const headers={'apikey':c.key,'content-type':'application/json'};
  if(token)headers.authorization=`Bearer ${token}`;
  let r;
  try{r=await fetch(c.base+'/auth/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});}catch{return {ok:false,status:502,data:{error:'Supabase authentication service is unreachable.',code:'SUPABASE_UNREACHABLE'}}}
  const text=await r.text();let data={};try{data=text?JSON.parse(text):{}}catch{data={error:text||'Authentication request failed.'}}
  return {ok:r.ok,status:r.status,data};
}
async function session(req,env){
  const jar=cookies(req), access=jar.aethex_access||'', refresh=jar.aethex_refresh||'';
  if(access){
    const u=await sbAuth(env,'user',{token:access});
    if(u.ok&&u.data?.id)return {user:u.data,access,refresh,setCookies:[]};
  }
  if(refresh){
    const r=await sbAuth(env,'token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refresh}});
    if(r.ok&&r.data?.access_token&&r.data?.user){
      return {user:r.data.user,access:r.data.access_token,refresh:r.data.refresh_token||refresh,setCookies:[cookie('aethex_access',r.data.access_token,Math.max(300,Number(r.data.expires_in)||3600)),cookie('aethex_refresh',r.data.refresh_token||refresh,2592000)]};
    }
  }
  return {user:null,access:'',refresh:'',setCookies:[]};
}
async function rest(env,sess,path,{method='GET',body,prefer='return=representation'}={}){
  const c=cfg(env);if(!c)return {ok:false,status:503,data:{error:'Cloudflare Supabase bindings are not configured.',code:'SUPABASE_NOT_CONFIGURED'}};
  if(!sess?.access)return {ok:false,status:401,data:{error:'Sign in required.',code:'AUTH_REQUIRED'}};
  const headers={'apikey':c.key,'authorization':`Bearer ${sess.access}`,'content-type':'application/json','accept':'application/json','prefer':prefer};
  let r;try{r=await fetch(c.base+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});}catch{return {ok:false,status:502,data:{error:'Supabase data service is unreachable.',code:'SUPABASE_UNREACHABLE'}}}
  const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
  return {ok:r.ok,status:r.status,data};
}
function ownerEmails(env){return String(env.AETHEX_OWNER_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)}\nfunction accountShape(env,u){const email=String(u.email||'');return {id:u.id,email,email,emailVerified:Boolean(u.email_confirmed_at||u.confirmed_at),plan:'free',role:ownerEmails(env).includes(email.toLowerCase())?'owner':'user',createdAt:u.created_at||''};}
async function accountAuth(req,env){
  if(req.method==='GET'){
    const s=await session(req,env);
    const res=json(200,{ok:true,authenticated:Boolean(s.user),account:s.user?accountShape(env,s.user):null,publicSignupAllowed:true,googleLoginConfigured:false,provider:'supabase'});
    return withCookies(res,s.setCookies);
  }
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({})), action=String(body.action||'');
  if(action==='login'){
    const r=await sbAuth(env,'token?grant_type=password',{method:'POST',body:{email:String(body.email||'').trim(),password:String(body.password||'')}});
    if(!r.ok)return json(r.status,{ok:false,error:r.data?.error_description||r.data?.msg||r.data?.error||'Sign in failed.',code:r.data?.error_code||'AUTH_FAILED'});
    return withCookies(json(200,{ok:true,authenticated:true,account:accountShape(env,r.data.user)}),[cookie('aethex_access',r.data.access_token,Math.max(300,Number(r.data.expires_in)||3600)),cookie('aethex_refresh',r.data.refresh_token,2592000)]);
  }
  if(action==='signup'){
    const origin=new URL(req.url).origin;
    const r=await sbAuth(env,'signup',{method:'POST',body:{email:String(body.email||'').trim(),password:String(body.password||''),options:{emailRedirectTo:origin+'/account?verified=1'}}});
    if(!r.ok)return json(r.status,{ok:false,error:r.data?.msg||r.data?.error_description||r.data?.error||'Account creation failed.',code:r.data?.error_code||'SIGNUP_FAILED'});
    const hasSession=Boolean(r.data?.access_token&&r.data?.refresh_token);
    const res=json(201,{ok:true,authenticated:hasSession,emailVerificationRequired:!hasSession,emailSent:!hasSession,account:r.data?.user?accountShape(env,r.data.user):null});
    return hasSession?withCookies(res,[cookie('aethex_access',r.data.access_token,Math.max(300,Number(r.data.expires_in)||3600)),cookie('aethex_refresh',r.data.refresh_token,2592000)]):res;
  }
  if(action==='logout'){
    const s=await session(req,env);if(s.access)await sbAuth(env,'logout',{method:'POST',token:s.access});
    return withCookies(json(200,{ok:true}),[cookie('aethex_access','',0),cookie('aethex_refresh','',0)]);
  }
  if(action==='forgot-password'){
    const c=cfg(env);if(!c)return json(503,{ok:false,error:'Cloudflare Supabase bindings are not configured.'});
    const email=String(body.email||'').trim(),origin=new URL(req.url).origin;
    const r=await sbAuth(env,'recover',{method:'POST',body:{email,redirect_to:origin+'/account'}});
    return r.ok?json(200,{ok:true}):json(r.status,{ok:false,error:r.data?.msg||r.data?.error||'Password reset request failed.'});
  }
  if(action==='resend-verification'){
    const r=await sbAuth(env,'resend',{method:'POST',body:{type:'signup',email:String(body.email||'').trim()}});
    return r.ok?json(200,{ok:true,emailSent:true}):json(r.status,{ok:false,error:r.data?.msg||r.data?.error||'Verification request failed.'});
  }
  return json(400,{ok:false,error:'Unsupported account action.',code:'UNSUPPORTED_AUTH_ACTION'});
}
function memoryMap(row){
  const m=row.metadata||{};
  return {id:row.id,title:row.title||'',content:row.content||'',summary:String(m.summary||''),kind:String(m.kind||'fact'),status:row.status||'approved',visibility:String(m.visibility||'private'),version:Number(m.version||1),scope:'user',sourceRef:row.source_ref||'',sourceKind:row.source_type||'manual',tags:Array.isArray(row.tags)?row.tags:[],projectId:String(m.projectId||''),updatedAt:row.updated_at||row.created_at||''};
}
async function memoryApi(req,env){
  const s=await session(req,env);if(!s.user)return withCookies(json(401,{ok:false,error:'Sign in to manage private memory.',code:'AUTH_REQUIRED'}),s.setCookies);
  const u=new URL(req.url),action=u.searchParams.get('action')||'';
  if(req.method==='GET'){
    if(action==='status')return withCookies(json(200,{ok:true,online:true,configured:Boolean(cfg(env)),scope:'user'}),s.setCookies);
    if(action==='versions')return withCookies(json(200,{ok:true,versions:[]}),s.setCookies);
    const r=await rest(env,s,'aethex_memories?select=*&order=updated_at.desc&limit=200');
    return withCookies(r.ok?json(200,{ok:true,scope:'user',items:(r.data||[]).map(memoryMap)}):json(r.status,{ok:false,error:r.data?.message||'Memory unavailable.'}),s.setCookies);
  }
  if(req.method==='POST'){
    const body=await req.json().catch(()=>({}));
    if(body.action==='create'){
      const i=body.item||{},row={user_id:s.user.id,scope:'personal',status:'approved',title:String(i.title||'Untitled').slice(0,160),content:String(i.content||'').slice(0,14000),tags:Array.isArray(i.tags)?i.tags.slice(0,20):[],source_type:String(i.sourceKind||'manual').slice(0,60),source_ref:String(i.sourceRef||'').slice(0,450)||null,metadata:{summary:String(i.summary||'').slice(0,1200),kind:String(i.kind||'fact'),visibility:'private',projectId:String(i.projectId||''),version:1}};
      const r=await rest(env,s,'aethex_memories',{method:'POST',body:row});const item=Array.isArray(r.data)?r.data[0]:r.data;
      return withCookies(r.ok?json(201,{ok:true,item:memoryMap(item)}):json(r.status,{ok:false,error:r.data?.message||'Could not save memory.'}),s.setCookies);
    }
    const id=String(body.id||'').replace(/[^0-9a-f-]/gi,'');if(!id)return json(400,{ok:false,error:'Memory ID required.'});
    const status=body.action==='archive'?'archived':body.action==='reject'?'rejected':body.action==='restore'?'approved':body.action==='approve'?'approved':null;
    if(!status)return json(400,{ok:false,error:'Unsupported memory action.'});
    const r=await rest(env,s,`aethex_memories?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{status,updated_at:new Date().toISOString()}});
    const item=Array.isArray(r.data)?r.data[0]:r.data;return withCookies(r.ok?json(200,{ok:true,item:item?memoryMap(item):null}):json(r.status,{ok:false,error:r.data?.message||'Memory update failed.'}),s.setCookies);
  }
  if(req.method==='PATCH'){
    const body=await req.json().catch(()=>({})),id=String(body.id||'').replace(/[^0-9a-f-]/gi,''),i=body.item||{};
    const patch={title:String(i.title||'').slice(0,160),content:String(i.content||'').slice(0,14000),tags:Array.isArray(i.tags)?i.tags.slice(0,20):[],source_type:String(i.sourceKind||'manual').slice(0,60),source_ref:String(i.sourceRef||'').slice(0,450)||null,metadata:{summary:String(i.summary||'').slice(0,1200),kind:String(i.kind||'fact'),visibility:'private',projectId:String(i.projectId||''),version:Number(body.version||1)+1},updated_at:new Date().toISOString()};
    const r=await rest(env,s,`aethex_memories?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:patch});const item=Array.isArray(r.data)?r.data[0]:r.data;
    return withCookies(r.ok?json(200,{ok:true,item:item?memoryMap(item):null}):json(r.status,{ok:false,error:r.data?.message||'Memory update failed.'}),s.setCookies);
  }
  if(req.method==='DELETE'){
    const id=String(u.searchParams.get('id')||'').replace(/[^0-9a-f-]/gi,'');const r=await rest(env,s,`aethex_memories?id=eq.${encodeURIComponent(id)}`,{method:'DELETE'});
    return withCookies(r.ok?json(200,{ok:true,deleted:true}):json(r.status,{ok:false,error:r.data?.message||'Memory delete failed.'}),s.setCookies);
  }
  return json(405,{ok:false,error:'Method not allowed.'});
}
async function automationsApi(req,env){
  const s=await session(req,env);if(!s.user)return withCookies(json(401,{ok:false,error:'Sign in to use automations.',code:'AUTH_REQUIRED'}),s.setCookies);
  const u=new URL(req.url), id=(u.pathname.split('/api/automation/jobs/')[1]||'').replace(/[^0-9a-f-]/gi,'');
  if(req.method==='GET'){
    const r=await rest(env,s,'aethex_automation_jobs?select=*&order=created_at.desc&limit=100');
    return withCookies(r.ok?json(200,{ok:true,jobs:r.data||[]}):json(r.status,{ok:false,error:r.data?.message||'Automations unavailable.'}),s.setCookies);
  }
  if(req.method==='POST'){
    const b=await req.json().catch(()=>({}));const row={user_id:s.user.id,name:String(b.name||'Untitled automation').slice(0,140),task:String(b.task||'').slice(0,12000),schedule_type:String(b.repeat||b.scheduleType||'once').toLowerCase(),first_run:b.firstRun||b.first_run||null,status:'draft',metadata:b.metadata||{}};
    const r=await rest(env,s,'aethex_automation_jobs',{method:'POST',body:row});return withCookies(r.ok?json(201,{ok:true,job:Array.isArray(r.data)?r.data[0]:r.data}):json(r.status,{ok:false,error:r.data?.message||'Could not create automation.'}),s.setCookies);
  }
  if(req.method==='DELETE'&&id){const r=await rest(env,s,`aethex_automation_jobs?id=eq.${encodeURIComponent(id)}`,{method:'DELETE'});return withCookies(r.ok?json(200,{ok:true,deleted:true}):json(r.status,{ok:false,error:r.data?.message||'Could not delete automation.'}),s.setCookies);}
  return json(405,{ok:false,error:'Method not allowed.'});
}
async function ensureWorkspace(env,s){
  let r=await rest(env,s,'aethex_workspaces?select=*&order=created_at.asc&limit=1');
  if(r.ok&&Array.isArray(r.data)&&r.data[0])return r.data[0];

  const pending=await rest(env,s,'aethex_team_invites?status=eq.pending&select=*&order=created_at.asc&limit=1');
  const invite=pending.ok&&Array.isArray(pending.data)?pending.data[0]:null;
  if(invite){
    const join=await rest(env,s,'aethex_workspace_members',{method:'POST',body:{workspace_id:invite.workspace_id,user_id:s.user.id,role:invite.role}});
    if(join.ok){
      await rest(env,s,`aethex_team_invites?id=eq.${encodeURIComponent(invite.id)}`,{method:'DELETE'});
      const joined=await rest(env,s,`aethex_workspaces?id=eq.${encodeURIComponent(invite.workspace_id)}&select=*&limit=1`);
      if(joined.ok&&Array.isArray(joined.data)&&joined.data[0])return joined.data[0];
    }
  }

  r=await rest(env,s,'aethex_workspaces',{method:'POST',body:{owner_id:s.user.id,name:'My Team',visibility:'private',metadata:{createdBy:'cloudflare'}}});
  if(!r.ok)return null;const w=Array.isArray(r.data)?r.data[0]:r.data;
  if(w?.id)await rest(env,s,'aethex_workspace_members',{method:'POST',body:{workspace_id:w.id,user_id:s.user.id,role:'owner'}});
  return w;
}
async function currentMembership(env,s,workspaceId){
  const r=await rest(env,s,`aethex_workspace_members?workspace_id=eq.${encodeURIComponent(workspaceId)}&user_id=eq.${encodeURIComponent(s.user.id)}&select=*&limit=1`);
  return r.ok&&Array.isArray(r.data)?r.data[0]||null:null;
}
async function teamApi(req,env){
  const s=await session(req,env);if(!s.user)return withCookies(json(401,{ok:false,error:'Sign in to open Team.',code:'AUTH_REQUIRED'}),s.setCookies);
  const w=await ensureWorkspace(env,s);if(!w)return withCookies(json(503,{ok:false,error:'Could not create or load your team workspace.'}),s.setCookies);
  const p=new URL(req.url).pathname;
  if(p==='/api/team/members'){
    const membership=await currentMembership(env,s,w.id);
    if(!membership)return withCookies(json(403,{ok:false,error:'Team membership is required.',code:'TEAM_MEMBERSHIP_REQUIRED'}),s.setCookies);
    if(req.method==='GET'){
      const [mr,ir]=await Promise.all([
        rest(env,s,`aethex_workspace_members?workspace_id=eq.${encodeURIComponent(w.id)}&select=*&order=created_at.asc`),
        rest(env,s,`aethex_team_invites?workspace_id=eq.${encodeURIComponent(w.id)}&status=eq.pending&select=*&order=created_at.asc`)
      ]);
      if(!mr.ok)return withCookies(json(mr.status,{ok:false,error:mr.data?.message||'Members unavailable.'}),s.setCookies);
      const joined=(mr.data||[]).map(x=>({userId:x.user_id,role:x.role,joinedAt:x.created_at}));
      const invited=(ir.ok?ir.data||[]:[]).map(x=>({inviteId:x.id,email:x.invite_email,role:x.role,invitedAt:x.created_at,joinedAt:null}));
      return withCookies(json(200,{ok:true,workspace:w,membership,members:[...joined,...invited],flags:{allowedBuilderRoles:['owner','admin','developer'],maxTeamMembersDefault:5,maxCustomToolsPerTeam:10},paymentGateway:{status:'off'}}),s.setCookies);
    }
    if(req.method==='POST'){
      if(!['owner','admin'].includes(String(membership.role||'')))return withCookies(json(403,{ok:false,error:'Admin role required to manage team members.',code:'TEAM_ADMIN_REQUIRED'}),s.setCookies);
      const b=await req.json().catch(()=>({})),email=String(b.email||'').trim().toLowerCase(),role=['viewer','developer','admin'].includes(String(b.role||''))?String(b.role):'viewer';
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return withCookies(json(400,{ok:false,error:'Enter a valid member email.'}),s.setCookies);
      const existing=await rest(env,s,`aethex_team_invites?workspace_id=eq.${encodeURIComponent(w.id)}&invite_email=eq.${encodeURIComponent(email)}&select=*&limit=1`);
      if(!(existing.ok&&Array.isArray(existing.data)&&existing.data[0])){
        const [membersCount,invitesCount]=await Promise.all([
          rest(env,s,`aethex_workspace_members?workspace_id=eq.${encodeURIComponent(w.id)}&select=user_id`),
          rest(env,s,`aethex_team_invites?workspace_id=eq.${encodeURIComponent(w.id)}&status=eq.pending&select=id`)
        ]);
        const used=(Array.isArray(membersCount.data)?membersCount.data.length:0)+(Array.isArray(invitesCount.data)?invitesCount.data.length:0);
        if(used>=5)return withCookies(json(403,{ok:false,error:'Team seat limit reached.'}),s.setCookies);
      }
      const rr=await rest(env,s,`aethex_team_invites?on_conflict=workspace_id,invite_email`,{method:'POST',body:{workspace_id:w.id,invited_by:s.user.id,invite_email:email,role,status:'pending'},prefer:'resolution=merge-duplicates,return=representation'});
      const item=Array.isArray(rr.data)?rr.data[0]:rr.data;
      return withCookies(rr.ok?json(200,{ok:true,member:item?{inviteId:item.id,email:item.invite_email,role:item.role,invitedAt:item.created_at,joinedAt:null}:null}):json(rr.status,{ok:false,error:rr.data?.message||'Could not save team invite.'}),s.setCookies);
    }
    return withCookies(json(405,{ok:false,error:'Method not allowed.'}),s.setCookies);
  }
  if(p==='/api/team/tools'){
    if(req.method==='GET'){const r=await rest(env,s,`aethex_team_tools?workspace_id=eq.${w.id}&select=*&order=created_at.desc`);const tools=(r.data||[]).map(x=>({id:x.id,toolName:x.tool_name,toolSlug:x.tool_slug,accessLevel:x.access_level,isActive:x.is_active,executionScript:x.execution_script}));return withCookies(r.ok?json(200,{ok:true,workspace:w,tools,flags:{allowedBuilderRoles:['owner','admin','developer'],maxCustomToolsPerTeam:10}}):json(r.status,{ok:false,error:r.data?.message||'Team tools unavailable.'}),s.setCookies);}
    if(req.method==='POST'){const membership=await currentMembership(env,s,w.id);if(!membership||!['owner','admin','developer'].includes(String(membership.role||'')))return withCookies(json(403,{ok:false,error:'Builder role required to create team tools.',code:'TEAM_BUILDER_REQUIRED'}),s.setCookies);const b=await req.json().catch(()=>({}));const name=String(b.toolName||'Team tool').slice(0,100),slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80)||'tool';const r=await rest(env,s,'aethex_team_tools',{method:'POST',body:{workspace_id:w.id,created_by:s.user.id,tool_name:name,tool_slug:slug+'-'+Date.now().toString(36),execution_script:b.executionScript||{},access_level:'team_only',is_active:true}});return withCookies(r.ok?json(201,{ok:true,tool:Array.isArray(r.data)?r.data[0]:r.data}):json(r.status,{ok:false,error:r.data?.message||'Could not create team tool.'}),s.setCookies);}
  }
  if(p==='/api/team/feed'){
    if(req.method==='GET'){const r=await rest(env,s,`aethex_team_feed?workspace_id=eq.${w.id}&select=*&order=created_at.desc&limit=100`);const feed=(r.data||[]).map(x=>({id:x.id,userId:x.user_id,type:x.type,text:x.text,toolId:x.tool_id,createdAt:x.created_at}));return withCookies(r.ok?json(200,{ok:true,workspace:w,feed}):json(r.status,{ok:false,error:r.data?.message||'Team feed unavailable.'}),s.setCookies);}
    if(req.method==='POST'){const b=await req.json().catch(()=>({}));const text=String(b.text||'').trim().slice(0,4000);if(!text)return withCookies(json(400,{ok:false,error:'Team post cannot be empty.'}),s.setCookies);const type=['message','announcement','tool_discussion','approval_note'].includes(String(b.type||''))?String(b.type):'message';const r=await rest(env,s,'aethex_team_feed',{method:'POST',body:{workspace_id:w.id,user_id:s.user.id,type,text}});return withCookies(r.ok?json(201,{ok:true,item:Array.isArray(r.data)?r.data[0]:r.data}):json(r.status,{ok:false,error:r.data?.message||'Could not post to team feed.'}),s.setCookies);}
  }
  if(p==='/api/team/tools/run'&&req.method==='POST'){
    const b=await req.json().catch(()=>({}));const r=await rest(env,s,`aethex_team_tools?id=eq.${encodeURIComponent(String(b.toolId||''))}&workspace_id=eq.${w.id}&select=*&limit=1`);const tool=Array.isArray(r.data)?r.data[0]:null;
    if(!r.ok||!tool)return withCookies(json(404,{ok:false,error:'Team tool not found.'}),s.setCookies);
    const template=String(tool.execution_script?.promptTemplate||'{{topic}}'),topic=String(b.input?.topic||'');return withCookies(json(200,{ok:true,result:{output:{prompt:template.replace(/\{\{topic\}\}/g,topic)}}}),s.setCookies);
  }
  return withCookies(json(405,{ok:false,error:'Unsupported team action.'}),s.setCookies);
}
async function userToolLinksApi(req,env){
  const s=await session(req,env);if(!s.user)return withCookies(json(401,{ok:false,error:'Sign in to use private Aethex tools.',code:'AUTH_REQUIRED'}),s.setCookies);
  const key='private_tool_links';
  const load=async()=>{const r=await rest(env,s,`aethex_app_settings?user_id=eq.${encodeURIComponent(s.user.id)}&setting_key=eq.${key}&select=*&limit=1`);const row=r.ok&&Array.isArray(r.data)?r.data[0]||null:null;const links=Array.isArray(row?.setting_value?.links)?row.setting_value.links:[];return {r,row,links};};
  if(req.method==='GET'){const x=await load();return withCookies(x.r.ok?json(200,{ok:true,links:x.links.map(v=>({id:v.id,toolName:v.toolName,toolSlug:'aethex-native',authType:'aethex-native',credentialStatus:'no external credential',paymentMode:'aethex-native',createdAt:v.createdAt,updatedAt:v.updatedAt,status:v.status||'ready'}))}):json(x.r.status,{ok:false,error:x.r.data?.message||'Private tools unavailable.'}),s.setCookies);}
  if(req.method!=='POST')return withCookies(json(405,{ok:false,error:'Method not allowed.'}),s.setCookies);
  const b=await req.json().catch(()=>({}));
  if(b.endpoint||b.url||b.secret||b.apiKey||b.api_key||b.authType)return withCookies(json(400,{ok:false,error:'External endpoints and credentials are disabled. Use a native Aethex capability.'}),s.setCookies);
  const x=await load();if(!x.r.ok)return withCookies(json(x.r.status,{ok:false,error:x.r.data?.message||'Private tools unavailable.'}),s.setCookies);
  let links=[...x.links],result=null;
  if(String(b.action||'link')==='remove'){
    const id=String(b.id||b.linkId||'');links=links.filter(v=>String(v.id)!==id);result={removed:true,id};
  }else{
    const toolName=String(b.toolName||b.name||'').trim().slice(0,120),nativePrompt=String(b.nativePrompt||'').trim().slice(0,6000);
    if(!toolName||!nativePrompt)return withCookies(json(400,{ok:false,error:'toolName and nativePrompt are required.'}),s.setCookies);
    const now=new Date().toISOString(),id=String(b.id||crypto.randomUUID()),prior=links.find(v=>String(v.id)===id);
    const next={id,toolName,nativePrompt,status:'ready',createdAt:prior?.createdAt||now,updatedAt:now};
    links=[next,...links.filter(v=>String(v.id)!==id)].slice(0,100);result={id,toolName,toolSlug:'aethex-native',authType:'aethex-native',credentialStatus:'no external credential',paymentMode:'aethex-native',createdAt:next.createdAt,updatedAt:next.updatedAt,status:'ready'};
  }
  let saved;
  if(x.row)saved=await rest(env,s,`aethex_app_settings?id=eq.${encodeURIComponent(x.row.id)}`,{method:'PATCH',body:{setting_value:{links},updated_at:new Date().toISOString()}});
  else saved=await rest(env,s,'aethex_app_settings',{method:'POST',body:{user_id:s.user.id,setting_key:key,setting_value:{links}}});
  if(!saved.ok)return withCookies(json(saved.status,{ok:false,error:saved.data?.message||'Could not save private tool.'}),s.setCookies);
  return withCookies(json(200,{ok:true,link:result,removed:String(b.action||'')==='remove'?result:undefined}),s.setCookies);
}
const publicTools=[
 {id:'youtube-channel-audit',title:'Aethex YouTube Audit',description:'Public-data YouTube channel audit.',status:'beta',category:'research',enabled:true},
 {id:'website-health-check',title:'Website Health Check',description:'SEO, trust, accessibility and machine-readability checks.',status:'beta',category:'research',enabled:true},
 {id:'shorts-creator',title:'Shorts Creator',description:'Local 9:16 editing and export.',status:'local',category:'creative',enabled:true},
 {id:'dubbing-studio',title:'Dubbing Studio',description:'Local rights-safe dubbing workflow.',status:'local',category:'creative',enabled:true},
 {id:'rights-safe-audio-studio',title:'Rights-Safe Audio Studio',description:'Local audio processing.',status:'local',category:'creative',enabled:true}
];
function publicUrl(raw){try{const u=new URL(String(raw||''));if(!['http:','https:'].includes(u.protocol))return null;if(/^(localhost|127\.|0\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?)/i.test(u.hostname))return null;return u}catch{return null}}
async function websiteHealth(input){
  const u=publicUrl(input?.url);if(!u)return {status:400,body:{ok:false,error:'Enter a valid public http(s) URL.'}};
  let r;try{r=await fetch(u.toString(),{headers:{'user-agent':'AethexFlow-WebsiteHealth/1.0'},redirect:'follow'});}catch{return {status:502,body:{ok:false,error:'Could not reach that website.'}}}
  const html=(await r.text()).slice(0,1000000),h=r.headers;
  const tests=[
    ['HTTPS',u.protocol==='https:','Uses HTTPS.','Use HTTPS for transport security.'],
    ['Title',/<title[^>]*>[^<]{3,}</title>/i.test(html),'A page title is present.','Add a descriptive <title>.'],
    ['Description',/<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}["']/i.test(html)||/<meta[^>]+content=["'][^"']{20,}["'][^>]+name=["']description["']/i.test(html),'Meta description found.','Add a useful meta description.'],
    ['H1',/<h1\b/i.test(html),'H1 found.','Add one clear primary heading.'],
    ['Main',/<main\b/i.test(html),'Main landmark found.','Add a semantic <main> landmark.'],
    ['Robots',/robots/i.test(html),'Robots metadata referenced.','Review robots metadata and robots.txt.'],
    ['CSP',Boolean(h.get('content-security-policy')),'CSP header found.','Consider a Content-Security-Policy header.'],
    ['NoSniff',/nosniff/i.test(h.get('x-content-type-options')||''),'nosniff enabled.','Set X-Content-Type-Options: nosniff.']
  ];
  const passed=tests.filter(x=>x[1]).length,score=Math.round(passed/tests.length*100);
  return {status:200,body:{ok:true,url:r.url,status:r.status,overall:score,scores:{seo:score,trust:score,accessibility:score,machineReadability:score,conversion:score},findings:tests.filter(x=>!x[1]).map(x=>({title:x[0],severity:'medium',detail:x[3]})),method:'AethexFlow lightweight public-page heuristic. No certification or private analytics.'}};
}
async function toolsApi(req,env){
  const u=new URL(req.url);
  if(u.pathname==='/api/tools/registry'&&req.method==='GET')return json(200,{ok:true,tools:publicTools});
  if(u.pathname==='/api/tools/run'&&req.method==='POST'){
    const b=await req.json().catch(()=>({}));if(b.toolId==='website-health-check'){const x=await websiteHealth(b.input);return json(x.status,x.body);}
    if(b.toolId==='youtube-channel-audit')return json(503,{ok:false,error:'YouTube Audit needs a Cloudflare YOUTUBE_API_KEY binding before live channel data can be queried.',code:'YOUTUBE_NOT_CONFIGURED'});
    return json(400,{ok:false,error:'This tool runs locally in the browser or through AethexFlow AI and does not use /api/tools/run.'});
  }
  return json(404,{ok:false,error:'Tool endpoint not found.'});
}
async function aiApi(req,env){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  const key=String(env.OPENAI_API_KEY||'');if(!key)return json(503,{ok:false,code:'AI_PROVIDER_NOT_CONFIGURED',error:'AI is not configured on Cloudflare. Add OPENAI_API_KEY as a Cloudflare secret; memory configuration is not required for chat.'});
  const b=await req.json().catch(()=>({}));const prompt=String(b.prompt||'').slice(0,30000),history=Array.isArray(b.messages)?b.messages.slice(-20).map(x=>({role:x.role==='assistant'?'assistant':'user',content:String(x.content||'').slice(0,12000)})):[];
  const model=String(env.OPENAI_MODEL||'gpt-4.1-mini');
  let r;try{r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{'authorization':`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({model,messages:[...history,{role:'user',content:prompt}],temperature:0.4})});}catch{return json(502,{ok:false,error:'AI provider is unreachable.',code:'AI_PROVIDER_UNREACHABLE'})}
  const d=await r.json().catch(()=>({}));if(!r.ok)return json(r.status,{ok:false,error:d?.error?.message||'AI provider request failed.',code:'AI_PROVIDER_ERROR'});
  return json(200,{ok:true,text:String(d?.choices?.[0]?.message?.content||''),provider:'openai',model});
}
async function imageApi(req,env){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  const key=String(env.OPENAI_API_KEY||'');if(!key)return json(503,{ok:false,code:'IMAGE_PROVIDER_NOT_CONFIGURED',error:'Image generation is not configured on Cloudflare. Add OPENAI_API_KEY or disable Image Studio until a provider is configured.'});
  const b=await req.json().catch(()=>({}));if(b.imageData)return json(501,{ok:false,code:'IMAGE_EDIT_NOT_ENABLED',error:'Cloudflare image editing is not enabled yet. Generation is available once the provider secret is configured.'});
  const requested=String(b.size||'1024x1024');const size=['1024x1024','1024x1536','1536x1024'].includes(requested)?requested:'1024x1024';
  let r;try{r=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',headers:{'authorization':`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({model:String(env.OPENAI_IMAGE_MODEL||'gpt-image-1'),prompt:String(b.prompt||'').slice(0,8000),size,quality:String(b.quality||'high')})});}catch{return json(502,{ok:false,error:'Image provider is unreachable.'})}
  const d=await r.json().catch(()=>({}));if(!r.ok)return json(r.status,{ok:false,error:d?.error?.message||'Image generation failed.'});
  const item=d?.data?.[0]||{};return json(200,{ok:true,dataUrl:item.b64_json?`data:image/png;base64,${item.b64_json}`:undefined,url:item.url,provider:'openai',model:String(env.OPENAI_IMAGE_MODEL||'gpt-image-1')});
}
async function routeApi(req,env){
  const p=new URL(req.url).pathname;
  if(p==='/api/account-auth')return accountAuth(req,env);
  if(p==='/api/account-plan')return json(200,{ok:true,plan:'free',entitlementVerified:false});
  if(p==='/api/public-config')return json(200,{ok:true,config:{identity:{appName:'AethexFlow AI',defaultTheme:'dark',accent:'red'},ui:{greeting:'What are you working on?',composerPlaceholder:'Message AethexFlow AI',sidebarMode:'simple',density:'comfortable',showCommandSearch:true,showPalestineHome:true,showWorkbenchDefault:false},features:{teamWorkspaces:true,memory:true,automations:true,tools:true,dashboard:true},auth:{publicSignup:true,emailVerification:true,googleLogin:false},voice:{enabled:false,liveEnabled:false},media:{imageGeneration:Boolean(env.OPENAI_API_KEY),imageUpscale:false,videoTools:true},planPriceUsd:0,checkoutUrl:'',supportEmail:'',homeTagline:'AI workspace for practical digital work.'}});
  if(p==='/api/memory')return memoryApi(req,env);
  if(p==='/api/automation/jobs'||p.startsWith('/api/automation/jobs/'))return automationsApi(req,env);
  if(p.startsWith('/api/team/'))return teamApi(req,env);
  if(p==='/api/user/tool-links')return userToolLinksApi(req,env);
  if(p.startsWith('/api/tools/'))return toolsApi(req,env);
  if(p==='/api/ai')return aiApi(req,env);
  if(p==='/api/image')return imageApi(req,env);
  if(p==='/__aethex_cf_gateway_health')return json(200,{ok:true,mode:'cloudflare-native',supabaseConfigured:Boolean(cfg(env)),aiConfigured:Boolean(env.OPENAI_API_KEY),productionIntegrationVerified:false});
  return json(404,{ok:false,error:'No Cloudflare API adapter is registered for this route.',code:'CLOUDFLARE_API_ROUTE_MISSING',path:p});
}
function privateRouteKind(pathname){
  if(/^(?:\/owner|\/admin)(?:\/|$)/.test(pathname))return 'owner';
  if(/^\/team(?:\/|$)/.test(pathname))return 'team';
  return '';
}
function protectedRedirect(url,next){
  const target=new URL('/account',url);
  target.searchParams.set('next',next);
  const h=new Headers({'location':target.toString(),'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'});
  return new Response(null,{status:302,headers:h});
}
async function serveProtectedPage(request,env,url,kind){
  const s=await session(request,env);
  if(!s.user)return withCookies(protectedRedirect(url,url.pathname+url.search),s.setCookies);
  if(kind==='owner'&&accountShape(env,s.user).role!=='owner'){
    return withCookies(json(404,{ok:false,error:'Not found.',code:'NOT_FOUND'}),s.setCookies);
  }
  return withCookies(await serveAsset(request,env,url),s.setCookies);
}
export default{
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname.startsWith('/api/')||url.pathname==='/__aethex_cf_gateway_health')return routeApi(request,env);
    const kind=privateRouteKind(url.pathname);
    if(kind)return serveProtectedPage(request,env,url,kind);
    return serveAsset(request,env,url);
  }
};