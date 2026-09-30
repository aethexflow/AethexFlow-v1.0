import dns from 'node:dns/promises';
import { json, methodGuard, parseBody } from './_lib.mjs';
import { safeFetch } from './_safe-web.mjs';

function cleanDomain(raw){
  let x=String(raw||'').trim().toLowerCase();
  if(!x) throw new Error('Enter a domain name.');
  x=x.replace(/^https?:\/\//,'').split('/')[0].split(':')[0].replace(/^www\./,'');
  if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(x)) throw new Error('Enter a valid public domain, for example example.com.');
  return x;
}
async function safe(promise,fallback=[]){try{return await promise}catch{return fallback}}
function txtFlat(rows){return (rows||[]).map(parts=>parts.join('')).filter(Boolean)}
function parseDmarc(record){const p=/\bp\s*=\s*([^;\s]+)/i.exec(record||'')?.[1]?.toLowerCase()||null;const rua=/\brua\s*=/i.test(record||'');return {policy:p,aggregateReports:rua}}
function grade(score){return score>=85?'Strong':score>=65?'Good':score>=45?'Needs work':'Weak'}

export default async(request)=>{
 const guard=methodGuard(request,['POST']);if(guard)return guard;
 try{
  const body=await parseBody(request);const domain=cleanDomain(body.domain);
  const [mx,txt,dmarcTxt,ns,a4,a6,mtaTxt,bimiTxt]=await Promise.all([
   safe(dns.resolveMx(domain)),safe(dns.resolveTxt(domain)),safe(dns.resolveTxt('_dmarc.'+domain)),safe(dns.resolveNs(domain)),safe(dns.resolve4(domain)),safe(dns.resolve6(domain)),safe(dns.resolveTxt('_mta-sts.'+domain)),safe(dns.resolveTxt('default._bimi.'+domain))
  ]);
  const rootTxt=txtFlat(txt),dmarcRows=txtFlat(dmarcTxt),mtaRows=txtFlat(mtaTxt),bimiRows=txtFlat(bimiTxt);
  const spf=rootTxt.find(x=>/^v=spf1\b/i.test(x))||'';
  const dmarc=dmarcRows.find(x=>/^v=dmarc1\b/i.test(x))||'';
  const dmarcInfo=parseDmarc(dmarc);
  let web={ok:false,status:null,https:false,redirected:false,hsts:false,csp:false};
  try{const f=await safeFetch('https://'+domain,{timeout:8000,maxBytes:220000});web={ok:f.res.ok,status:f.res.status,https:new URL(f.url).protocol==='https:',redirected:new URL(f.url).hostname.replace(/^www\./,'')!==domain,hsts:!!f.res.headers.get('strict-transport-security'),csp:!!f.res.headers.get('content-security-policy')}}catch{}
  let score=0;
  if(a4.length||a6.length)score+=10;
  if(ns.length>=2)score+=8;
  if(web.ok&&web.https)score+=12;
  if(web.hsts)score+=5;
  if(mx.length)score+=20;
  if(spf)score+=18;
  if(dmarc)score+=17;
  if(dmarcInfo.policy==='quarantine'||dmarcInfo.policy==='reject')score+=7;else if(dmarcInfo.policy==='none')score+=2;
  if(dmarcInfo.aggregateReports)score+=3;
  const mta=mtaRows.some(x=>/^v=stsv1\b/i.test(x));if(mta)score+=3;
  const bimi=bimiRows.some(x=>/^v=bimi1\b/i.test(x));if(bimi)score+=2;
  score=Math.min(100,score);
  const findings=[];
  if(!mx.length)findings.push({severity:'critical',title:'No MX records found',detail:'This domain does not currently advertise standard mail-exchange servers.'});
  if(!spf)findings.push({severity:'high',title:'SPF record not found',detail:'SPF helps receiving systems evaluate which servers are authorized to send mail for the domain.'});
  if(!dmarc)findings.push({severity:'high',title:'DMARC record not found',detail:'DMARC adds policy and reporting on top of SPF/DKIM alignment.'});
  else if(dmarcInfo.policy==='none')findings.push({severity:'medium',title:'DMARC is monitoring only',detail:'The observed p=none policy collects information but does not request quarantine/reject handling.'});
  if(!(a4.length||a6.length))findings.push({severity:'high',title:'No A/AAAA website address observed',detail:'The root domain did not return an IPv4 or IPv6 address in this check.'});
  if(!web.ok)findings.push({severity:'medium',title:'HTTPS website check failed',detail:'The tool could not confirm a successful HTTPS page response. This may be intentional for email-only domains.'});
  if(web.ok&&!web.hsts)findings.push({severity:'medium',title:'HSTS not observed',detail:'The HTTPS response did not include Strict-Transport-Security.'});
  if(mx.length)findings.push({severity:'pass',title:'Mail exchange records present',detail:`${mx.length} MX record${mx.length===1?'':'s'} observed.`});
  if(spf)findings.push({severity:'pass',title:'SPF record present',detail:spf.slice(0,220)});
  if(dmarc)findings.push({severity:'pass',title:'DMARC record present',detail:`Policy: ${dmarcInfo.policy||'not parsed'}${dmarcInfo.aggregateReports?' · aggregate reporting configured':''}.`});
  return json(200,{ok:true,domain,score,grade:grade(score),dns:{ipv4:a4,ipv6:a6,nameservers:ns,mx:mx.sort((a,b)=>a.priority-b.priority)},email:{spf:spf||null,dmarc:dmarc||null,dmarcPolicy:dmarcInfo.policy,mtaSts:mta,bimi},web,findings,limitations:['DKIM cannot be tested reliably without knowing the sender/provider selector.','A DNS configuration can look correct and mail can still land in spam because reputation, content, authentication alignment and sending behavior also matter.','This is a configuration check, not a deliverability guarantee.']});
 }catch(error){return json(400,{ok:false,error:error?.message||'Unable to check this domain.'})}
};
export const config={path:'/.netlify/functions/domain-email-trust',rateLimit:{windowLimit:20,windowSize:60,aggregateBy:['ip','domain']}};
