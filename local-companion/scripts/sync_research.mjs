/** Owner-initiated downloader of publicly linked PDFs. Never shipped to the public Netlify site. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {getResearchCatalog} from '../core/research.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const target=path.join(root,'knowledge','ahlesunnat','pdfs');
const manifestPath=path.join(root,'data','research-download-manifest.json');
const source=getResearchCatalog();
const args=process.argv.slice(2);
const value=(key,fallback)=>{const i=args.indexOf(key);return i>=0?Number(args[i+1]):fallback};
const maxFiles=Math.min(200,Math.max(1,value('--max-files',100)));
const maxTotal=Math.min(1500,Math.max(10,value('--max-total-mb',500)))*1024*1024;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const decode=s=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n)));
export function safeSourceURL(raw,base=source.source_url){
 const u=new URL(decode(raw),base);
 if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||!/(^|\.)ahlesunnatpak\.com$/i.test(u.hostname))throw new Error('Off-site or unsafe URL not allowed: '+u.hostname);
 u.hash='';return u.href;
}
export function extractDetails(html){
 const urls=[...String(html).matchAll(/(?:href|data-href)\s*=\s*["']([^"']*\/download\/research-papers\/\d+[^"']*)["']/gi)];
 return [...new Set(urls.map(x=>{try{return safeSourceURL(x[1])}catch{return null}}).filter(Boolean))];
}
export function extractPdfLinks(html,pageURL){
 const out=[];
 for(const match of String(html).matchAll(/<a\b([^>]+)>([\s\S]*?)<\/a>/gi)){
   const attrs=match[1],text=match[2].replace(/<[^>]*>/g,' ').trim();
   const href=attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
   if(!href||!(/\.pdf(?:[?#]|$)|\/pdf\//i.test(href)||/\bdownload\b/i.test(`${text} ${attrs}`)))continue;
   try{const url=safeSourceURL(href,pageURL);if(!out.includes(url))out.push(url)}catch{}
 }
 for(const match of String(html).matchAll(/<(?:iframe|embed)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)){
   if(!/\.pdf(?:[?#]|$)/i.test(match[1]))continue;
   try{const url=safeSourceURL(match[1],pageURL);if(!out.includes(url))out.push(url)}catch{}
 }
 return out;
}
async function get(url,maxBytes){
 let current=safeSourceURL(url),res;
 for(let i=0;i<4;i++){
  const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),22000);
  try{res=await fetch(current,{redirect:'manual',signal:ctrl.signal,headers:{'User-Agent':'AethexFlowOwnerResearchIndexer/1.0 (personal-use; published PDF links)'}});
   if([301,302,303,307,308].includes(res.status)){
    current=safeSourceURL(res.headers.get('location')||'',current);await res.body?.cancel();continue;
   }
   if(!res.ok)throw new Error('HTTP '+res.status);
   const declared=Number(res.headers.get('content-length')||0);
   if(declared>maxBytes)throw new Error('Content-Length exceeds size limit');
   let parts=[],bytes=0;
   for await(const chunk of res.body){bytes+=chunk.length;if(bytes>maxBytes)throw new Error('Response exceeded size limit');parts.push(Buffer.from(chunk))}
   return{url:current,data:Buffer.concat(parts),type:res.headers.get('content-type')||''};
  }finally{clearTimeout(t)}
 }
 throw new Error('Too many redirects');
}
function paperMatch(html){
 const decoded=decode(String(html)).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 return source.papers.find(p=>decoded.includes(p.title_ur.slice(0,Math.min(13,p.title_ur.length))));
}
export async function sync(){
 fs.mkdirSync(target,{recursive:true,mode:0o700});fs.mkdirSync(path.dirname(manifestPath),{recursive:true,mode:0o700});
 const previous=fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath,'utf8')):[];
 const existing=new Set(previous.filter(x=>x.sha256&&fs.existsSync(path.join(target,x.filename))).map(x=>x.url));
 let listing;try{listing=(await get(source.source_url,4*1024*1024)).data.toString('utf8')}catch(e){console.error('Could not fetch source; site may be unreachable:',e.message);return{status:'BLOCKED_SITE_UNREACHABLE',downloaded:0,errors:[e.message]}}
 const detailUrls=[...new Set([...source.papers.map(x=>x.detail_url).filter(Boolean),...extractDetails(listing)])];
 let files=0,total=0,matched=0,errors=[];
 for(const page of detailUrls){if(files>=maxFiles||total>=maxTotal)break;
  try{
   const html=(await get(page,4*1024*1024)).data.toString('utf8');
   const paper=paperMatch(html)||source.papers.find(p=>p.detail_url===page);
   if(!paper){errors.push(`No verifiable paper identity for detail: ${page}`);continue}
   matched++;
   const links=extractPdfLinks(html,page);
   if(!links.length){errors.push(`No direct PDF link surfaced on ${page}`);continue}
   for(let i=0;i<links.length&&files<maxFiles&&total<maxTotal;i++){
    const url=links[i];if(existing.has(url))continue;
    try{
     const data=(await get(url,Math.min(60*1024*1024,maxTotal-total))).data;
     if(!data.subarray(0,5).equals(Buffer.from('%PDF-')))throw new Error('Link response is not a PDF');
     const digest=crypto.createHash('sha256').update(data).digest('hex');
     const filename=`${paper.id}_${String(i+1).padStart(2,'0')}_${digest.slice(0,12)}.pdf`;
     fs.writeFileSync(path.join(target,filename),data,{flag:'wx',mode:0o600});
     previous.push({paperId:paper.id,url,filename,sha256:digest,bytes:data.length,fetchedAt:new Date().toISOString(),scope:'PRIVATE_OWNER_ONLY'});
     fs.writeFileSync(manifestPath,JSON.stringify(previous,null,2),{mode:0o600});
     existing.add(url);files++;total+=data.length;
     console.log(`Downloaded ${filename} (${data.length} bytes)`);
    }catch(e){errors.push(`${paper.id}: ${e.message}`)}
    await pause(400);
   }
  }catch(e){errors.push(`Detail page ${page}: ${e.message}`)}
  await pause(400);
 }
 const status=files?'DOWNLOADED_PDFS_NEED_LOCAL_TEXT_EXTRACTION':'NO_NEW_PDFS';
 return{status,detailPagesDiscovered:detailUrls.length,papersMatched:matched,downloaded:files,totalBytes:total,errors};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=await sync();console.log(JSON.stringify(result,null,2));if(result.status==='BLOCKED_SITE_UNREACHABLE')process.exitCode=1;
}
