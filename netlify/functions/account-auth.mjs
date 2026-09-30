import crypto from 'node:crypto';
import { normalizeEmail,passwordValid,newToken,tokenHash,hashPassword,verifyPassword,signSession,verifySession,cookieFromHeader,ACCOUNT_COOKIE,publicAccount,sessionMatchesAccount } from './_account-core.mjs';
import { getAccountByEmail,getAccountById,putAccount,updateAccount } from './_account-store.mjs';
import { env, secret as runtimeSecret } from './_runtime-secrets.mjs';

const GOOGLE_STATE_COOKIE='aethex_google_oauth_state';
const js=(s,b,h={})=>new Response(JSON.stringify(b),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...h}});
const isQaRuntime=()=>env('QA_ACCOUNT_STORE')==='memory'||process.env.NODE_ENV==='test'||env('CONTEXT')==='test';
const baseUrl=req=>{
  const requestOrigin=new URL(req.url).origin;
  const candidates=isQaRuntime()
    ? [requestOrigin,env('AETHEX_PUBLIC_SITE_URL'),env('URL')]
    : [env('AETHEX_PUBLIC_SITE_URL'),env('URL'),requestOrigin];
  for(const candidate of candidates){try{const u=new URL(candidate);if(u.protocol==='https:'||u.hostname==='localhost'||u.hostname==='127.0.0.1')return u.origin}catch{}}
  return requestOrigin;
};
const accountSecret=()=>runtimeSecret('ACCOUNT_SESSION_SECRET','account-session');
const secretValue=(name,secrets={})=>secrets?.[name]||env(name);
const googleConfigured=(secrets={})=>Boolean(secretValue('GOOGLE_CLIENT_ID',secrets)&&secretValue('GOOGLE_CLIENT_SECRET',secrets));
const verificationRequired=(auth={})=>typeof auth.emailVerification==='boolean'?auth.emailVerification:String(env('AETHEX_REQUIRE_EMAIL_VERIFICATION')||'true').toLowerCase()!=='false';
function accountSession(req){const token=cookieFromHeader(req.headers.get('cookie')||'');return verifySession(token,accountSecret())}
function setCookie(token,max=1209600){return `${ACCOUNT_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${max}`}
function clearCookie(){return `${ACCOUNT_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`}
function googleStateCookie(value,max=600){return `${GOOGLE_STATE_COOKIE}=${encodeURIComponent(value)}; Path=/api/; HttpOnly; Secure; SameSite=Lax; Max-Age=${max}`}
function clearGoogleStateCookie(){return googleStateCookie('',0)}
const b64url=buf=>Buffer.from(buf).toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
function pkceVerifier(){return b64url(crypto.randomBytes(48)).slice(0,96)}
function pkceChallenge(verifier){return b64url(crypto.createHash('sha256').update(verifier).digest())}
function oauthCookieKey(){return crypto.createHash('sha256').update(runtimeSecret('AETHEX_MASTER_KEY','oauth-state')||accountSecret()||'aethex-oauth-local').digest()}
function sealOauthState(payload){const iv=crypto.randomBytes(12),key=oauthCookieKey(),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);const body=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final()]),tag=cipher.getAuthTag();return b64url(Buffer.concat([iv,tag,body]))}
function openOauthState(value){try{const raw=Buffer.from(String(value||'').replace(/-/g,'+').replace(/_/g,'/'),'base64');if(raw.length<29)return null;const iv=raw.subarray(0,12),tag=raw.subarray(12,28),body=raw.subarray(28);const decipher=crypto.createDecipheriv('aes-256-gcm',oauthCookieKey(),iv);decipher.setAuthTag(tag);return JSON.parse(Buffer.concat([decipher.update(body),decipher.final()]).toString('utf8'))}catch{return null}}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function redirect(location,cookies=[]){const h=new Headers({'location':location,'cache-control':'no-store','x-robots-tag':'noindex,nofollow'});for(const c of cookies.filter(Boolean))h.append('set-cookie',c);return new Response(null,{status:302,headers:h})}
function googleRedirectUri(req){const configured=env('AETHEX_GOOGLE_REDIRECT_URI')||env('GOOGLE_REDIRECT_URI');if(configured){try{const u=new URL(configured);if(u.protocol==='https:'||u.hostname==='localhost'||u.hostname==='127.0.0.1')return u.toString()}catch{}}return `${baseUrl(req)}/api/account-auth?action=google-callback`}
function googleStart(req,secrets={},auth={}){
  if(auth.googleLogin===false)return js(403,{ok:false,code:'GOOGLE_LOGIN_DISABLED',error:'Google login is disabled by the AethexFlow owner.'});
  if(!googleConfigured(secrets))return js(503,{ok:false,code:'GOOGLE_LOGIN_NOT_CONFIGURED',error:'Google login needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'});
  const state=newToken(32),codeVerifier=pkceVerifier(),q=new URLSearchParams({client_id:secretValue('GOOGLE_CLIENT_ID',secrets),redirect_uri:googleRedirectUri(req),response_type:'code',scope:'openid email profile',state,prompt:'select_account',access_type:'online',include_granted_scopes:'true',code_challenge:pkceChallenge(codeVerifier),code_challenge_method:'S256'});
  const sealed=sealOauthState({stateHash:tokenHash(state),codeVerifier,createdAt:Date.now(),redirectUri:googleRedirectUri(req)});
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`,[googleStateCookie(sealed)]);
}
async function googleCallback(req,u,secrets={},auth={}){
  if(auth.googleLogin===false)return js(403,{ok:false,code:'GOOGLE_LOGIN_DISABLED',error:'Google login is disabled by the AethexFlow owner.'});
  if(!googleConfigured(secrets))return js(503,{ok:false,code:'GOOGLE_LOGIN_NOT_CONFIGURED',error:'Google login is not configured.'});
  if(u.searchParams.get('error'))return redirect(`/account?auth_error=${encodeURIComponent(u.searchParams.get('error'))}`,[clearGoogleStateCookie()]);
  const state=u.searchParams.get('state')||'',sealed=cookieFromHeader(req.headers.get('cookie')||'',GOOGLE_STATE_COOKIE),code=u.searchParams.get('code')||'';
  const oauthState=openOauthState(sealed);
  if(!state||!oauthState||!oauthState.codeVerifier||!code||tokenHash(state)!==oauthState.stateHash)return js(400,{ok:false,error:'Google sign-in state is invalid or expired.'},{'set-cookie':clearGoogleStateCookie()});
  const tr=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:secretValue('GOOGLE_CLIENT_ID',secrets),client_secret:secretValue('GOOGLE_CLIENT_SECRET',secrets),redirect_uri:googleRedirectUri(req),grant_type:'authorization_code',code_verifier:String(oauthState.codeVerifier)}),signal:AbortSignal.timeout(12000)});
  const td=await tr.json().catch(()=>({}));if(!tr.ok||!td.access_token)throw Object.assign(new Error(td.error_description||td.error||'Google token exchange failed.'),{statusCode:502});
  const ur=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{authorization:`Bearer ${td.access_token}`},signal:AbortSignal.timeout(12000)}),profile=await ur.json().catch(()=>({}));
  if(!ur.ok)throw Object.assign(new Error('Google profile lookup failed.'),{statusCode:502});
  // A missing verification claim is not evidence of a verified mailbox.
  const email=normalizeEmail(profile.email),googleSub=String(profile.sub||'').trim();
  if(!email||profile.email_verified!==true||!googleSub)return js(403,{ok:false,error:'Google did not return a verified account identity.'},{'set-cookie':clearGoogleStateCookie()});
  let a=await getAccountByEmail(email),now=new Date().toISOString();
  if(!a){
    a={id:crypto.randomUUID(),email,emailVerified:true,plan:'free',authProviders:['google'],googleSub,displayName:String(profile.name||'').slice(0,120),createdAt:now,updatedAt:now};
    const created=await putAccount(a,{onlyIfNew:true});if(!created)a=await getAccountByEmail(email);
  }
  if(!a)throw new Error('Account creation failed.');
  // Email addresses can be reassigned. Never overwrite a previously linked
  // Google's stable subject based solely on an email match.
  if(a.googleSub&&a.googleSub!==googleSub)return js(409,{ok:false,code:'GOOGLE_IDENTITY_MISMATCH',error:'This email is linked to a different Google identity.'},{'set-cookie':clearGoogleStateCookie()});
  // A verified password account must be linked from an authenticated session.
  // For an UNVERIFIED password registration, a verified Google identity for the same
  // mailbox may safely claim it only if the unverified password credential is removed.
  // This prevents a pre-registration attacker from gaining access after Google verifies the victim.
  const hasPassword=!a.googleSub&&Array.isArray(a.authProviders)&&a.authProviders.includes('password');
  if(hasPassword&&a.emailVerified)return js(409,{ok:false,code:'ACCOUNT_LINK_REQUIRED',error:'Sign in with your password first before linking Google to this verified account.'},{'set-cookie':clearGoogleStateCookie()});
  if(hasPassword&&!a.emailVerified){delete a.passwordHash;a.authProviders=a.authProviders.filter(x=>x!=='password');a.sessionVersion=Number(a.sessionVersion||0)+1;}
  a.emailVerified=true;a.googleSub=googleSub;a.authProviders=[...new Set([...(Array.isArray(a.authProviders)?a.authProviders:[]),'google'])];if(!a.displayName&&profile.name)a.displayName=String(profile.name).slice(0,120);a=await updateAccount(a);
  const token=signSession({sub:a.id,email:a.email,sv:Number(a.sessionVersion||0)},accountSecret());
  return redirect('/account?auth=google',[clearGoogleStateCookie(),setCookie(token)]);
}
async function sendEmail({to,subject,html},secrets={}){
  const key=secretValue('RESEND_API_KEY',secrets),from=env('AETHEX_AUTH_FROM_EMAIL')||'AethexFlow <noreply@aethexflow.online>';
  if(!key)return {sent:false,reason:'email-provider-not-configured'};
  try{
    const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({from,to:[to],subject,html}),signal:AbortSignal.timeout(12000)});
    if(!r.ok){
      // Do not expose vendor response bodies, addresses, or credentials to browsers/logs.
      console.error('Account email provider rejected request with HTTP status',r.status);
      const reason=r.status===403?'email-provider-rejected':r.status===401?'email-provider-credentials':r.status===429?'email-provider-rate-limited':'email-provider-error';
      return {sent:false,reason};
    }
    return {sent:true}; // Accepted by email API, not proof of inbox delivery.
  }catch(e){console.error('Account email request failed:',e?.name||'network');return {sent:false,reason:'email-provider-unreachable'}}
}
async function issueVerification(req,a,secrets={}){const token=newToken(),expires=Date.now()+24*3600e3;a.verifyTokenHash=tokenHash(token);a.verifyTokenExpiresAt=expires;await updateAccount(a);const link=`${baseUrl(req)}/api/account-auth?action=verify&token=${encodeURIComponent(token)}&email=${encodeURIComponent(a.email)}`;const mail=await sendEmail({to:a.email,subject:'Verify your AethexFlow account',html:`<p>Verify your AethexFlow account:</p><p><a href="${esc(link)}">Verify email</a></p><p>This link expires in 24 hours.</p>`},secrets);return {mail,devToken:env('CONTEXT')!=='production'&&env('AETHEX_AUTH_DEV_TOKENS')==='true'?token:undefined}}
async function issueReset(req,a,secrets={}){const token=newToken(),expires=Date.now()+30*60e3;a.resetTokenHash=tokenHash(token);a.resetTokenExpiresAt=expires;await updateAccount(a);const link=`${baseUrl(req)}/account?reset=${encodeURIComponent(token)}&email=${encodeURIComponent(a.email)}`;const mail=await sendEmail({to:a.email,subject:'Reset your AethexFlow password',html:`<p>Use this link to reset your password:</p><p><a href="${esc(link)}">Reset password</a></p><p>This link expires in 30 minutes.</p>`},secrets);return {mail,devToken:env('CONTEXT')!=='production'&&env('AETHEX_AUTH_DEV_TOKENS')==='true'?token:undefined}}

export default async(req)=>{
  try{
    // QA/unit-test mode must never read production owner vaults or runtime config.
    // Netlify injects production env/blob state during builds; allowing tests to read it
    // makes deterministic tests depend on live owner settings and can trigger real vendors.
    let ownerSecrets={};
    let ownerConfig=null;
    if(!isQaRuntime()){
      try{ownerSecrets=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets(['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','RESEND_API_KEY'])}catch{}
      try{ownerConfig=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig()}catch{}
    }
    const runtimeAuth=ownerConfig?.auth||{};
    const googleAllowed=runtimeAuth.googleLogin!==false;
    const signupAllowed=runtimeAuth.publicSignup!==false;
    if(req.method==='GET'){
      const u=new URL(req.url),action=u.searchParams.get('action');
      if(action==='google-start')return googleStart(req,ownerSecrets,runtimeAuth);
      if(action==='diagnostics')return js(200,{ok:true,googleLoginConfigured:googleAllowed&&googleConfigured(ownerSecrets),googleLoginAllowed:googleAllowed,publicSignupAllowed:signupAllowed,googleRedirectUri:googleRedirectUri(req),emailProviderConfigured:Boolean(secretValue('RESEND_API_KEY',ownerSecrets)),emailFrom:env('AETHEX_AUTH_FROM_EMAIL')||'AethexFlow <noreply@aethexflow.online>',emailVerificationRequired:verificationRequired(runtimeAuth),siteBaseUrl:baseUrl(req)});
      if(action==='google-callback'||u.pathname==='/api/account-google/callback')return await googleCallback(req,u,ownerSecrets,runtimeAuth);
      if(action==='verify'){
        const email=normalizeEmail(u.searchParams.get('email')),token=u.searchParams.get('token')||'',a=email?await getAccountByEmail(email):null;if(!a||!a.verifyTokenHash||Date.now()>Number(a.verifyTokenExpiresAt||0)||tokenHash(token)!==a.verifyTokenHash)return new Response('<h1>Verification link is invalid or expired.</h1>',{status:400,headers:{'content-type':'text/html; charset=utf-8'}});a.emailVerified=true;delete a.verifyTokenHash;delete a.verifyTokenExpiresAt;await updateAccount(a);return redirect('/account?verified=1')
      }
      const session=accountSession(req);if(!session)return js(200,{ok:true,authenticated:false,googleLoginConfigured:googleAllowed&&googleConfigured(ownerSecrets),googleLoginAllowed:googleAllowed,publicSignupAllowed:signupAllowed,emailVerificationRequired:verificationRequired(runtimeAuth)});const a=await getAccountById(session.sub);return js(200,{ok:true,authenticated:sessionMatchesAccount(session,a),account:sessionMatchesAccount(session,a)?publicAccount(a):null,googleLoginConfigured:googleAllowed&&googleConfigured(ownerSecrets),googleLoginAllowed:googleAllowed,publicSignupAllowed:signupAllowed,emailVerificationRequired:verificationRequired(runtimeAuth)});
    }
    if(req.method!=='POST')return js(405,{ok:false,error:'Method not allowed.'});
    let b={};try{b=await req.json()}catch{return js(400,{ok:false,error:'Invalid JSON.'})}const action=String(b.action||'');
    if(action==='logout'){
      const old=accountSession(req),account=old?await getAccountById(old.sub):null;
      if(account&&sessionMatchesAccount(old,account)){
        // Invalidate other device sessions too; explicit safety-first logout policy.
        const C=(await import('./connector-lib.js')).default;
        await C.revokeAllForAccount(account.id);
        account.sessionVersion=Number(account.sessionVersion||0)+1;
        await updateAccount(account);
      }
      const h=new Headers({'cache-control':'no-store','content-type':'application/json; charset=utf-8'});
      h.append('set-cookie',clearCookie());
      const C=(await import('./connector-lib.js')).default;
      for(const cookie of C.clearAllConnectorCookies())h.append('set-cookie',cookie);
      return new Response(JSON.stringify({ok:true,allDeviceSessionsRevoked:Boolean(account)}),{status:200,headers:h});
    }
    if(action==='signup'){
      if(!signupAllowed)return js(403,{ok:false,code:'PUBLIC_SIGNUP_DISABLED',error:'New public account registration is currently disabled.'});
      const email=normalizeEmail(b.email),password=String(b.password||'');if(!email||!passwordValid(password))return js(400,{ok:false,error:'Use a valid email and a password of at least 10 characters.'});if(await getAccountByEmail(email))return js(409,{ok:false,error:'An account already exists for this email.'});
      const now=new Date().toISOString(),a={id:crypto.randomUUID(),email,passwordHash:hashPassword(password),emailVerified:false,plan:'free',authProviders:['password'],createdAt:now,updatedAt:now};const created=await putAccount(a,{onlyIfNew:true});if(!created)return js(409,{ok:false,error:'An account already exists for this email.'});if(!verificationRequired(runtimeAuth)){const token=signSession({sub:a.id,email:a.email,sv:Number(a.sessionVersion||0)},accountSecret());return js(201,{ok:true,created:true,authenticated:true,emailVerificationRequired:false,account:publicAccount(a)},{'set-cookie':setCookie(token)})}const info=await issueVerification(req,a,ownerSecrets);return js(201,{ok:true,created:true,emailVerificationRequired:true,emailSent:info.mail.sent,emailFailureReason:info.mail.sent?undefined:info.mail.reason,devVerificationToken:info.devToken});
    }
    if(action==='login'){
      const email=normalizeEmail(b.email),password=String(b.password||''),a=email?await getAccountByEmail(email):null;if(!a||!a.passwordHash||!verifyPassword(password,a.passwordHash))return js(401,{ok:false,error:'Email or password is incorrect.'});if(!a.emailVerified&&verificationRequired(runtimeAuth))return js(403,{ok:false,code:'EMAIL_NOT_VERIFIED',error:'Verify your email before signing in.'});const token=signSession({sub:a.id,email:a.email,sv:Number(a.sessionVersion||0)},accountSecret());return js(200,{ok:true,authenticated:true,account:publicAccount(a)},{'set-cookie':setCookie(token)});
    }
    if(action==='resend-verification'){
      const email=normalizeEmail(b.email),a=email?await getAccountByEmail(email):null;if(!a||a.emailVerified)return js(200,{ok:true});const info=await issueVerification(req,a,ownerSecrets);return js(200,{ok:true,emailSent:info.mail.sent,emailFailureReason:info.mail.sent?undefined:info.mail.reason,devVerificationToken:info.devToken});
    }
    if(action==='forgot-password'){
      const email=normalizeEmail(b.email),a=email?await getAccountByEmail(email):null;let devResetToken;if(a?.passwordHash){const info=await issueReset(req,a,ownerSecrets);devResetToken=info.devToken}return js(200,{ok:true,accepted:true,devResetToken});
    }
    if(action==='reset-password'){
      const email=normalizeEmail(b.email),token=String(b.token||''),password=String(b.password||''),a=email?await getAccountByEmail(email):null;if(!a||!passwordValid(password)||!a.resetTokenHash||Date.now()>Number(a.resetTokenExpiresAt||0)||tokenHash(token)!==a.resetTokenHash)return js(400,{ok:false,error:'Reset link is invalid, expired, or the new password is too short.'});a.passwordHash=hashPassword(password);a.authProviders=[...new Set([...(Array.isArray(a.authProviders)?a.authProviders:[]),'password'])];delete a.resetTokenHash;delete a.resetTokenExpiresAt;a.sessionVersion=Number(a.sessionVersion||0)+1;await updateAccount(a);return js(200,{ok:true,passwordReset:true,otherSessionsRevoked:true,localVaultUnaffected:true});
    }
    return js(400,{ok:false,error:'Unsupported account action.'});
  }catch(e){console.error('Account auth error:',e?.message||e);return js(e.statusCode||500,{ok:false,error:e?.message||'Account request failed.'})}
};
export const config={path:['/api/account-auth','/api/account-google/callback']};
