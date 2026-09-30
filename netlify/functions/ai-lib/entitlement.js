const crypto = require('crypto');
const {secret:runtimeSecret}=require('../shared/runtime-secrets.cjs');

const COOKIE = 'aethex_entitlement';

function env(name){
  return globalThis.Netlify?.env?.get?.(name) || process.env[name] || '';
}
function secret(){
  return runtimeSecret('AETHEX_ENTITLEMENT_SECRET','entitlement-signing');
}
function b64url(buf){ return Buffer.from(buf).toString('base64url'); }
function safeEqual(a,b){
  const aa=Buffer.from(String(a||'')); const bb=Buffer.from(String(b||''));
  return aa.length>0 && aa.length===bb.length && crypto.timingSafeEqual(aa,bb);
}
function signEntitlement(claims={}){
  const s=secret(); if(!s) throw new Error('Entitlement signing secret is not configured.');
  const now=Math.floor(Date.now()/1000);
  const ttl=Math.max(1,Math.min(24*365,Number(env('AETHEX_ENTITLEMENT_TTL_HOURS')||168)))*3600;
  const payload={...claims,iat:now,exp:now+ttl,iss:'aethexflow.online'};
  const body=b64url(JSON.stringify(payload));
  const sig=crypto.createHmac('sha256',s).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function verifyEntitlement(token=''){
  try{
    const [body,sig]=String(token).split('.'); if(!body||!sig) return {ok:false};
    const s=secret(); if(!s) return {ok:false};
    const expected=crypto.createHmac('sha256',s).update(body).digest('base64url');
    if(!safeEqual(sig,expected)) return {ok:false};
    const payload=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));
    if(payload.iss!=='aethexflow.online') return {ok:false};
    if(!payload.exp || payload.exp < Math.floor(Date.now()/1000)) return {ok:false,expired:true};
    return {ok:true,payload};
  }catch{return {ok:false};}
}
function cookieFromHeaders(headers={}){
  const raw=headers.cookie || headers.Cookie || '';
  const m=String(raw).match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if(!m) return '';
  try{return decodeURIComponent(m[1]);}catch{return '';}
}
function tokenFromEvent(event){
  const auth=event.headers?.authorization || event.headers?.Authorization || '';
  const bearer=/^Bearer\s+(.+)$/i.exec(auth)?.[1];
  // Bearer/header support is retained for native/CLI clients. Browser activation uses HttpOnly cookie.
  return bearer || event.headers?.['x-aethex-entitlement'] || event.headers?.['X-Aethex-Entitlement'] || cookieFromHeaders(event.headers||{}) || '';
}
module.exports={COOKIE,signEntitlement,verifyEntitlement,tokenFromEvent};
