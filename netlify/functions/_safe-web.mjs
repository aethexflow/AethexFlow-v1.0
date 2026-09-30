/** Public read-only website egress. DNS is resolved once per hop; the socket is
 * pinned to the validated IPv4 address instead of allowing a second DNS lookup.
 * IPv6-only targets are deliberately unsupported until a separately audited
 * IPv6 global-address classifier and egress implementation are available.
 */
import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';

export function normalizeWebUrl(raw){
  let value=String(raw||'').trim();
  if(!value) throw new Error('Enter a public website or domain.');
  if(value.length>500) throw new Error('That URL is too long.');
  if(!/^https?:\/\//i.test(value)) value='https://'+value;
  const u=new URL(value);
  if(!['http:','https:'].includes(u.protocol)) throw new Error('Only public http/https websites are supported.');
  if(u.username||u.password) throw new Error('URLs containing credentials are not supported.');
  if(u.port&&!((u.protocol==='http:'&&u.port==='80')||(u.protocol==='https:'&&u.port==='443'))) throw new Error('Only standard public web ports (80/443) are supported.');
  u.hash='';
  return u;
}

function ipv4Private(ip){
  const p=ip.split('.').map(Number);
  if(p.length!==4||p.some(x=>!Number.isInteger(x)||x<0||x>255)) return true;
  return p[0]===0 || p[0]===10 || p[0]===127 ||
    (p[0]===100&&p[1]>=64&&p[1]<=127) ||
    (p[0]===169&&p[1]===254) ||
    (p[0]===172&&p[1]>=16&&p[1]<=31) ||
    (p[0]===192&&p[1]===0&&p[2]===0) ||
    (p[0]===192&&p[1]===0&&p[2]===2) ||
    (p[0]===192&&p[1]===88&&p[2]===99) ||
    (p[0]===192&&p[1]===168) ||
    (p[0]===198&&(p[1]===18||p[1]===19)) ||
    (p[0]===198&&p[1]===51&&p[2]===100) ||
    (p[0]===203&&p[1]===0&&p[2]===113) || p[0]>=224;
}

export function isPublicIPv4(ip){return net.isIP(ip)===4&&!ipv4Private(ip)}

/** Returns one approved address, to be used directly by the socket lookup. */
export async function resolvePublicTarget(raw,{lookup=dns.lookup}={}){
  const u=raw instanceof URL?normalizeWebUrl(raw.href):normalizeWebUrl(raw);
  const host=u.hostname.toLowerCase().replace(/\.$/,'').replace(/^\[|\]$/g,'');
  if(!host||host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||host.endsWith('.lan')||host.endsWith('.test')) throw new Error('Local/private websites are not supported.');
  if(net.isIP(host)===6) throw new Error('IPv6-only audit targets are not supported.');
  if(net.isIP(host)===4){
    if(!isPublicIPv4(host)) throw new Error('Private/local network targets are not supported.');
    return {url:u,address:host};
  }
  const answers=await lookup(host,{all:true,verbatim:true});
  if(!Array.isArray(answers)||!answers.length) throw new Error('The website hostname could not be resolved.');
  // No IPv6 socket is ever attempted. Any private IPv4 answer fails closed.
  const v4=answers.filter(r=>r.family===4);
  if(v4.some(r=>!isPublicIPv4(r.address))) throw new Error('Private/local network targets are not supported.');
  if(!v4.length) throw new Error('IPv6-only audit targets are not supported.');
  return {url:u,address:v4[0].address};
}

export async function assertPublicUrl(raw){return (await resolvePublicTarget(raw)).url}

/** The injected request implementation is only for offline socket-lookup tests. */
function pinnedRequest(url,address,{timeout,maxBytes,accept,userAgent,requestImpl}){
  return new Promise((resolve,reject)=>{
    const request=(requestImpl|| (url.protocol==='https:'?https.request:http.request));
    let completed=false;
    const finish=(err,result)=>{if(completed)return;completed=true;if(err)reject(err);else resolve(result)};
    const options={method:'GET',agent:false,signal:AbortSignal.timeout(timeout),maxHeaderSize:16384,
      headers:{'user-agent':userAgent,'accept':accept,'accept-encoding':'identity'},
      family:4,lookup:(_host,_opts,callback)=>callback(null,address,4)};
    const req=request(url,options,res=>{
      const headers=new Headers();
      for(const [key,val] of Object.entries(res.headers||{})){
        if(Array.isArray(val))for(const entry of val)headers.append(key,entry);
        else if(val!==undefined)headers.set(key,String(val));
      }
      const status=res.statusCode||502;
      const meta={status,ok:status>=200&&status<300,headers};
      if([301,302,303,307,308].includes(status)){
        res.resume();finish(null,{res:meta,redirect:headers.get('location')});return;
      }
      const declared=Number(headers.get('content-length')||0);
      if(Number.isFinite(declared)&&declared>maxBytes){res.destroy();finish(new Error('The response is too large for this quick check.'));return}
      const parts=[];let total=0;
      res.on('data',chunk=>{
        total+=chunk.length;
        if(total>maxBytes){res.destroy();finish(new Error('The response is too large for this quick check.'));return}
        parts.push(chunk);
      });
      res.on('error',err=>finish(err));
      res.on('end',()=>{if(!completed){const buffer=Buffer.concat(parts,total);finish(null,{res:meta,buffer,bytes:total})}});
    });
    req.on('error',err=>finish(err));
    req.end();
  });
}

export async function safeFetch(raw,{timeout=10000,maxBytes=2_000_000,accept='text/html,*/*;q=0.5',lookup,requestImpl}={}){
  let current=normalizeWebUrl(raw);
  const visited=new Set();
  for(let hop=0;hop<5;hop++){
    if(visited.has(current.href)) throw new Error('Redirect loop detected.');
    visited.add(current.href);
    const target=await resolvePublicTarget(current,lookup?{lookup}:undefined);
    const result=await pinnedRequest(target.url,target.address,{timeout,maxBytes,accept,requestImpl,userAgent:'AethexFlowPublicAudit/3.1 (+https://aethexflow.online/)'});
    if(result.redirect!==undefined){
      if(!result.redirect) throw new Error(`Redirect returned HTTP ${result.res.status} without a destination.`);
      current=normalizeWebUrl(new URL(result.redirect,current).href);
      continue;
    }
    return {...result,url:current.href};
  }
  throw new Error('Too many redirects.');
}

export function decode(buffer){return new TextDecoder().decode(buffer)}
export function stripTags(s){return String(s||'').replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#(?:39|x27);/gi,"'").replace(/\s+/g,' ').trim()}
export function firstMatch(html,rx){const m=rx.exec(String(html||''));return m?stripTags(m[1]||m[2]||'').trim():''}
export function attrTag(html,tag,attr,value,targetAttr='content'){
  const tags=String(html||'').match(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))||[];
  for(const t of tags){
    const attrs={};
    for(const m of t.matchAll(/([:\w-]+)\s*=\s*(["'])(.*?)\2/gi)) attrs[m[1].toLowerCase()]=m[3];
    if(String(attrs[attr]||'').toLowerCase()===String(value).toLowerCase()) return attrs[targetAttr]||'';
  }
  return '';
}
export function countMatches(text,rx){return (String(text||'').match(rx)||[]).length}
export function baseDomain(host){return String(host||'').replace(/^www\./,'').toLowerCase()}
