import crypto from 'node:crypto';
import { secret as runtimeSecret } from './_runtime-secrets.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
const COOKIE='aethex_owner';
const DEFAULT_HOURS=12;
const js=(s,b,h={})=>new Response(JSON.stringify(b),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...h}});
const eq=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>0&&crypto.timingSafeEqual(x,y)};
const sign=(secret,exp)=>crypto.createHmac('sha256',secret).update(String(exp)).digest('hex');
const cookie=(value,maxAge)=>`${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
export default async(req)=>{
  if(req.method==='GET'){
    let vaultPassword='';try{vaultPassword=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecret('ADMIN_PASSWORD')}catch{}
    const passwordConfigured=Boolean(vaultPassword||Netlify.env.get('ADMIN_PASSWORD'));
    const sessionConfigured=Boolean(runtimeSecret('ADMIN_SESSION_SECRET','owner-session'));
    const authenticated=ownerAuthorized(req);
    let sessionHours=DEFAULT_HOURS;try{const c=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig();sessionHours=Math.max(1,Math.min(168,Number(c?.auth?.ownerSessionHours||DEFAULT_HOURS)))}catch{}
    return js(authenticated?200:401,{ok:authenticated,authenticated,passwordConfigured,sessionConfigured,sessionHours});
  }
  if(req.method!=='POST')return js(405,{ok:false,error:'Method not allowed'},{allow:'GET, POST'});
  let body={};try{body=await req.json()}catch{return js(400,{ok:false,error:'Invalid JSON body'})}
  if(body.action==='logout')return js(200,{ok:true},{'set-cookie':cookie('',0)});
  let vaultPassword='';try{vaultPassword=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecret('ADMIN_PASSWORD')}catch{}
  const password=String(vaultPassword||Netlify.env.get('ADMIN_PASSWORD')||'');
  const sessionSecret=runtimeSecret('ADMIN_SESSION_SECRET','owner-session');
  if(!password)return js(503,{ok:false,error:'Owner access is not configured. Set ADMIN_PASSWORD in Netlify environment variables.'});
  if(!sessionSecret)return js(503,{ok:false,error:'Owner session signing is not configured. Set AETHEX_MASTER_KEY in Netlify environment variables.'});
  const supplied=String(body.password||'');
  if(supplied.length>200||!eq(supplied,password))return js(401,{ok:false,error:'Incorrect password.'});
  let sessionHours=DEFAULT_HOURS;try{const c=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig();sessionHours=Math.max(1,Math.min(168,Number(c?.auth?.ownerSessionHours||DEFAULT_HOURS)))}catch{}
  const exp=Date.now()+sessionHours*3600e3,t=`${exp}.${sign(sessionSecret,exp)}`;
  return js(200,{ok:true,authenticated:true,expiresAt:new Date(exp).toISOString(),sessionHours},{'set-cookie':cookie(encodeURIComponent(t),sessionHours*3600)});
};
export const config={path:'/vqxmtprnkswzfdhy/auth'};
