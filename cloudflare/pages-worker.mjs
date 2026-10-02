// AethexFlow Cloudflare-native application gateway.
// Public frontend + API adapters run on Cloudflare. Supabase provides Auth and RLS-protected data.
// The Supabase publishable key below is intentionally public; never place service-role credentials here.
const SUPABASE_URL='https://rdwjmyoqtyjlwjujofir.supabase.co';
const SUPABASE_KEY='sb_publishable_5ocWy82gJ0DJTaoNOIqAyg_3axAWykA';
const ACCESS_COOKIE='aethex_sb_at';
const REFRESH_COOKIE='aethex_sb_rt';
const ownerRoot='/vqxmtprnkswzfdhy';
const json=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra}});
const privatePage=p=>p===ownerRoot||p.startsWith(ownerRoot+'/')||/^(?:\/account|\/settings|\/projects|\/library|\/memory|\/automations|\/my-workspace|\/chat|\/team|\/admin)(?:\/|$)/.test(p);
const csp="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://assets.lemonsqueezy.com https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https: http://127.0.0.1:47321; frame-src 'self' https: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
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
  if(url.pathname===ownerRoot)return secureAssetResponse(new Response(null,{status:302,headers:{location:ownerRoot+'/studio'}}),url);
  let r=await env.ASSETS.fetch(req);
  const ownerHtml=url.pathname===ownerRoot+'/studio.html'||url.pathname===ownerRoot+'/safety.html';
  if(r.status===404&&['GET','HEAD'].includes(req.method)&&(!url.pathname.includes('.')||ownerHtml)){
    const legal=new Set(['/privacy','/terms','/data-deletion','/cookie-policy','/refund-policy']);
    const route=legal.has(url.pathname.replace(/\/$/,''))?url.pathname.replace(/\/$/,'')+'/index.html':'/index.html';
    r=await env.ASSETS.fetch(new Request(new URL(route,url),req));
  }
  return secureAssetResponse(r,url);
}
function cookies(req){
  const out={};
  for(const part of String(req.headers.get('cookie')||'').split(';')){
    const i=part.indexOf('=');if(i<1)continue;
    const k=part.slice(0,i).trim();const v=part.slice(i+1).trim();
    try{out[k]=decodeURIComponent(v)}catch{out[k]=v}
  }
  return out;
}
function cookieLine(name,value,maxAge){
  return `${name}=${encodeURIComponent(value||'')}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.max(0,Math.floor(maxAge||0))}`;
}
function authCookieHeaders(session){
  const h=new Headers();
  if(session?.access_token)h.append('set-cookie',cookieLine(ACCESS_COOKIE,session.access_token,session.expires_in||3600));
  if(session?.refresh_token)h.append('set-cookie',cookieLine(REFRESH_COOKIE,session.refresh_token,2592000));
  return h;
}
function clearCookieHeaders(){
  const h=new Headers();
  h.append('set-cookie',cookieLine(ACCESS_COOKIE,'',0));h.append('set-cookie',cookieLine(REFRESH_COOKIE,'',0));
  return h;
}
function withExtraHeaders(resp,extra){
  const h=new Headers(resp.headers);
  if(extra)for(const [k,v] of extra.entries())h.append(k,v);
  return new Response(resp.body,{status:resp.status,statusText:resp.statusText,headers:h});
}
async function sbAuth(path,init={}){
  const headers=new Headers(init.headers||{});headers.set('apikey',SUPABASE_KEY);headers.set('content-type','application/json');
  return fetch(SUPABASE_URL+path,{...init,headers});
}
async function sbUser(access){
  if(!access)return null;
  const r=await fetch(SUPABASE_URL+'/auth/v1/user',{headers:{apikey:SUPABASE_KEY,authorization:'Bearer '+access}});
  if(!r.ok)return null;return r.json();
}
async function session(req){
  const c=cookies(req);let access=c[ACCESS_COOKIE]||'',refresh=c[REFRESH_COOKIE]||'',user=await sbUser(access),fresh=null;
  if(!user&&refresh){
    const rr=await sbAuth('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:refresh})});
    if(rr.ok){fresh=await rr.json();access=fresh.access_token||'';refresh=fresh.refresh_token||refresh;user=fresh.user||await sbUser(access);}
  }
  return {user,access,refresh,fresh};
}
async function rest(path,access,init={}){
  const headers=new Headers(init.headers||{});headers.set('apikey',SUPABASE_KEY);headers.set('authorization','Bearer '+access);if(init.body&&!headers.has('content-type'))headers.set('content-type','application/json');
  return fetch(SUPABASE_URL+'/rest/v1/'+path,{...init,headers});
}
async function requireSession(req){
  const s=await session(req);if(!s.user)return {error:json(401,{ok:false,code:'AUTH_REQUIRED',error:'Sign in to continue.'}),session:s};
  return {session:s};
}
function publicAccount(user){return {id:user?.id||'',email:user?.email||'',emailVerified:Boolean(user?.email_confirmed_at),createdAt:user?.created_at||''}}
async function accountAuth(req,front){
  if(req.method==='GET'){
    const s=await session(req);let r=json(200,{ok:true,authenticated:Boolean(s.user),account:s.user?publicAccount(s.user):null,publicSignupAllowed:true,googleLoginConfigured:false});
    if(s.fresh)r=withExtraHeaders(r,authCookieHeaders(s.fresh));return r;
  }
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({})),action=String(body.action||'');
  if(action==='signup'){
    const email=String(body.email||'').trim(),password=String(body.password||'');
    if(!email||password.length<10)return json(400,{ok:false,error:'Use a valid email and a password of at least 10 characters.'});
    const rr=await sbAuth('/auth/v1/signup',{method:'POST',body:JSON.stringify({email,password,options:{emailRedirectTo:front.origin+'/account?verified=1'}})});
    const d=await rr.json().catch(()=>({}));if(!rr.ok)return json(rr.status,{ok:false,error:d.msg||d.error_description||d.message||'Account creation failed.'});
    const signupSession=d?.access_token?d:d?.session||null;
    let out=json(200,{ok:true,authenticated:Boolean(signupSession),account:d.user?publicAccount(d.user):null,emailVerificationRequired:!signupSession,emailSent:!signupSession});
    if(signupSession)out=withExtraHeaders(out,authCookieHeaders(signupSession));return out;
  }
  if(action==='login'){
    const rr=await sbAuth('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:String(body.email||'').trim(),password:String(body.password||'')})});
    const d=await rr.json().catch(()=>({}));if(!rr.ok)return json(rr.status,{ok:false,error:d.error_description||d.msg||d.message||'Sign in failed.'});
    return withExtraHeaders(json(200,{ok:true,authenticated:true,account:publicAccount(d.user)}),authCookieHeaders(d));
  }
  if(action==='logout'){
    const s=await session(req);if(s.access)await sbAuth('/auth/v1/logout',{method:'POST',headers:{authorization:'Bearer '+s.access},body:'{}'}).catch(()=>null);
    return withExtraHeaders(json(200,{ok:true,authenticated:false}),clearCookieHeaders());
  }
  if(action==='resend-verification'){
    const rr=await sbAuth('/auth/v1/resend',{method:'POST',body:JSON.stringify({type:'signup',email:String(body.email||'').trim(),options:{emailRedirectTo:front.origin+'/account?verified=1'}})});
    return rr.ok?json(200,{ok:true,emailSent:true}):json(rr.status,{ok:false,error:'Verification email could not be sent.'});
  }
  if(action==='forgot-password'){
    const rr=await sbAuth('/auth/v1/recover',{method:'POST',body:JSON.stringify({email:String(body.email||'').trim(),redirect_to:front.origin+'/account'})});
    return rr.ok?json(200,{ok:true}):json(rr.status,{ok:false,error:'Password recovery request failed.'});
  }
  return json(400,{ok:false,error:'Unsupported account action.'});
}
async function currentWorkspace(req){
  const a=await requireSession(req);if(a.error)return a;
  const s=a.session,uid=encodeURIComponent(s.user.id);
  const mr=await rest('aethex_workspace_members?select=workspace_id,user_id,role,created_at&user_id=eq.'+uid+'&order=created_at.asc&limit=1',s.access);
  const memberships=mr.ok?await mr.json():[];const membership=memberships?.[0];
  if(!membership)return {...a,error:json(403,{ok:false,error:'No workspace membership found for this account.'})};
  const wr=await rest('aethex_workspaces?select=*&id=eq.'+encodeURIComponent(membership.workspace_id)+'&limit=1',s.access);
  const workspaces=wr.ok?await wr.json():[];return {...a,workspace:workspaces?.[0],membership};
}
async function teamMembers(req){
  const ctx=await currentWorkspace(req);if(ctx.error)return ctx.error;
  if(req.method==='GET'){
    const rr=await rest('aethex_workspace_members?select=workspace_id,user_id,role,created_at&workspace_id=eq.'+encodeURIComponent(ctx.workspace.id)+'&order=created_at.asc',ctx.session.access);
    const rows=rr.ok?await rr.json():[];
    const ir=await rest('aethex_team_invites?select=id,invite_email,role,status,created_at&workspace_id=eq.'+encodeURIComponent(ctx.workspace.id)+'&order=created_at.desc',ctx.session.access),invites=ir.ok?await ir.json():[];
    return json(200,{ok:true,workspace:{id:ctx.workspace.id,name:ctx.workspace.name,maxSeats:10},membership:{userId:ctx.membership.user_id,role:ctx.membership.role},members:rows.map(x=>({userId:x.user_id,role:x.role,joinedAt:x.created_at})),invites:invites.map(x=>({id:x.id,email:x.invite_email,role:x.role,status:x.status,createdAt:x.created_at})),flags:{allowedBuilderRoles:['owner','admin','developer'],maxTeamMembersDefault:10,maxCustomToolsPerTeam:25},paymentGateway:{status:'off'}});
  }
  if(req.method==='POST'){
    const body=await req.json().catch(()=>({})),email=String(body.email||'').trim().toLowerCase(),role=['viewer','developer','admin'].includes(String(body.role))?String(body.role):'viewer';
    if(!email||!email.includes('@'))return json(400,{ok:false,error:'Enter a valid email address.'});
    const payload={workspace_id:ctx.workspace.id,invited_by:ctx.session.user.id,invite_email:email,role,status:'pending'};
    const rr=await rest('aethex_team_invites?on_conflict=workspace_id,invite_email',ctx.session.access,{method:'POST',headers:{prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(payload)});
    const d=await rr.json().catch(()=>[]);return rr.ok?json(200,{ok:true,invite:d?.[0]||payload,message:'Invitation recorded. The invited account can be connected after sign-in.'}):json(rr.status,{ok:false,error:d.message||'Could not create team invitation.'});
  }
  return json(405,{ok:false,error:'Method not allowed.'});
}
function slugify(s){return String(s||'tool').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'tool'}
async function teamTools(req,run=false){
  const ctx=await currentWorkspace(req);if(ctx.error)return ctx.error;
  if(run&&req.method==='POST'){
    const body=await req.json().catch(()=>({})),id=String(body.toolId||'');
    const rr=await rest('aethex_team_tools?select=*&id=eq.'+encodeURIComponent(id)+'&workspace_id=eq.'+encodeURIComponent(ctx.workspace.id)+'&limit=1',ctx.session.access);
    const rows=rr.ok?await rr.json():[],tool=rows?.[0];if(!tool)return json(404,{ok:false,error:'Team tool not found.'});
    const input=body.input||{},template=String(tool.execution_script?.promptTemplate||'{{topic}}');
    const prompt=template.replace(/\{\{\s*topic\s*\}\}/gi,String(input.topic||'')).replace(/\{\{\s*input\s*\}\}/gi,String(input.input||input.topic||''));
    return json(200,{ok:true,tool:{id:tool.id,slug:tool.tool_slug,name:tool.tool_name,accessLevel:tool.access_level},result:{output:{prompt}},elapsedMs:0});
  }
  if(req.method==='GET'){
    const rr=await rest('aethex_team_tools?select=*&workspace_id=eq.'+encodeURIComponent(ctx.workspace.id)+'&order=created_at.desc',ctx.session.access),rows=rr.ok?await rr.json():[];
    return json(200,{ok:true,tools:rows.map(x=>({id:x.id,toolName:x.tool_name,toolSlug:x.tool_slug,accessLevel:x.access_level,executionScript:x.execution_script,isActive:x.is_active})),flags:{allowedBuilderRoles:['owner','admin','developer'],maxCustomToolsPerTeam:25}});
  }
  if(req.method==='POST'){
    const body=await req.json().catch(()=>({})),name=String(body.toolName||'').trim();if(!name)return json(400,{ok:false,error:'Tool name is required.'});
    const payload={workspace_id:ctx.workspace.id,created_by:ctx.session.user.id,tool_name:name,tool_slug:slugify(name),execution_script:body.executionScript||{},access_level:['team_only','private_member','public_pending'].includes(body.accessLevel)?body.accessLevel:'team_only'};
    const rr=await rest('aethex_team_tools',ctx.session.access,{method:'POST',headers:{prefer:'return=representation'},body:JSON.stringify(payload)}),d=await rr.json().catch(()=>[]);
    return rr.ok?json(200,{ok:true,tool:d?.[0]||payload}):json(rr.status,{ok:false,error:d.message||'Could not create team tool.'});
  }
  return json(405,{ok:false,error:'Method not allowed.'});
}
async function teamFeed(req){
  const ctx=await currentWorkspace(req);if(ctx.error)return ctx.error;
  if(req.method==='GET'){
    const rr=await rest('aethex_team_feed?select=*&workspace_id=eq.'+encodeURIComponent(ctx.workspace.id)+'&order=created_at.desc&limit=100',ctx.session.access),rows=rr.ok?await rr.json():[];
    return json(200,{ok:true,feed:rows.map(x=>({id:x.id,userId:x.user_id,authorEmail:null,type:x.type,text:x.text,toolId:x.tool_id,createdAt:x.created_at})),flags:{}});
  }
  if(req.method==='POST'){
    const body=await req.json().catch(()=>({})),text=String(body.text||'').trim();if(!text)return json(400,{ok:false,error:'Post text is required.'});
    const payload={workspace_id:ctx.workspace.id,user_id:ctx.session.user.id,type:['message','announcement','tool_discussion','approval_note'].includes(body.type)?body.type:'message',text,tool_id:body.toolId||null};
    const rr=await rest('aethex_team_feed',ctx.session.access,{method:'POST',headers:{prefer:'return=representation'},body:JSON.stringify(payload)}),d=await rr.json().catch(()=>[]);
    return rr.ok?json(200,{ok:true,post:d?.[0]||payload}):json(rr.status,{ok:false,error:d.message||'Could not post team update.'});
  }
  return json(405,{ok:false,error:'Method not allowed.'});
}
async function automations(req,id=''){
  const a=await requireSession(req);if(a.error)return a.error;const s=a.session;
  if(req.method==='GET'){
    const rr=await rest('aethex_automation_jobs?select=*&user_id=eq.'+encodeURIComponent(s.user.id)+'&order=created_at.desc',s.access),rows=rr.ok?await rr.json():[];
    return json(200,{ok:true,jobs:rows.map(x=>({id:x.id,name:x.name,task:x.task,repeat:x.schedule_type,firstRun:x.first_run,status:x.status,createdAt:x.created_at}))});
  }
  if(req.method==='POST'){
    const body=await req.json().catch(()=>({})),name=String(body.name||'').trim(),task=String(body.task||'').trim();if(!name||!task)return json(400,{ok:false,error:'Name and task are required.'});
    const ctx=await currentWorkspace(req);const payload={user_id:s.user.id,workspace_id:ctx.workspace?.id||null,name,task,schedule_type:['once','daily','weekly','monthly'].includes(String(body.repeat||body.scheduleType))?String(body.repeat||body.scheduleType):'once',first_run:body.firstRun||body.first_run||null,status:'draft',metadata:{execution:'not-enabled-until-worker-scheduler-is-configured'}};
    const rr=await rest('aethex_automation_jobs',s.access,{method:'POST',headers:{prefer:'return=representation'},body:JSON.stringify(payload)}),d=await rr.json().catch(()=>[]);
    return rr.ok?json(201,{ok:true,job:d?.[0]||payload,message:'Saved as a schedule draft. Background execution is not enabled yet.'}):json(rr.status,{ok:false,error:d.message||'Could not save automation.'});
  }
  if(req.method==='DELETE'&&id){
    const rr=await rest('aethex_automation_jobs?id=eq.'+encodeURIComponent(id)+'&user_id=eq.'+encodeURIComponent(s.user.id),s.access,{method:'DELETE'});
    return rr.ok?json(200,{ok:true,deleted:true}):json(rr.status,{ok:false,error:'Could not delete automation.'});
  }
  return json(405,{ok:false,error:'Method not allowed.'});
}
async function toolsRegistry(req,env){
  const u=new URL('/data/ai-tools.json',req.url),r=await env.ASSETS.fetch(new Request(u));
  if(!r.ok)return json(503,{ok:false,error:'Tool catalog is unavailable.'});
  const d=await r.json();const serverReady=new Set(['website-health-check']);
  const tools=(d.tools||[]).map(x=>{const local=x.executionMode==='local_page'||x.executionMode==='ai_workspace_local';const enabled=x.enabled!==false&&(local||serverReady.has(x.id));return {...x,enabled,status:enabled?x.status:'adapter-pending',badge:enabled?x.badge:'Cloudflare adapter pending'};});
  return json(200,{ok:true,tools,purchase:d.purchase||{},catalogVersion:d.catalogVersion});
}
function safePublicUrl(raw){
  try{const u=new URL(String(raw||''));if(!['http:','https:'].includes(u.protocol))return null;const h=u.hostname.toLowerCase();
    if(h==='localhost'||h.endsWith('.local')||h.endsWith('.internal')||/^127\./.test(h)||/^10\./.test(h)||/^192\.168\./.test(h)||/^169\.254\./.test(h)||/^\[?::1\]?$/.test(h))return null;
    return u;
  }catch{return null}
}
async function websiteHealth(body){
  const u=safePublicUrl(body?.input?.url||body?.url);if(!u)return json(400,{ok:false,error:'Enter a public http(s) website URL.'});
  const started=Date.now();let r;try{r=await fetch(u,{redirect:'follow',headers:{'user-agent':'AethexFlow-Website-Health/1.0'}})}catch{return json(502,{ok:false,error:'The website could not be reached.'})}
  const type=r.headers.get('content-type')||'',text=type.includes('text/html')?(await r.text()).slice(0,350000):'';
  const hasTitle=/<title[^>]*>[^<]{2,}<\/title>/i.test(text),hasDesc=/<meta[^>]+name=["']description["'][^>]+content=["'][^"']+/i.test(text),hasH1=/<h1\b/i.test(text),hasMain=/<main\b/i.test(text),hasViewport=/name=["']viewport["']/i.test(text),hasLang=/<html[^>]+lang=/i.test(text),hasCanonical=/rel=["']canonical["']/i.test(text),hasJsonLd=/application\/ld\+json/i.test(text),https=r.url.startsWith('https:');
  const seo=[hasTitle,hasDesc,hasH1,hasCanonical,hasJsonLd].filter(Boolean).length*20,accessibility=[hasLang,hasMain,hasH1,hasViewport].filter(Boolean).length*25,trust=[https,r.status>=200&&r.status<400,Boolean(r.headers.get('content-security-policy')),Boolean(r.headers.get('strict-transport-security'))].filter(Boolean).length*25,machine=[hasTitle,hasDesc,hasMain,hasJsonLd].filter(Boolean).length*25,conversion=[hasH1,/(button|cta|sign up|get started|contact|buy|start)/i.test(text)].filter(Boolean).length*50;
  const findings=[];if(!hasTitle)findings.push({severity:'high',title:'Missing page title',detail:'No usable HTML title was detected.'});if(!hasDesc)findings.push({severity:'medium',title:'Missing meta description',detail:'Add a concise description for search and sharing surfaces.'});if(!hasH1)findings.push({severity:'medium',title:'Missing H1',detail:'No primary page heading was detected.'});if(!hasMain)findings.push({severity:'low',title:'Missing main landmark',detail:'Add a <main> landmark for structure and accessibility.'});if(!https)findings.push({severity:'high',title:'HTTPS not active',detail:'The final URL is not HTTPS.'});
  const scores={seo,trust,accessibility,conversion,machineReadability:machine},overall=Math.round(Object.values(scores).reduce((a,b)=>a+b,0)/5);
  return json(200,{ok:true,url:r.url,httpStatus:r.status,responseTimeMs:Date.now()-started,overall,scores,findings,lighthouse:{status:body?.input?.includeLighthouse?'not-configured':'not-requested',reason:'Cloudflare-native heuristic check only.'},method:'Live public fetch from the Cloudflare Worker. Scores are heuristic signals, not a security or legal certification.'});
}
async function toolsRun(req){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});const body=await req.json().catch(()=>({})),id=String(body.toolId||'');
  if(id==='website-health-check')return websiteHealth(body);
  return json(501,{ok:false,code:'TOOL_ADAPTER_NOT_READY',error:'This tool is listed but its Cloudflare execution adapter is not enabled yet.'});
}
async function ai(req,env){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});if(!env.AI)return json(503,{ok:false,code:'CLOUDFLARE_AI_BINDING_REQUIRED',error:'Cloudflare Workers AI binding "AI" is not configured for this project.'});
  const body=await req.json().catch(()=>({})),prompt=String(body.prompt||'').trim();if(!prompt)return json(400,{ok:false,error:'Prompt is required.'});
  const msgs=[{role:'system',content:'You are AethexFlow AI. Give direct, useful, accurate answers. Distinguish verified facts from uncertainty. Do not claim tools ran unless they actually ran.'},...((body.messages||[]).slice(-12).map(x=>({role:x.role==='assistant'?'assistant':'user',content:String(x.content||'').slice(0,6000)}))),{role:'user',content:prompt.slice(0,16000)}];
  try{const d=await env.AI.run('@cf/zai-org/glm-4.7-flash',{messages:msgs,max_tokens:1800,temperature:0.35});const text=String(d?.response||d?.output_text||d?.text||'').trim();return text?json(200,{ok:true,text,provider:'cloudflare-workers-ai'}):json(502,{ok:false,error:'Workers AI returned no text.'})}catch(e){return json(502,{ok:false,error:'Workers AI request failed.',detail:String(e?.message||e)})}
}
async function imageApi(req,env){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  if(!env.AI)return json(503,{ok:false,code:'CLOUDFLARE_AI_BINDING_REQUIRED',error:'Cloudflare Workers AI binding "AI" is not configured for image generation.'});
  const body=await req.json().catch(()=>({})),prompt=String(body.prompt||'').trim();if(!prompt)return json(400,{ok:false,error:'Prompt is required.'});
  const dims=String(body.size||'1024x1024').split('x').map(Number),width=Math.max(256,Math.min(1024,dims[0]||1024)),height=Math.max(256,Math.min(1024,dims[1]||1024));
  const input={prompt:prompt.slice(0,2000),width,height,num_steps:12,guidance:7.5};
  if(body.imageData){
    const b64=String(body.imageData).replace(/^data:image\/[a-z0-9.+-]+;base64,/i,'');
    if(!b64||b64.length>8_000_000)return json(400,{ok:false,error:'Reference image is missing or too large.'});
    input.image_b64=b64;input.strength=.62;
  }
  try{
    const output=await env.AI.run('@cf/bytedance/stable-diffusion-xl-lightning',input);
    const bytes=new Uint8Array(await new Response(output).arrayBuffer());
    let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
    return json(200,{ok:true,dataUrl:'data:image/jpeg;base64,'+btoa(binary),provider:'cloudflare-workers-ai',mode:body.imageData?'image-edit':'text-to-image'});
  }catch(e){return json(502,{ok:false,error:'Workers AI image request failed.',detail:String(e?.message||e)})}
}

async function library(req){
  const ctx=await currentWorkspace(req);if(ctx.error)return ctx.error;const s=ctx.session,uid=s.user.id,wid=ctx.workspace.id;
  if(req.method==='GET'){
    const rr=await rest('aethex_library_items?select=*&user_id=eq.'+encodeURIComponent(uid)+'&order=added_at.desc&limit=200',s.access),rows=rr.ok?await rr.json():[];
    return json(200,{ok:true,items:rows.map(x=>({id:x.client_id||x.id,name:x.name,type:x.mime_type,size:Number(x.size_bytes||0),text:x.content_text,addedAt:new Date(x.added_at).getTime()}))});
  }
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>({})),action=String(body.action||'upload');
  if(action==='upload'){
    const text=String(body.text||'');if(text.length>1_000_000)return json(413,{ok:false,error:'Library text item is too large.'});
    const payload={user_id:uid,workspace_id:wid,client_id:String(body.id||''),name:String(body.name||'Untitled').slice(0,255),mime_type:String(body.type||'text/plain').slice(0,120),size_bytes:Number(body.size||text.length)||0,content_text:text};
    const rr=await rest('aethex_library_items',s.access,{method:'POST',headers:{prefer:'return=representation'},body:JSON.stringify(payload)}),rows=await rr.json().catch(()=>[]);
    if(!rr.ok)return json(rr.status,{ok:false,error:rows.message||'Could not save Library item.'});const x=rows[0]||payload;
    return json(201,{ok:true,item:{id:x.client_id||x.id,name:x.name,type:x.mime_type,size:Number(x.size_bytes||0),text:x.content_text,addedAt:new Date(x.added_at||Date.now()).getTime()}});
  }
  if(action==='delete'){
    const id=String(body.id||'');const rr=await rest('aethex_library_items?user_id=eq.'+encodeURIComponent(uid)+'&or=(client_id.eq.'+encodeURIComponent(id)+',id.eq.'+encodeURIComponent(id)+')',s.access,{method:'DELETE'});
    return rr.ok?json(200,{ok:true,deleted:true}):json(rr.status,{ok:false,error:'Could not delete Library item.'});
  }
  if(action==='replace'){
    const items=Array.isArray(body.items)?body.items.slice(0,200):[];
    await rest('aethex_library_items?user_id=eq.'+encodeURIComponent(uid),s.access,{method:'DELETE'});
    const payload=items.map(x=>({user_id:uid,workspace_id:wid,client_id:String(x.id||''),name:String(x.name||'Untitled').slice(0,255),mime_type:String(x.type||'text/plain').slice(0,120),size_bytes:Number(x.size||0)||0,content_text:String(x.text||'').slice(0,1_000_000)}));
    if(payload.length){const rr=await rest('aethex_library_items',s.access,{method:'POST',headers:{prefer:'return=representation'},body:JSON.stringify(payload)});if(!rr.ok){const d=await rr.json().catch(()=>({}));return json(rr.status,{ok:false,error:d.message||'Could not replace Library.'})}}
    return library(new Request(req.url,{method:'GET',headers:req.headers}));
  }
  return json(400,{ok:false,error:'Unsupported Library action.'});
}

function apiOriginAllowed(request,front){
  const origin=request.headers.get('origin'),site=String(request.headers.get('sec-fetch-site')||'').toLowerCase();
  if(origin&&origin!==front.origin)return false;
  if(!['GET','HEAD','OPTIONS'].includes(request.method)&&origin&&origin!==front.origin)return false;
  if(site==='cross-site')return false;return true;
}
async function ownerContext(req,env){
  const a=await requireSession(req);if(a.error)return a;
  const configured=String(env.AETHEX_OWNER_EMAIL||'').trim().toLowerCase();
  if(!configured)return {...a,error:json(503,{ok:false,code:'OWNER_IDENTITY_NOT_CONFIGURED',error:'Owner access is not configured. Set AETHEX_OWNER_EMAIL in the Cloudflare project to the email used for the owner AethexFlow account.'})};
  if(String(a.session.user.email||'').trim().toLowerCase()!==configured)return {...a,error:json(403,{ok:false,code:'OWNER_ACCESS_DENIED',error:'This signed-in account is not the configured AethexFlow owner.'})};
  return a;
}
async function ownerAccess(req,env){
  const ctx=await ownerContext(req,env);if(ctx.error)return ctx.error;
  return json(200,{ok:true,authorized:true,account:publicAccount(ctx.session.user),boundary:'cloudflare-owner-allowlist'});
}
async function ownerOverview(req,env){
  const ctx=await ownerContext(req,env);if(ctx.error)return ctx.error;const s=ctx.session;
  const queries=[
    ['workspaces','aethex_workspaces?select=id&owner_id=eq.'+encodeURIComponent(s.user.id)],
    ['projects','aethex_projects?select=id&user_id=eq.'+encodeURIComponent(s.user.id)],
    ['automations','aethex_automation_jobs?select=id&user_id=eq.'+encodeURIComponent(s.user.id)],
    ['library','aethex_library_items?select=id&user_id=eq.'+encodeURIComponent(s.user.id)]
  ];
  const counts={};for(const [k,path] of queries){const r=await rest(path,s.access,{headers:{prefer:'count=exact'}});const rows=r.ok?await r.json():[];counts[k]=Array.isArray(rows)?rows.length:0}
  return json(200,{ok:true,account:publicAccount(s.user),counts,services:{cloudflare:true,supabase:true,workersAI:Boolean(env.AI)},limits:{ownerSecrets:'managed in Cloudflare project settings',globalTenantData:'not exposed through the browser owner console'}});
}

async function handleApi(request,env,front){
  const p=front.pathname;
  if(!apiOriginAllowed(request,front))return json(403,{ok:false,code:'CROSS_ORIGIN_BLOCKED'});
  if(p==='/api/health')return json(200,{ok:true,hosting:'cloudflare',database:'supabase',workersAI:Boolean(env.AI)});
  if(p==='/api/public-config')return json(200,{ok:true,config:{planPriceUsd:0,checkoutUrl:'',supportEmail:'',homeTagline:'Research, create, analyze and organize work in one focused AI workspace.',identity:{appName:'AethexFlow AI',defaultTheme:'dark',accent:'red'},ui:{greeting:'How can I help?',composerPlaceholder:'Message AethexFlow AI',sidebarMode:'simple',density:'comfortable',showCommandSearch:true,showPalestineHome:true,showWorkbenchDefault:false},features:{team:true,automations:true,tools:true},auth:{publicSignup:true,emailVerification:true,googleLogin:false},voice:{enabled:true,liveEnabled:false},media:{imageGeneration:Boolean(env.AI),imageUpscale:false,videoTools:true}}});
  if(p==='/api/config'||p==='/api/ai-health')return json(200,{ok:true,provider:'cloudflare-workers-ai',configured:Boolean(env.AI),database:'supabase'});
  if(p==='/api/account-auth')return accountAuth(request,front);
  if(p==='/api/account-plan'){const s=await session(request);let r=json(200,{ok:true,authenticated:Boolean(s.user),account:s.user?publicAccount(s.user):null,plan:s.user?'free':'guest',entitlementVerified:false,googleLoginConfigured:false});if(s.fresh)r=withExtraHeaders(r,authCookieHeaders(s.fresh));return r;}
  if(p==='/api/owner/access')return ownerAccess(request,env);
  if(p==='/api/owner/overview')return ownerOverview(request,env);
  if(p==='/api/ai')return ai(request,env);
  if(p==='/api/library')return library(request);
  if(p==='/api/image')return imageApi(request,env);
  if(p==='/api/image-upscale')return json(501,{ok:false,error:'Cloudflare-native image upscaling is not enabled yet.'});
  if(p==='/api/tools/registry')return toolsRegistry(request,env);
  if(p==='/api/tools/run')return toolsRun(request);
  if(p==='/api/tools/creator'){
    if(request.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});const body=await request.json().catch(()=>({}));
    if(body.action==='create')return json(200,{ok:true,spec:{name:String(body.name||'Private tool').slice(0,100),desc:String(body.goal||'').slice(0,300),goal:String(body.goal||'').slice(0,4000),inputLabel:String(body.inputLabel||'Input').slice(0,80)}});
    if(body.action==='run'){if(!env.AI)return json(503,{ok:false,error:'Workers AI binding "AI" is required to run private AI tools.'});const tool=body.tool||{},input=String(body.input||'');const d=await env.AI.run('@cf/zai-org/glm-4.7-flash',{messages:[{role:'system',content:String(tool.goal||tool.desc||'Complete the requested task accurately.')},{role:'user',content:input.slice(0,12000)}],max_tokens:1600});return json(200,{ok:true,text:String(d?.response||d?.output_text||d?.text||'')});}
    return json(400,{ok:false,error:'Unsupported tool-creator action.'});
  }
  if(p==='/api/team/members')return teamMembers(request);
  if(p==='/api/team/tools')return teamTools(request,false);
  if(p==='/api/team/tools/run')return teamTools(request,true);
  if(p==='/api/team/feed')return teamFeed(request);
  if(p==='/api/automation/jobs')return automations(request);
  if(p.startsWith('/api/automation/jobs/'))return automations(request,decodeURIComponent(p.split('/').pop()||''));
  return json(404,{ok:false,code:'CLOUDFLARE_API_ROUTE_NOT_FOUND',error:'This API route is not implemented on the Cloudflare application.'});
}
export default {
  async fetch(request,env){
    const front=new URL(request.url),p=front.pathname;
    if(p==='/__aethex_cf_gateway_health')return json(200,{ok:true,mode:'cloudflare-native',supabase:true,workersAI:Boolean(env.AI),release:'phase1-cloudflare-native'});
    if(p.startsWith('/api/'))return handleApi(request,env,front);
    return serveAsset(request,env,front);
  }
};