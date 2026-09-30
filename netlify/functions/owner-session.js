const crypto=require('crypto');
const {secret:runtimeSecret}=require('./shared/runtime-secrets.cjs');
const COOKIE='aethex_owner';
const HOURS=12;
function env(name){return String(globalThis.Netlify?.env?.get?.(name)||process.env[name]||'')}
function secret(){return runtimeSecret('ADMIN_SESSION_SECRET','owner-session')}
function hmac(s){const key=secret();if(!key)return'';return crypto.createHmac('sha256',key).update(String(s)).digest('hex')}
function safe(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>0&&crypto.timingSafeEqual(x,y)}
function token(){const key=secret();if(!key)throw new Error('ADMIN_SESSION_SECRET is not configured.');const exp=Date.now()+HOURS*3600e3;return `${exp}.${hmac(exp)}`}
function verify(t){if(!secret()||!t||!t.includes('.'))return false;const [exp,sig]=t.split('.');if(!/^\d+$/.test(exp)||Date.now()>Number(exp))return false;return safe(sig,hmac(exp))}
function cookieFromEvent(e){const raw=e.headers?.cookie||e.headers?.Cookie||'';const m=raw.match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([^;]+)'));if(!m)return'';try{return decodeURIComponent(m[1])}catch{return''}}
function authorized(e){return verify(cookieFromEvent(e))}
module.exports={COOKIE,HOURS,secret,safe,token,verify,authorized};
