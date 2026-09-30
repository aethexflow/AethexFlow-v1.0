// AethexFlow R8.2 Cloudflare Pages advanced-mode frontend gateway.
// Netlify remains the sole backend for Node serverless functions, encrypted vault,
// Netlify Blobs and account/session state. No secrets or user data stored here.
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const ownerRoot='/vqxmtprnkswzfdhy';
// The Owner auth function uses a Netlify custom path, not /api/. It must never
// fall through to the static SPA (which would return HTML to the login client).
const isApi=p=>p.startsWith('/api/')||p.startsWith('/.netlify/functions/')||p===ownerRoot+'/auth';
const privatePage=p=>p===ownerRoot||p.startsWith(ownerRoot+'/')||/^(?:\/account|\/settings|\/projects|\/library|\/memory|\/automations|\/my-workspace|\/chat|\/team|\/admin)(?:\/|$)/.test(p);
const csp="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://assets.lemonsqueezy.com https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https: http://127.0.0.1:47321; frame-src 'self' https: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
function secureAssetResponse(response,url){
  const headers=new Headers(response.headers);
  // _headers applies to static assets, not arbitrary responses returned by an
  // advanced-mode Worker. Keep the SPA fallback's original path private.
  headers.set('x-content-type-options','nosniff');
  headers.set('referrer-policy','strict-origin-when-cross-origin');
  headers.set('permissions-policy','camera=(self), microphone=(self), geolocation=()');
  if(!headers.has('content-security-policy'))headers.set('content-security-policy',csp);
  if(privatePage(url.pathname)){
    headers.set('x-robots-tag','noindex, nofollow, noarchive');
    headers.set('cache-control','no-store');
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
function backend(env,publicOrigin){
  try {
    const u=new URL(String(env.AETHEX_NETLIFY_API_ORIGIN||''));
    // Prevent SSRF, redirect loops and accidental proxy to the public Cloudflare domain.
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!/^[-a-z0-9]+\.netlify\.app$/i.test(u.hostname)||u.origin===publicOrigin)return null;
    return u;
  }catch{return null}
}
function copyCookies(src,dest){
  const all=typeof src.getSetCookie==='function'?src.getSetCookie():src.get('set-cookie')?[src.get('set-cookie')]:[];
  dest.delete('set-cookie');
  for(const c of all)dest.append('set-cookie',String(c).replace(/;\s*Domain=[^;]*/gi,''));
}
function apiOriginAllowed(request,front){
  const origin=request.headers.get('origin');
  const site=String(request.headers.get('sec-fetch-site')||'').toLowerCase();
  if(origin&&origin!==front.origin)return false;
  if(!['GET','HEAD','OPTIONS'].includes(request.method)){
    // Same-origin browser requests only. External webhooks must use the signed Netlify URL.
    if(origin!==front.origin||site==='cross-site'||site==='same-site')return false;
  }
  return true;
}
async function serveAsset(req,env,url){
  if(url.pathname===ownerRoot)return secureAssetResponse(new Response(null,{status:302,headers:{location:ownerRoot+'/studio'}}),url);
  let r=await env.ASSETS.fetch(req);
  const ownerHtml=url.pathname===ownerRoot+'/studio.html'||url.pathname===ownerRoot+'/safety.html';
  if(r.status===404&&['GET','HEAD'].includes(req.method)&&(!url.pathname.includes('.')||ownerHtml)){
    const legal=new Set(['/privacy','/terms','/data-deletion','/cookie-policy','/refund-policy']);
    const route=legal.has(url.pathname.replace(/\/$/,''))?url.pathname.replace(/\/$/,'')+'/index.html':'/index.html';
    r=await env.ASSETS.fetch(new Request(new URL(route,url),req));
  }
  return secureAssetResponse(r,url);
}
export default {
  async fetch(request,env){
    const front=new URL(request.url),p=front.pathname;
    if(p==='/__aethex_cf_gateway_health')return json(200,{ok:true,mode:'cloudflare-pages-frontend-netlify-api',backendConfigured:Boolean(backend(env,front.origin)),productionIntegrationVerified:false});
    if(!isApi(p))return serveAsset(request,env,front);
    if(!apiOriginAllowed(request,front))return json(403,{ok:false,code:'CROSS_ORIGIN_BLOCKED'});
    const up=backend(env,front.origin);
    if(!up)return json(503,{ok:false,code:'NETLIFY_BACKEND_NOT_CONFIGURED',error:'This Cloudflare frontend requires a separate HTTPS Netlify API deployment and AETHEX_NETLIFY_API_ORIGIN binding.'});
    const target=new URL(p+front.search,up.origin);
    const headers=new Headers(request.headers);
    for(const k of ['host','cf-connecting-ip','x-forwarded-host','x-forwarded-proto','x-forwarded-for','x-real-ip','forwarded','content-length'])headers.delete(k);
    // Browser origin was checked above. The backend should now apply its *own*
    // cookie, signature, CSRF, role, account and tenant checks to this request.
    headers.set('origin',up.origin);
    headers.set('referer',up.origin+'/');
    headers.set('sec-fetch-site','same-origin');
    let response;
    try{response=await fetch(new Request(target,{method:request.method,headers,body:['GET','HEAD'].includes(request.method)?undefined:request.body,duplex:'half',redirect:'manual'}));}
    catch{return json(502,{ok:false,code:'NETLIFY_BACKEND_UNREACHABLE'});}
    const out=new Headers(response.headers);
    copyCookies(response.headers,out);
    const location=out.get('location');
    if(location){try{const next=new URL(location,up.origin);if(next.origin===up.origin)out.set('location',front.origin+next.pathname+next.search+next.hash);}catch{}}
    out.set('cache-control','no-store');out.set('x-content-type-options','nosniff');out.set('referrer-policy','strict-origin-when-cross-origin');out.delete('access-control-allow-origin');out.delete('access-control-allow-credentials');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers:out});
  }
};
