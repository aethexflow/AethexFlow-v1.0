const { safety } = require('./_safety-cjs');
const { json, parseBody, authorize, methodGuard } = require('./ai-lib/http');

const VERSION = '2026.09.13-phase3-browser-research';
const UA = 'AethexFlowResearch/1.0 (+https://aethexflow.online/)';

function normalizeUrl(raw){
  let value = String(raw || '').trim();
  if(!value) throw Object.assign(new Error('Enter a public website URL.'), { statusCode: 400 });
  if(value.length > 500) throw Object.assign(new Error('URL is too long.'), { statusCode: 413 });
  if(!/^https?:\/\//i.test(value)) value = 'https://' + value;
  const u = new URL(value);
  if(!['http:','https:'].includes(u.protocol)) throw Object.assign(new Error('Only http/https URLs are supported.'), { statusCode: 400 });
  if(u.username || u.password) throw Object.assign(new Error('URLs with embedded credentials are blocked.'), { statusCode: 400 });
  if(u.port && !((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443'))) throw Object.assign(new Error('Only standard public web ports are supported.'), { statusCode: 400 });
  u.hash = '';
  return u;
}
async function assertPublicUrl(raw){
  // Historical QA helper delegates to the exact production pinned resolver.
  const {assertPublicUrl:validate}=await import('./_safe-web.mjs');
  return validate(raw);
}
function stripTags(s=''){
  return String(s).replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<noscript[\s\S]*?<\/noscript>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#(?:39|x27);/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/\s+/g,' ').trim();
}
function attr(html, tag, key, value, wanted='content'){
  const tags = String(html).match(new RegExp(`<${tag}\\b[^>]*>`, 'gi')) || [];
  for(const t of tags){
    const attrs={};
    for(const m of t.matchAll(/([:\w-]+)\s*=\s*(["'])(.*?)\2/gi)) attrs[m[1].toLowerCase()] = m[3];
    if(String(attrs[key]||'').toLowerCase() === String(value).toLowerCase()) return attrs[wanted] || '';
  }
  return '';
}
function first(html, rx){const m=rx.exec(String(html||'')); return m ? stripTags(m[1]||m[2]||'') : '';}
function extractLinks(html, base){
  const out=[];
  for(const m of String(html||'').matchAll(/<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)){
    try{
      const url=new URL(m[2], base).href;
      if(!/^https?:\/\//i.test(url)) continue;
      const text=stripTags(m[3]).slice(0,120);
      if(text && !out.some(x=>x.url===url)) out.push({text,url});
    }catch{}
    if(out.length>=30) break;
  }
  return out;
}
function extractPage(html, url, bytes){
  const title=first(html, /<title[^>]*>([\s\S]*?)<\/title>/i) || attr(html,'meta','property','og:title') || attr(html,'meta','name','twitter:title');
  const description=attr(html,'meta','name','description') || attr(html,'meta','property','og:description') || attr(html,'meta','name','twitter:description');
  const headings=[];
  for(const m of String(html||'').matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi)){
    const text=stripTags(m[2]).slice(0,180); if(text) headings.push({level:Number(m[1]), text}); if(headings.length>=20) break;
  }
  const text=stripTags(html).replace(/\b(?:sk|AIza|ghp|github_pat|xox[baprs])-[-A-Za-z0-9_]{12,}\b/g,'[REDACTED_SECRET]').replace(/(api[_ -]?key|token|password|recovery code)\s*[:=]\s*\S+/ig,'$1: [REDACTED]').slice(0,50000);
  return { ok:true, kind:'page', url, title, description, headings, text, links:extractLinks(html,url), bytes, extractedAt:new Date().toISOString() };
}
async function boundedFetch(raw,{accept='text/html,*/*;q=0.4',maxBytes=2_000_000}={}){
  // Shared resolver pins validated IP to the actual socket on every redirect hop.
  const {safeFetch,decode}=await import('./_safe-web.mjs');
  const out=await safeFetch(raw,{accept,maxBytes,timeout:12000});
  return {res:out.res,url:out.url,text:decode(out.buffer),bytes:out.bytes};
}
async function searchWeb(query,key=''){
  key=String(key||process.env.BRAVE_SEARCH_API_KEY||'');
  if(!key) throw Object.assign(new Error('BRAVE_SEARCH_API_KEY is not configured. Add it before live web search.'), { statusCode:503, code:'SEARCH_NOT_CONFIGURED' });
  const url=new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', String(query||'').slice(0,400));
  url.searchParams.set('count', '8');
  url.searchParams.set('safesearch', 'moderate');
  url.searchParams.set('extra_snippets', 'true');
  const res=await fetch(url, { signal:AbortSignal.timeout(12000), headers:{ Accept:'application/json', 'X-Subscription-Token':key }});
  const data=await res.json().catch(()=>({}));
  if(!res.ok) throw Object.assign(new Error(data?.message || `Search HTTP ${res.status}`), { statusCode:502 });
  const results=(data?.web?.results||[]).slice(0,8).map((r,i)=>({ n:i+1, title:r.title||'', url:r.url||'', snippet:[r.description, ...(r.extra_snippets||[]).slice(0,2)].filter(Boolean).join(' ').slice(0,900) }));
  return { ok:true, kind:'search', provider:'brave', query:String(query||''), results, searchedAt:new Date().toISOString() };
}
exports._private = { normalizeUrl, assertPublicUrl, extractPage };
exports.handler = async (event) => {
  const safetyState = await safety('web'); if (!safetyState.allowed) return json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Web research is disabled by owner safety control.`,safety:safetyState});

  const guard=methodGuard(event, ['GET','POST']); if(guard) return guard;
  const auth=authorize(event, ['ai']); if(!auth.ok) return json(auth.statusCode, { ok:false, error:auth.message });
  try{
    let braveKey='';try{braveKey=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecret('BRAVE_SEARCH_API_KEY')}catch{};braveKey=braveKey||process.env.BRAVE_SEARCH_API_KEY||''
    if(event.httpMethod === 'GET'){
      return json(200, { ok:true, version:VERSION, capabilities:{ search:Boolean(braveKey), readPublicPage:true, ssrfGuard:'pinned-ipv4', citations:true, localBridge:false }, notes:'Search key is managed in Owner → API Connections. Public page reads pin approved IPv4 sockets; IPv6-only sites are currently unsupported.' });
    }
    const body=parseBody(event); const action=String(body.action || 'search');
    if(action==='search'){
      const q=String(body.query||body.prompt||'').trim(); if(!q) return json(400,{ok:false,error:'Search query required.'});
      return json(200, await searchWeb(q,braveKey));
    }
    if(action==='read'){
      const target=String(body.url||'').trim(); if(!target) return json(400,{ok:false,error:'URL required.'});
      const fetched=await boundedFetch(target);
      const ctype=fetched.res.headers.get('content-type') || '';
      if(!/^text\/html|^application\/xhtml\+xml|^text\//i.test(ctype)) return json(415,{ok:false,error:'Only readable text/html pages are supported in this phase.', contentType:ctype});
      return json(200, extractPage(fetched.text, fetched.url, fetched.bytes));
    }
    return json(400,{ok:false,error:'Unsupported research action.'});
  }catch(err){
    return json(err.statusCode || 500, { ok:false, code:err.code || 'RESEARCH_FAILED', error:err.message || 'Research failed.' });
  }
};
