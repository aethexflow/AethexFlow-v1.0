import { ownerAuthorized } from './_owner-auth-esm.mjs';
import { cookieFromHeader,verifySession,sessionMatchesAccount } from './_account-core.mjs';
import { getAccountById } from './_account-store.mjs';
import { secret as runtimeSecret } from './_runtime-secrets.mjs';

export async function memoryActor(req){
 if(ownerAuthorized(req))return {role:'owner'};
 const s=verifySession(cookieFromHeader(req.headers.get('cookie')||''),runtimeSecret('ACCOUNT_SESSION_SECRET','account-session'));
 if(!s||!s.sub)return null;
 // Re-check account existence; signed cookies aren't themselves durable account records.
 const a=await getAccountById(s.sub);
 return sessionMatchesAccount(s,a)?{role:'user',id:a.id}:null;
}
export function sameOriginWrite(req){
 const expected=new URL(req.url).origin,origin=req.headers.get('origin');
 const fetchSite=req.headers.get('sec-fetch-site');
 return origin===expected && (!fetchSite||['same-origin','none'].includes(fetchSite));
}
