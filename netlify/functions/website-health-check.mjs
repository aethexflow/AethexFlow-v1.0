import { enforceCapability } from './_safety-store.mjs';
import { runPagespeed } from './_pagespeed.mjs';
import { json, methodGuard, parseBody } from './_lib.mjs';
import { safeFetch, normalizeWebUrl, decode, stripTags, firstMatch, attrTag, countMatches, baseDomain } from './_safe-web.mjs';

const TRACKERS=[
 ['Google Analytics / Tag Manager',/google-analytics\.com|googletagmanager\.com|gtag\s*\(/i],
 ['Meta Pixel',/connect\.facebook\.net|facebook\.com\/tr|fbq\s*\(/i],
 ['Microsoft Clarity',/clarity\.ms|clarity\s*\(/i],
 ['Hotjar',/hotjar\.com|static\.hotjar\.com|hj\s*\(/i],
 ['TikTok Pixel',/analytics\.tiktok\.com|ttq\s*\(/i],
 ['LinkedIn Insight',/snap\.licdn\.com|linkedin.*insight/i]
];
const CTA_RX=/\b(contact|book|buy|get started|start now|try|request|schedule|call|quote|demo|shop|order|subscribe|sign up|download)\b/i;

function tags(html,name){return String(html||'').match(new RegExp(`<${name}\\b[^>]*>[\\s\\S]*?<\\/${name}>`,'gi'))||[]}
function openingTags(html,name){return String(html||'').match(new RegExp(`<${name}\\b[^>]*>`,'gi'))||[]}
function attr(tag,name){const m=new RegExp(`(?:^|[\\s<])${name}\\s*=\\s*(["'])(.*?)\\1`,'i').exec(tag||'');return m?m[2]:''}
function scorePart(points){return Math.max(0,Math.min(100,Math.round(points)))}
function finding(severity,title,detail){return {severity,title,detail}}
function robotsBlocksAll(text){
  const raw=String(text||'');
  const groups=raw.split(/(?=^\s*user-agent\s*:)/gmi);
  for(const group of groups){
    if(!/^\s*user-agent\s*:\s*\*\s*$/mi.test(group)) continue;
    if(/^\s*disallow\s*:\s*\/\s*(?:#.*)?$/mi.test(group)) return true;
  }
  return false;
}

async function smallText(url){
  try{const {res,buffer}=await safeFetch(url,{timeout:6500,maxBytes:350000,accept:'text/plain,text/xml,application/xml,text/html;q=0.5,*/*;q=0.2'});return {ok:res.ok,status:res.status,text:decode(buffer).slice(0,250000)}}catch{return {ok:false,status:null,text:''}}
}

export default async(request)=>{
const safetyState=await enforceCapability('public-tools');if(!safetyState.allowed)return new Response(JSON.stringify({ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Public tool execution is disabled.`}),{status:503,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
  const guard=methodGuard(request,['POST']);if(guard)return guard;
  try{
    const body=await parseBody(request);
    const input=normalizeWebUrl(body.url);
    const withLighthouse=body.includeLighthouse===true;
    // Google receives the inspected public URL only when the user opts in.
    // Validate the target before making any third-party PageSpeed request.
    const started=Date.now();
    const {res,url,buffer,bytes}=await safeFetch(input,{timeout:12000,maxBytes:2_000_000});
    const responseMs=Date.now()-started;
    if(!res.ok) throw new Error(`Website returned HTTP ${res.status}.`);
    const type=res.headers.get('content-type')||'';
    if(!/text\/html|application\/xhtml\+xml/i.test(type)) throw new Error('The target did not return an HTML page.');
    const html=decode(buffer);
    const final=new URL(url);
    const lighthouse=withLighthouse?await runPagespeed(final.href):{status:'not-requested',reason:'Optional Google Lighthouse audit not requested.'};
    const origin=final.origin;

    const title=firstMatch(html,/<title[^>]*>([\s\S]*?)<\/title>/i);
    const description=attrTag(html,'meta','name','description');
    const viewport=attrTag(html,'meta','name','viewport');
    const robotsMeta=attrTag(html,'meta','name','robots');
    const canonical=(()=>{for(const t of openingTags(html,'link')){if(/\brel\s*=\s*(["'])[^"']*canonical[^"']*\1/i.test(t))return attr(t,'href')}return ''})();
    const lang=(()=>{const m=/<html\b[^>]*\blang\s*=\s*(["'])(.*?)\1/i.exec(html);return m?m[2]:''})();
    const h1s=tags(html,'h1').map(stripTags).filter(Boolean);
    const h2Count=countMatches(html,/<h2\b/gi);
    const images=openingTags(html,'img');
    const imageAltPresent=images.filter(t=>/\balt\s*=\s*(["']).*?\1/i.test(t)&&attr(t,'alt').trim()).length;
    const inputs=openingTags(html,'input').filter(t=>!/type\s*=\s*(["'])(hidden|submit|button)\1/i.test(t));
    const labels=countMatches(html,/<label\b/gi);
    const buttons=[...tags(html,'button'),...tags(html,'a')].map(stripTags).filter(Boolean);
    const ctaCount=buttons.filter(x=>CTA_RX.test(x)).length;
    const mailto=/href\s*=\s*(["'])mailto:/i.test(html), tel=/href\s*=\s*(["'])tel:/i.test(html);
    const contactLink=/href\s*=\s*(["'])[^"']*(contact|book|quote|demo)[^"']*\1/i.test(html);
    const privacyLink=/href\s*=\s*(["'])[^"']*privacy[^"']*\1/i.test(html);
    const termsLink=/href\s*=\s*(["'])[^"']*(terms|conditions)[^"']*\1/i.test(html);
    const ogTitle=attrTag(html,'meta','property','og:title'),ogImage=attrTag(html,'meta','property','og:image');
    const twitter=attrTag(html,'meta','name','twitter:card');
    const schemaCount=countMatches(html,/application\/ld\+json/gi);
    const charset=/<meta\b[^>]*charset\s*=/i.test(html);
    const noindex=/\bnoindex\b/i.test(robotsMeta);
    const favicon=openingTags(html,'link').some(t=>/\brel\s*=\s*(["'])[^"']*icon[^"']*\1/i.test(t));
    const trackers=TRACKERS.filter(([,rx])=>rx.test(html)).map(([n])=>n);

    const headers={
      csp:!!res.headers.get('content-security-policy'),
      hsts:!!res.headers.get('strict-transport-security'),
      referrerPolicy:!!res.headers.get('referrer-policy'),
      permissionsPolicy:!!res.headers.get('permissions-policy'),
      xContentType:!!res.headers.get('x-content-type-options')
    };
    const [robots,sitemap]=await Promise.all([smallText(origin+'/robots.txt'),smallText(origin+'/sitemap.xml')]);
    const robotsDisallowsAll=robots.ok&&robotsBlocksAll(robots.text);
    const robotsAllows=robots.ok&&!robotsDisallowsAll;
    const sitemapPresent=sitemap.ok&&/(<urlset|<sitemapindex)/i.test(sitemap.text);

    let seo=0;
    seo+=title?14:0; seo+=description?12:0; seo+=h1s.length===1?14:h1s.length>0?7:0; seo+=canonical?10:0; seo+=viewport?10:0; seo+=lang?6:0; seo+=schemaCount?9:0; seo+=robots.ok?8:0; seo+=sitemapPresent?10:0; seo+=!noindex?7:0;
    let trust=0;
    trust+=final.protocol==='https:'?18:0; trust+=privacyLink?12:0; trust+=termsLink?9:0; trust+=(mailto||tel||contactLink)?14:0; trust+=favicon?5:0; trust+=headers.csp?9:0; trust+=headers.hsts?8:0; trust+=headers.referrerPolicy?7:0; trust+=headers.xContentType?6:0; trust+=headers.permissionsPolicy?5:0; trust+=robotsAllows?7:0;
    let access=0;
    access+=lang?12:0; access+=viewport?12:0; access+=charset?8:0; access+=title?8:0; access+=h1s.length===1?10:0; access+=h2Count?8:0; access+=images.length===0?22:(imageAltPresent/images.length)*22; access+=inputs.length===0?12:Math.min(12,(labels/Math.max(1,inputs.length))*12); access+=buttons.filter(Boolean).length?8:0;
    let conversion=0;
    conversion+=h1s.length===1?15:0; conversion+=description?8:0; conversion+=ctaCount?22:0; conversion+=(mailto||tel||contactLink)?18:0; conversion+=countMatches(html,/<form\b/gi)?12:0; conversion+=privacyLink?5:0; conversion+=termsLink?5:0; conversion+=ogTitle&&ogImage?8:0; conversion+=buttons.length?7:0;
    let machine=0;
    machine+=!noindex?22:0; machine+=robotsAllows?13:0; machine+=sitemapPresent?15:0; machine+=schemaCount?18:0; machine+=title?8:0; machine+=description?8:0; machine+=h1s.length===1?8:0; machine+=canonical?8:0;
    seo=scorePart(seo);trust=scorePart(trust);access=scorePart(access);conversion=scorePart(conversion);machine=scorePart(machine);
    const overall=scorePart(seo*.27+trust*.21+access*.17+conversion*.20+machine*.15);

    const findings=[];
    if(robotsDisallowsAll)findings.push(finding('critical','robots.txt blocks every public path for *','The wildcard user-agent group disallows /. Confirm this is intentional before relying on organic search.'));
    if(noindex)findings.push(finding('critical','Page is marked noindex','Search engines are being told not to index this page.'));
    if(!title)findings.push(finding('critical','Missing page title','Add a descriptive <title> that matches the page’s primary purpose.'));else if(title.length<25||title.length>70)findings.push(finding('medium','Title length deserves review',`Current title length: ${title.length} characters.`));
    if(!description)findings.push(finding('high','Missing meta description','Add a concise description that explains the page value and supports search snippets.'));
    if(h1s.length!==1)findings.push(finding('high',h1s.length?'Multiple H1 headings':'Missing H1 heading',`Observed ${h1s.length} H1 heading${h1s.length===1?'':'s'}.`));
    if(!viewport)findings.push(finding('high','Missing viewport meta tag','Mobile browsers may not render the page responsively.'));
    if(!canonical)findings.push(finding('medium','Canonical URL not observed','A canonical helps consolidate duplicate URL variants.'));
    if(!sitemapPresent)findings.push(finding('medium','XML sitemap not detected','No readable /sitemap.xml was observed during this quick check.'));
    if(!robots.ok)findings.push(finding('medium','robots.txt not detected','No readable /robots.txt was observed.'));
    if(images.length&&imageAltPresent<images.length)findings.push(finding('medium','Some images have no useful alt text',`${imageAltPresent} of ${images.length} images had non-empty alt text in the initial HTML.`));
    if(inputs.length&&labels<inputs.length)findings.push(finding('medium','Form labels may be incomplete',`${labels} labels were observed for ${inputs.length} non-hidden inputs. This is a heuristic, not a full accessibility test.`));
    if(!privacyLink)findings.push(finding('medium','Privacy link not obvious','A visible privacy policy helps trust, especially where forms, analytics or tracking are used.'));
    if(!termsLink)findings.push(finding('medium','Terms link not obvious','Business and paid-service sites usually benefit from clearly linked terms/conditions.'));
    if(!ctaCount)findings.push(finding('high','No clear action-oriented CTA detected','The initial HTML did not expose obvious contact, booking, trial, quote, demo or purchase language.'));
    if(!(mailto||tel||contactLink))findings.push(finding('high','Direct contact route not obvious','No mailto, tel or obvious contact/booking link was found in the initial HTML.'));
    if(!schemaCount)findings.push(finding('medium','No JSON-LD structured data observed','Relevant structured data can make entities and page purpose easier for machines to interpret.'));
    if(!headers.csp)findings.push(finding('medium','Content-Security-Policy not observed','A CSP can reduce the impact of certain injection attacks when configured correctly.'));
    if(final.protocol==='https:'&&!headers.hsts)findings.push(finding('medium','HSTS not observed','HTTPS sites can use HSTS to tell browsers to prefer secure connections.'));
    if(!trackers.length)findings.push(finding('pass','No common static tracker signature detected','This does not rule out JavaScript-injected or consent-gated tracking.'));
    if(findings.length<3)findings.push(finding('pass','Strong baseline','The quick check did not find many high-priority structural issues.'));

    return json(200,{ok:true,url:final.href,overall,scores:{seo,trust,accessibility:access,conversion,machineReadability:machine},metrics:{title,titleLength:title.length,descriptionLength:description.length,h1Count:h1s.length,h2Count,imageCount:images.length,imagesWithAlt:imageAltPresent,formInputs:inputs.length,labels,ctaCount,schemaCount,htmlKB:Number((bytes/1024).toFixed(1)),responseMs,trackers},signals:{canonical,lang,viewport:!!viewport,robots:robots.ok,robotsDisallowsAll,sitemap:sitemapPresent,noindex,https:final.protocol==='https:',privacyLink,termsLink,contactRoute:mailto||tel||contactLink,openGraph:!!(ogTitle&&ogImage),twitterCard:!!twitter,headers},findings:findings.slice(0,14),lighthouse,method:'Static public-page check of initial HTML, response headers, /robots.txt and /sitemap.xml. The static analyzer does not execute JavaScript; optional separately requested Google Lighthouse may execute it. This does not guarantee rankings, test legal compliance, or replace a full accessibility/security audit. Public HTTP/HTTPS requests use approved pinned IPv4 sockets per redirect to avoid DNS re-resolution after validation. IPv6-only targets are not yet supported.'});
  }catch(error){
    const detail=String(error?.message||'');
    const inputError=/Enter a|Only public|Only standard|too long|Invalid URL|Private\/local|Local\/private|network targets|IPv6-only|unsupported protocol/i.test(detail);
    return json(inputError?400:502,{ok:false,error:inputError?detail:'The target website could not be inspected. Confirm it is public and responding, then retry.'});
  }
};
export const config={path:'/.netlify/functions/website-health-check',rateLimit:{windowLimit:12,windowSize:60,aggregateBy:['ip','domain']}};
