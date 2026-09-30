const crypto = require('crypto');
const { verifyEntitlement, tokenFromEvent } = require('./entitlement');

function json(statusCode, body, extraHeaders = {}) {
  return { statusCode, headers: { 'content-type':'application/json; charset=utf-8','cache-control':'no-store', ...extraHeaders }, body: JSON.stringify(body) };
}
function parseBody(event){ if(!event.body) return {}; try{return JSON.parse(event.body)}catch{throw Object.assign(new Error('Invalid JSON body'),{statusCode:400})} }
function safeEqual(a,b){const aa=Buffer.from(String(a||''));const bb=Buffer.from(String(b||''));if(!aa.length||aa.length!==bb.length)return false;return crypto.timingSafeEqual(aa,bb)}
function isPublicMode(){const v=String(process.env.AETHEX_PUBLIC_MODE??'true').toLowerCase();return !['false','0','off','no'].includes(v)}
function authorize(event, allowedProducts=[]){
  const expected=process.env.AETHEX_MASTER_KEY||process.env.OWNER_MASTER_KEY||process.env.AETHEX_AUDIT_TOOL_KEY;
  const supplied=event.headers?.['x-aethex-master-key']||event.headers?.['X-Aethex-Master-Key'];
  if(expected&&safeEqual(supplied,expected)) return {ok:true,mode:'owner'};
  const entitlement=verifyEntitlement(tokenFromEvent(event));
  if(entitlement.ok) {
    const allowed=Array.isArray(allowedProducts)?allowedProducts.filter(Boolean):[];
    const product=String(entitlement.payload?.product||'');
    if(!allowed.length || product==='pro' || product==='tools_creator' || product==='single_tool' || allowed.includes(product)) return {ok:true,mode:'licensed',entitlement:entitlement.payload};
    return {ok:false,statusCode:403,message:'Your Aethex license does not include this product.'};
  }
  if(isPublicMode() && (!allowedProducts.length || allowedProducts.includes('ai'))) return {ok:true,mode:'public'};
  if(isPublicMode()) return {ok:false,statusCode:401,message:'This capability requires its own valid product entitlement.'};
  if(!expected) return {ok:false,statusCode:503,message:'Aethex master/owner key is not configured on the server.'};
  return {ok:false,statusCode:401,message:'Valid Aethex owner/master key or license entitlement required.'};
}
function methodGuard(event,allowed=['POST']){if(!allowed.includes(event.httpMethod))return json(405,{ok:false,error:'Method not allowed'},{allow:allowed.join(', ')});return null}
module.exports={json,parseBody,authorize,methodGuard,isPublicMode};
