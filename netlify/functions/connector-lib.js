const crypto = require('crypto');
const {secret:runtimeSecret}=require('./shared/runtime-secrets.cjs');

const PROVIDERS = ['google-drive','gmail','dropbox','github','onedrive','notion','slack','discord'];
const GOOGLE_PROVIDERS = new Set(['google-drive','gmail']);
const COOKIE_PREFIX = 'aethex_conn_';
const STATE_COOKIE = 'aethex_oauth_state';

const PROVIDER_META = {
  'google-drive': { label:'Google Drive', kind:'storage', writeActions:['upload_text'], riskyActions:['upload_text'] },
  gmail: { label:'Gmail', kind:'email', writeActions:['draft_email','send_email'], riskyActions:['send_email','draft_email'] },
  dropbox: { label:'Dropbox', kind:'storage', writeActions:['upload_text'], riskyActions:['upload_text'] },
  github: { label:'GitHub', kind:'code', writeActions:['write_file'], riskyActions:['write_file'] },
  onedrive: { label:'OneDrive', kind:'storage', writeActions:['upload_text'], riskyActions:['upload_text'] },
  notion: { label:'Notion', kind:'notes', writeActions:['create_page'], riskyActions:['create_page'] },
  slack: { label:'Slack', kind:'team-chat', writeActions:['post_message'], riskyActions:['post_message'] },
  discord: { label:'Discord', kind:'community', writeActions:['post_message'], riskyActions:['post_message'] }
};

function baseUrl(){
  const raw = process.env.AETHEX_PUBLIC_SITE_URL || process.env.URL || process.env.DEPLOY_PRIME_URL || 'http://localhost:8888';
  return String(raw).replace(/\/$/,'');
}
function callbackUrl(){ return `${baseUrl()}/api/connectors/oauth/callback`; }
function secret(){
  const s = runtimeSecret('CONNECTOR_SESSION_SECRET','connector-session');
  if(!s) return null;
  return crypto.createHash('sha256').update(s).digest();
}
function encrypt(obj){
  const key=secret(); if(!key) throw new Error('CONNECTOR_SESSION_SECRET is not configured');
  const iv=crypto.randomBytes(12); const c=crypto.createCipheriv('aes-256-gcm',key,iv);
  const enc=Buffer.concat([c.update(JSON.stringify(obj),'utf8'),c.final()]); const tag=c.getAuthTag();
  return Buffer.concat([iv,tag,enc]).toString('base64url');
}
function decrypt(token){
  if(!token) return null; const key=secret(); if(!key) return null;
  try{const b=Buffer.from(token,'base64url'); const iv=b.subarray(0,12),tag=b.subarray(12,28),data=b.subarray(28); const d=crypto.createDecipheriv('aes-256-gcm',key,iv); d.setAuthTag(tag); return JSON.parse(Buffer.concat([d.update(data),d.final()]).toString('utf8'));}catch{return null}
}
function parseCookies(event){
  const raw=event.headers?.cookie||event.headers?.Cookie||''; const out={};
  raw.split(';').forEach(p=>{const i=p.indexOf('=');if(i>0)out[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())}); return out;
}
function cookie(name,value,{maxAge=2592000,httpOnly=true,sameSite='Lax'}={}){
  let s=`${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=${sameSite}`;
  if(httpOnly)s+='; HttpOnly'; if(!/^http:\/\/localhost/i.test(baseUrl()))s+='; Secure'; return s;
}
function clearCookie(name){return cookie(name,'',{maxAge:0})}
function providerCookie(provider){return COOKIE_PREFIX+provider.replace(/[^a-z0-9]/g,'_')}
// Every connector is scoped to the *active*, server-verified Aethex account.
// Cookies contain opaque, encrypted references only. OAuth access/refresh tokens are
// app-layer encrypted in a private account/provider store and never placed in cookies.
const QA_CONNECTORS=globalThis.__AETHEX_CONNECTOR_QA_STORE||(globalThis.__AETHEX_CONNECTOR_QA_STORE=new Map());
async function connectorStore(){
  if(process.env.QA_ACCOUNT_STORE==='memory' && process.env.NODE_ENV==='test')return {
    get:async k=>QA_CONNECTORS.get(k)||null,set:async(k,v)=>QA_CONNECTORS.set(k,v),delete:async k=>QA_CONNECTORS.delete(k)
  };
  const {getStore,getDeployStore}=await import('@netlify/blobs');
  const production=(process.env.CONTEXT||globalThis.Netlify?.env?.get?.('CONTEXT'))==='production';
  const store=production?getStore({name:'aethex-connectors-v2',consistency:'strong'}):getDeployStore('aethex-connectors-v2');
  return {get:async k=>store.get(k,{type:'text',consistency:'strong'}),set:async(k,v)=>store.set(k,v),delete:async k=>store.delete(k)};
}
function accountProviderKey(accountId,provider){return `account/${crypto.createHash('sha256').update(accountId).digest('hex')}/${provider}`}
async function activeAccount(event){
  const token=parseCookies(event).aethex_account;
  const key=runtimeSecret('ACCOUNT_SESSION_SECRET','account-session');
  const {verifySession,sessionMatchesAccount}=await import('./_account-core.mjs');
  const {getAccountById}=await import('./_account-store.mjs');
  const session=verifySession(token,key);if(!session)return null;
  const account=await getAccountById(session.sub);
  return sessionMatchesAccount(session,account)?{id:account.id,sv:Number(session.sv||0)}:null;
}
async function storeSession(account,provider,session){
  const ref=crypto.randomUUID(),key=accountProviderKey(account.id,provider),store=await connectorStore();
  await store.set(key,encrypt({ref,accountId:account.id,sv:account.sv,provider,createdAt:Date.now(),session}));
  return cookie(providerCookie(provider),encrypt({ref,aid:account.id,sv:account.sv}),{maxAge:2592000,sameSite:'Lax'});
}
async function readSession(event,provider){
  const account=await activeAccount(event);if(!account)return null;
  const ref=decrypt(parseCookies(event)[providerCookie(provider)]);
  if(!ref?.ref||ref.aid!==account.id||Number(ref.sv)!==account.sv)return null;
  const store=await connectorStore();const record=decrypt(await store.get(accountProviderKey(account.id,provider)));
  if(!record||record.ref!==ref.ref||record.accountId!==account.id||record.provider!==provider||Number(record.sv)!==account.sv)return null;
  if(Date.now()-Number(record.createdAt||0)>30*24*3600*1000)return null;
  return {session:record.session,reference:ref.ref,account};
}
async function persistRefreshed(provider,context,session){
  const store=await connectorStore();const key=accountProviderKey(context.account.id,provider),row=decrypt(await store.get(key));
  if(!row||row.ref!==context.reference||row.accountId!==context.account.id||row.sv!==context.account.sv)throw new Error('Connector session was revoked');
  await store.set(key,encrypt({...row,session}));
}
async function disconnect(event,provider){
  const account=await activeAccount(event);if(!account)return false;
  const store=await connectorStore();await store.delete(accountProviderKey(account.id,provider));return true;
}
async function revokeAllForAccount(accountId){const store=await connectorStore();await Promise.all(PROVIDERS.map(p=>store.delete(accountProviderKey(accountId,p))));}
function clearAllConnectorCookies(){return [...PROVIDERS.map(p=>clearCookie(providerCookie(p))),clearCookie(STATE_COOKIE)];}

function credential(keys,name){return keys?.[name]||process.env[name]||''}
function configured(provider,keys={}){
  if(GOOGLE_PROVIDERS.has(provider)) return Boolean(credential(keys,'GOOGLE_CLIENT_ID')&&credential(keys,'GOOGLE_CLIENT_SECRET')&&secret());
  if(provider==='dropbox') return Boolean(credential(keys,'DROPBOX_APP_KEY')&&credential(keys,'DROPBOX_APP_SECRET')&&secret());
  if(provider==='github') return Boolean(credential(keys,'GITHUB_CLIENT_ID')&&credential(keys,'GITHUB_CLIENT_SECRET')&&secret());
  if(provider==='onedrive') return Boolean(credential(keys,'MICROSOFT_CLIENT_ID')&&credential(keys,'MICROSOFT_CLIENT_SECRET')&&secret());
  if(provider==='notion') return Boolean(credential(keys,'NOTION_CLIENT_ID')&&credential(keys,'NOTION_CLIENT_SECRET')&&secret());
  if(provider==='slack') return Boolean(credential(keys,'SLACK_CLIENT_ID')&&credential(keys,'SLACK_CLIENT_SECRET')&&secret());
  if(provider==='discord') return Boolean(credential(keys,'DISCORD_CLIENT_ID')&&credential(keys,'DISCORD_CLIENT_SECRET')&&secret());
  return false;
}
function oauthStart(provider,state,keys={}){
  const redirect_uri=callbackUrl();
  if(provider==='google-drive'){
    const q=new URLSearchParams({client_id:credential(keys,'GOOGLE_CLIENT_ID'),redirect_uri,response_type:'code',access_type:'offline',prompt:'consent',state,scope:'openid email profile https://www.googleapis.com/auth/drive.file'});
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  if(provider==='gmail'){
    const q=new URLSearchParams({client_id:credential(keys,'GOOGLE_CLIENT_ID'),redirect_uri,response_type:'code',access_type:'offline',prompt:'consent',state,scope:'openid email profile https://www.googleapis.com/auth/gmail.readonly'});
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  if(provider==='dropbox'){
    const q=new URLSearchParams({client_id:credential(keys,'DROPBOX_APP_KEY'),redirect_uri,response_type:'code',token_access_type:'offline',state});
    return `https://www.dropbox.com/oauth2/authorize?${q}`;
  }
  if(provider==='github'){
    const q=new URLSearchParams({client_id:credential(keys,'GITHUB_CLIENT_ID'),redirect_uri,scope:'read:user repo',state,allow_signup:'true'});
    return `https://github.com/login/oauth/authorize?${q}`;
  }
  if(provider==='onedrive'){
    const q=new URLSearchParams({client_id:credential(keys,'MICROSOFT_CLIENT_ID'),redirect_uri,response_type:'code',response_mode:'query',scope:'offline_access User.Read Files.ReadWrite.All',state});
    return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${q}`;
  }
  if(provider==='notion'){
    const q=new URLSearchParams({client_id:credential(keys,'NOTION_CLIENT_ID'),redirect_uri,response_type:'code',owner:'user',state});
    return `https://api.notion.com/v1/oauth/authorize?${q}`;
  }
  if(provider==='slack'){
    const q=new URLSearchParams({client_id:credential(keys,'SLACK_CLIENT_ID'),redirect_uri,state,scope:'channels:read channels:history groups:read groups:history im:read im:history mpim:read mpim:history chat:write users:read search:read files:read'});
    return `https://slack.com/oauth/v2/authorize?${q}`;
  }
  if(provider==='discord'){
    const q=new URLSearchParams({client_id:credential(keys,'DISCORD_CLIENT_ID'),redirect_uri,response_type:'code',scope:'identify guilds',state});
    return `https://discord.com/oauth2/authorize?${q}`;
  }
  throw new Error('Unsupported connector');
}
async function tokenExchange(provider,code,keys={}){
  const redirect_uri=callbackUrl();
  if(GOOGLE_PROVIDERS.has(provider)){
    const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:credential(keys,'GOOGLE_CLIENT_ID'),client_secret:credential(keys,'GOOGLE_CLIENT_SECRET'),redirect_uri,grant_type:'authorization_code'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Google token exchange failed'); return {...d,provider,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||3600)-60)*1000};
  }
  if(provider==='dropbox'){
    const auth=Buffer.from(`${credential(keys,'DROPBOX_APP_KEY')}:${credential(keys,'DROPBOX_APP_SECRET')}`).toString('base64');
    const r=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',headers:{authorization:`Basic ${auth}`,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,grant_type:'authorization_code',redirect_uri})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Dropbox token exchange failed'); return {...d,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||14400)-60)*1000};
  }
  if(provider==='github'){
    const r=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{accept:'application/json','content-type':'application/json','user-agent':'AethexFlow-AI'},body:JSON.stringify({client_id:credential(keys,'GITHUB_CLIENT_ID'),client_secret:credential(keys,'GITHUB_CLIENT_SECRET'),code,redirect_uri})});
    const d=await r.json(); if(!r.ok||d.error)throw new Error(d.error_description||d.error||'GitHub token exchange failed'); return d;
  }
  if(provider==='onedrive'){
    const r=await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:credential(keys,'MICROSOFT_CLIENT_ID'),client_secret:credential(keys,'MICROSOFT_CLIENT_SECRET'),code,redirect_uri,grant_type:'authorization_code'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Microsoft token exchange failed'); return {...d,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||3600)-60)*1000};
  }
  if(provider==='notion'){
    const auth=Buffer.from(`${credential(keys,'NOTION_CLIENT_ID')}:${credential(keys,'NOTION_CLIENT_SECRET')}`).toString('base64');
    const r=await fetch('https://api.notion.com/v1/oauth/token',{method:'POST',headers:{authorization:`Basic ${auth}`,'content-type':'application/json','notion-version':'2022-06-28'},body:JSON.stringify({grant_type:'authorization_code',code,redirect_uri})});
    const d=await r.json(); if(!r.ok)throw new Error(d.message||d.error||'Notion token exchange failed'); return d;
  }
  if(provider==='slack'){
    const r=await fetch('https://slack.com/api/oauth.v2.access',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:credential(keys,'SLACK_CLIENT_ID'),client_secret:credential(keys,'SLACK_CLIENT_SECRET'),code,redirect_uri})});
    const d=await r.json(); if(!r.ok||!d.ok)throw new Error(d.error||'Slack token exchange failed'); return {...d,access_token:d.access_token||d.authed_user?.access_token};
  }
  if(provider==='discord'){
    const r=await fetch('https://discord.com/api/oauth2/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:credential(keys,'DISCORD_CLIENT_ID'),client_secret:credential(keys,'DISCORD_CLIENT_SECRET'),code,redirect_uri,grant_type:'authorization_code'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Discord token exchange failed'); return {...d,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||604800)-60)*1000};
  }
  throw new Error('Unsupported connector');
}
async function refresh(provider,session,keys={}){
  if(!session?.refresh_token||!session.expires_at||Date.now()<session.expires_at) return {session,changed:false};
  if(GOOGLE_PROVIDERS.has(provider)){
    const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:credential(keys,'GOOGLE_CLIENT_ID'),client_secret:credential(keys,'GOOGLE_CLIENT_SECRET'),refresh_token:session.refresh_token,grant_type:'refresh_token'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Google token refresh failed');
    return {session:{...session,...d,refresh_token:session.refresh_token,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||3600)-60)*1000},changed:true};
  }
  if(provider==='dropbox'){
    const auth=Buffer.from(`${credential(keys,'DROPBOX_APP_KEY')}:${credential(keys,'DROPBOX_APP_SECRET')}`).toString('base64');
    const r=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',headers:{authorization:`Basic ${auth}`,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({refresh_token:session.refresh_token,grant_type:'refresh_token'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Dropbox token refresh failed');
    return {session:{...session,...d,refresh_token:session.refresh_token,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||14400)-60)*1000},changed:true};
  }
  if(provider==='onedrive'){
    const r=await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:credential(keys,'MICROSOFT_CLIENT_ID'),client_secret:credential(keys,'MICROSOFT_CLIENT_SECRET'),refresh_token:session.refresh_token,grant_type:'refresh_token'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Microsoft token refresh failed');
    return {session:{...session,...d,refresh_token:session.refresh_token,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||3600)-60)*1000},changed:true};
  }
  if(provider==='discord'){
    const r=await fetch('https://discord.com/api/oauth2/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:credential(keys,'DISCORD_CLIENT_ID'),client_secret:credential(keys,'DISCORD_CLIENT_SECRET'),refresh_token:session.refresh_token,grant_type:'refresh_token'})});
    const d=await r.json(); if(!r.ok)throw new Error(d.error_description||d.error||'Discord token refresh failed');
    return {session:{...session,...d,refresh_token:d.refresh_token||session.refresh_token,expires_at:Date.now()+Math.max(0,(Number(d.expires_in)||604800)-60)*1000},changed:true};
  }
  return {session,changed:false};
}
async function connectorSummary(event,keys={}){return Promise.all(PROVIDERS.map(async provider=>({provider,label:PROVIDER_META[provider].label,kind:PROVIDER_META[provider].kind,configured:configured(provider,keys),connected:Boolean(await readSession(event,provider)),writeActions:PROVIDER_META[provider].writeActions||[],riskyActions:PROVIDER_META[provider].riskyActions||[]})))}
function json(statusCode,body,headers={}){return {statusCode,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers},body:JSON.stringify(body)}}
function redirect(location,cookies=[]){const headers={location,'cache-control':'no-store'}; const out={statusCode:302,headers,body:''}; if(cookies.length)out.multiValueHeaders={'Set-Cookie':cookies}; return out}
module.exports={PROVIDERS,PROVIDER_META,baseUrl,callbackUrl,encrypt,decrypt,parseCookies,cookie,clearCookie,providerCookie,readSession,activeAccount,storeSession,persistRefreshed,disconnect,revokeAllForAccount,clearAllConnectorCookies,configured,oauthStart,tokenExchange,refresh,connectorSummary,json,redirect};
