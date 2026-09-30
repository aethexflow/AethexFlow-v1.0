import crypto from 'node:crypto';
import { secret as runtimeSecret, env as runtimeEnv } from './_runtime-secrets.mjs';
const COOKIE='aethex_owner';
const env=runtimeEnv;
const safe=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>0&&crypto.timingSafeEqual(x,y)};
const sign=(secret,msg)=>crypto.createHmac('sha256',secret).update(String(msg)).digest('hex');
const headerValue=(req,n)=>{const h=req&&req.headers;if(!h)return'';if(typeof h.get==='function')return h.get(n)||'';return h[n]||h[n.toLowerCase()]||h[n.replace(/^./,c=>c.toUpperCase())]||''};
export function cookieValue(req,name=COOKIE){const raw=headerValue(req,'cookie');const m=raw.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));if(!m)return'';try{return decodeURIComponent(m[1])}catch{return''}}
export function ownerAuthorized(req){const secret=runtimeSecret('ADMIN_SESSION_SECRET','owner-session'),t=cookieValue(req);if(!secret||!t.includes('.'))return false;const[exp,sig]=t.split('.');return /^\d+$/.test(exp)&&Date.now()<=Number(exp)&&safe(sig,sign(secret,exp))}
export function recoveryAuthorized(req){const secret=runtimeSecret('OWNER_RECOVERY_SESSION_SECRET','recovery-session')||env('OWNER_RECOVERY_SECRET'),t=cookieValue(req,'aethex_recovery');if(!secret||!t.includes('.'))return false;const[exp,sig]=t.split('.');return /^\d+$/.test(exp)&&Date.now()<=Number(exp)&&safe(sig,sign(secret,exp))}
export function recoveryCookie(){const secret=runtimeSecret('OWNER_RECOVERY_SESSION_SECRET','recovery-session')||env('OWNER_RECOVERY_SECRET');if(!secret)throw new Error('OWNER_RECOVERY_SECRET is not configured.');const exp=Date.now()+30*60e3;return `aethex_recovery=${encodeURIComponent(`${exp}.${sign(secret,exp)}`)}; Path=/api/recovery/; HttpOnly; Secure; SameSite=Strict; Max-Age=1800`}
export function envValue(n){if(n==='OWNER_RECOVERY_PATH_TOKEN')return runtimeSecret('OWNER_RECOVERY_PATH_TOKEN','recovery-path');return env(n)}
export function safeEqual(a,b){return safe(a,b)}
