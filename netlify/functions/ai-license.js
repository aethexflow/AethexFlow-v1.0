const crypto=require('crypto');
const { json, parseBody, methodGuard }=require('./ai-lib/http');
const { COOKIE, signEntitlement }=require('./ai-lib/entitlement');

function env(name){return globalThis.Netlify?.env?.get?.(name)||process.env[name]||''}
function configuredProducts(){
  return {
    aiProductId:String(env('AETHEX_AI_PRODUCT_ID')||env('LEMONSQUEEZY_PRODUCT_ID')||'1339565'),
    aiVariantId:String(env('AETHEX_AI_VARIANT_ID')||env('LEMONSQUEEZY_AI_VARIANT_ID')||'2092852'),
    toolsCreatorProductId:String(env('AETHEX_TOOLS_CREATOR_PRODUCT_ID')||'1380904'),
    toolsCreatorVariantId:String(env('AETHEX_TOOLS_CREATOR_VARIANT_ID')||'2157049'),
    singleToolProductId:String(env('AETHEX_SINGLE_TOOL_PRODUCT_ID')||env('AETHEX_TOOLS_CREATOR_PRODUCT_ID')||'1380904'),
    singleToolVariantId:String(env('AETHEX_SINGLE_TOOL_VARIANT_ID')||env('AETHEX_TOOLS_CREATOR_VARIANT_ID')||'2157049')
  };
}
function productFromMeta(meta={}){
  const productId=String(meta.product_id||meta.productId||'');
  const variantId=String(meta.variant_id||meta.variantId||'');
  const c=configuredProducts();
  if(productId===c.aiProductId && variantId===c.aiVariantId) return 'ai';
  if(productId===c.toolsCreatorProductId && variantId===c.toolsCreatorVariantId) return 'tools_creator';
  if(productId===c.singleToolProductId && variantId===c.singleToolVariantId) return 'single_tool';
  return null;
}
function instanceName(event,email=''){
  const raw=`${email}|${event.headers?.['user-agent']||''}`;
  return `Aethex Web ${crypto.createHash('sha256').update(raw).digest('hex').slice(0,12)}`;
}
function entitlementCookie(token,maxAge){
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
function clearCookie(){return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`}
async function lemonLicense(action,params){
  const form=new URLSearchParams(params);
  const res=await fetch(`https://api.lemonsqueezy.com/v1/licenses/${action}`,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:form.toString(),signal:AbortSignal.timeout(15000)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok) throw Object.assign(new Error(data?.error||`License API HTTP ${res.status}`),{statusCode:res.status===404?404:502});
  return data;
}
exports.handler=async(event)=>{
  const guard=methodGuard(event,['POST']); if(guard) return guard;
  try{
    const body=parseBody(event);
    if(body.action==='clear') return json(200,{ok:true,cleared:true},{'set-cookie':clearCookie()});
    const action=body.action==='validate'?'validate':'activate';
    const licenseKey=String(body.licenseKey||'').trim(); if(licenseKey.length<12||licenseKey.length>200) return json(400,{ok:false,error:'Valid license key required.'});
    const email=String(body.email||'').trim().toLowerCase().slice(0,254);
    const params={license_key:licenseKey};
    if(action==='activate') params.instance_name=String(body.instanceName||instanceName(event,email)).slice(0,100);
    if(action==='validate'&&body.instanceId) params.instance_id=String(body.instanceId).slice(0,200);
    const data=await lemonLicense(action,params);
    const valid=action==='activate'?Boolean(data.activated):Boolean(data.valid);
    if(!valid) return json(403,{ok:false,error:data.error||'License is not valid.'});
    const product=productFromMeta(data.meta||{});
    if(!product) return json(403,{ok:false,code:'LICENSE_PRODUCT_MISMATCH',error:'This license does not belong to the configured Aethex Flow product/variant.'});
    const customerEmail=String(data?.meta?.customer_email||data?.meta?.customer?.email||'').toLowerCase();
    if(email&&customerEmail&&email!==customerEmail) return json(403,{ok:false,error:'Email does not match the purchase.'});
    const status=String(data?.license_key?.status||'').toLowerCase();
    if(status!=='active') return json(403,{ok:false,error:`License status is ${status||'unknown'}; an active license is required.`});
    const token=signEntitlement({sub:String(data?.license_key?.id||'license'),product,productId:String(data?.meta?.product_id||''),variantId:String(data?.meta?.variant_id||''),licenseStatus:status});
    const ttlHours=Math.max(1,Math.min(24*365,Number(env('AETHEX_ENTITLEMENT_TTL_HOURS')||168)));
    return json(200,{ok:true,valid:true,product,instanceId:data?.instance?.id||body.instanceId||null,licenseStatus:status,expiresAt:data?.license_key?.expires_at||null},{'set-cookie':entitlementCookie(token,ttlHours*3600)});
  }catch(err){console.error('License error:',err?.message||err);return json(err.statusCode||500,{ok:false,error:err?.message||'License verification failed.'});}
};
