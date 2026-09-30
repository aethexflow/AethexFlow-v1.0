import { cookieFromHeader,verifySession,publicAccount,sessionMatchesAccount } from './_account-core.mjs';
import { getAccountById,updateAccount } from './_account-store.mjs';
import { createRequire } from 'node:module';
import { secret as runtimeSecret, env } from './_runtime-secrets.mjs';
const require=createRequire(import.meta.url);const { verifyEntitlement }=require('./ai-lib/entitlement');
const out=(s,b)=>new Response(JSON.stringify(b),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export default async(req)=>{
  if(req.method!=='GET')return out(405,{ok:false,error:'Method not allowed.'});
  let ownerSecrets={};try{ownerSecrets=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets(['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'])}catch{};const googleReady=Boolean(ownerSecrets.GOOGLE_CLIENT_ID&&ownerSecrets.GOOGLE_CLIENT_SECRET);
  const raw=req.headers.get('cookie')||'',session=verifySession(cookieFromHeader(raw,'aethex_account'),runtimeSecret('ACCOUNT_SESSION_SECRET','account-session'));
  if(!session)return out(200,{ok:true,authenticated:false,plan:'guest',googleLoginConfigured:googleReady});
  const a=await getAccountById(session.sub);if(!sessionMatchesAccount(session,a))return out(200,{ok:true,authenticated:false,plan:'guest',googleLoginConfigured:googleReady});
  const ent=verifyEntitlement(cookieFromHeader(raw,'aethex_entitlement'));
  let plan=ent.ok?String(ent.payload?.product||'free'):(a.plan||'free');
  if(ent.ok&&a.plan!==plan){a.plan=plan;await updateAccount(a)}
  return out(200,{ok:true,authenticated:true,account:publicAccount({...a,plan}),plan,entitlementVerified:Boolean(ent.ok),googleLoginConfigured:googleReady});
};
export const config={path:'/api/account-plan'};
