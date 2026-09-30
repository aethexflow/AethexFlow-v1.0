const CONNECTORS_DISABLED = true;
const { safety }=require('./_safety-cjs');
const crypto=require('crypto');
const L=require('./connector-lib');

exports.handler=async(event)=>{
const safetyState=await safety('connectors');if(!safetyState.allowed)return L.json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Connectors are disabled.`,safety:safetyState});
  try{
    const path=String(event.path||''); const q=event.queryStringParameters||{};const keys=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets();
    if(event.httpMethod==='GET' && path.endsWith('/status')) return L.json(200,{ok:true,connectors:await L.connectorSummary(event,keys)});
    if(event.httpMethod==='POST' && path.endsWith('/disconnect')){
      let b={};try{b=JSON.parse(event.body||'{}')}catch{}
      const p=String(b.provider||''); if(!L.PROVIDERS.includes(p))return L.json(400,{error:'Unsupported connector'});
      if(!await L.activeAccount(event))return L.json(401,{ok:false,error:'Sign in required'});await L.disconnect(event,p);return L.json(200,{ok:true,provider:p},{'Set-Cookie':L.clearCookie(L.providerCookie(p))});
    }
    if(event.httpMethod==='GET' && path.endsWith('/start')){
      const p=String(q.provider||''); if(!L.PROVIDERS.includes(p))return L.json(400,{error:'Unsupported connector'});
      if(!L.configured(p,keys))return L.redirect(`${L.baseUrl()}/settings?connector=${encodeURIComponent(p)}&status=not-configured#integrations`);
      const account=await L.activeAccount(event);if(!account)return L.json(401,{ok:false,error:'Sign in to AethexFlow before connecting a service.'});const nonce=crypto.randomBytes(18).toString('base64url'); const state=L.encrypt({provider:p,nonce,created:Date.now(),aid:account.id,sv:account.sv});
      return L.redirect(L.oauthStart(p,state,keys),[L.cookie('aethex_oauth_state',state,{maxAge:600})]);
    }
    if(event.httpMethod==='GET' && path.endsWith('/callback')){
      const state=String(q.state||''), code=String(q.code||''); const fromCookie=L.decrypt(L.parseCookies(event).aethex_oauth_state);
      const decoded=L.decrypt(state); if(!state||!code||!decoded||!fromCookie||decoded.nonce!==fromCookie.nonce||decoded.provider!==fromCookie.provider||Date.now()-decoded.created>10*60*1000) return L.redirect(`${L.baseUrl()}/settings?connector=oauth&status=invalid-state#integrations`,[L.clearCookie('aethex_oauth_state')]);
      const account=await L.activeAccount(event);if(!account||account.id!==decoded.aid||account.sv!==Number(decoded.sv))return L.redirect(`${L.baseUrl()}/settings?connector=oauth&status=account-changed#integrations`,[L.clearCookie('aethex_oauth_state')]);const p=decoded.provider; const token=await L.tokenExchange(p,code,keys); const sess={provider:p,...token,connected_at:Date.now()};
      return L.redirect(`${L.baseUrl()}/settings?connector=${encodeURIComponent(p)}&status=connected#integrations`,[await L.storeSession(account,p,sess),L.clearCookie('aethex_oauth_state')]);
    }
    return L.json(404,{error:'Connector OAuth route not found'});
  }catch(e){return L.json(500,{error:'Connector request failed; please retry or contact support.'})}
};
