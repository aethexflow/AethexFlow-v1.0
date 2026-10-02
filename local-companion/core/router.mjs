import {publicQuery} from './privacy.mjs';
import {siteSearch} from './site-search.mjs';
import {predict} from './intent.mjs';
const shortcuts={youtube:'https://www.youtube.com',google:'https://www.google.com',github:'https://github.com',gmail:'https://mail.google.com',drive:'https://drive.google.com',wikipedia:'https://www.wikipedia.org',netlify:'https://app.netlify.com',canva:'https://www.canva.com',facebook:'https://www.facebook.com',instagram:'https://www.instagram.com',twitter:'https://x.com',x:'https://x.com',aethexflow:'https://aethexflow.online'};
const safeUrl=(raw)=>{if(raw==='about:blank')return raw;let u;try{u=new URL(raw)}catch{return null}if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;if([...u.searchParams.keys()].some(k=>/(?:password|passwd|token|api.?key|secret|session|otp|auth|code|cookie|key)/i.test(k)))return null;const h=u.hostname.toLowerCase().replace(/\.$/,'');if(!h||h==='localhost'||h.endsWith('.localhost')||h.endsWith('.local')||h.endsWith('.internal')||h==='0.0.0.0'||h==='[::1]'||/^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^224\.|^255\./.test(h)||/^\d+\.\d+\.\d+\.\d+$/.test(h)||h.includes(':'))return null;return u.href;};
export function interpret(raw){const text=String(raw||'').normalize('NFKC').trim().slice(0,3000),s=text.toLowerCase();const classification=predict(text);const result=(type,args={},note='')=>({kind:'command',type,args,note,classification});if(!text)return{kind:'help',message:'Aap kya karwana chahte hain?',classification};
if(/^(stop|cancel|ruk jao|بس کرو|رک جاؤ|توقف)$/i.test(s))return result('stop');
const calcPrefix=text.match(/^(?:calculate|calc|hisab|hisaab|calculate karo|hisab karo|حساب|احسب)\s+(.+)$/i);
const calcBare=(/^[\s\d.+\-*/^()%]+$/.test(text)&&/[\d)]\s*[-+*/^%]\s*[\d(]/.test(text))||/^\s*\d+(?:\.\d+)?\s*%\s*(?:of|ka)\s*\d+(?:\.\d+)?\s*$/i.test(text);
if(calcPrefix||calcBare)return result('calculate',{expression:(calcPrefix?.[1]||text).trim()});
if(/^(?:what(?:'s| is)?\s+)?(?:the\s+)?(?:time|date|day)(?:\s+now|\s+today)?\??$|^(?:time|date|day)\s+(?:btao|batao|bta do)|وقت|تاریخ|آج کون سا دن/i.test(s))return result('local_time');

const sitePlan=siteSearch(text);if(sitePlan)return {...sitePlan,classification};
if(/^(?:go\s*)?back\b|\bpich(?:la|he)\s*page\b|واپس|پیچھے|ارجع للخلف/.test(s))return result('back');
if(/^(?:go\s*)?forward\b|\bagay\s*jao\b|آگے|تقدم للأمام/.test(s))return result('forward');
if(/\b(reload|refresh)\b|ریفر[یی]ش|دوبارہ لوڈ|حدّث الصفحة/.test(s))return result('reload');
if(/\b(scroll|neeche|niche|upar|upar jao)\b|نیچے|اوپر|انزل|اصعد/.test(s))return result('scroll',{value:/\b(up|upar)\b|اوپر|اصعد/.test(s)?-600:600});
if(/\b(new tab|naya tab|nai tab)\b|نیا ٹیب|تبويب جديد/.test(s))return result('new_tab');
if(/\b(show tabs|list tabs|tabs dikhao)\b|ٹیب دکھاؤ|اعرض التبويبات/.test(s))return result('tabs');
if(/\b(read (this |the )?page|summari[sz]e (this |the )?page|page par kya|is page ko parho)\b|صفح[ہه] پڑھ|اس صفحے کا خلاصہ|اقرأ الصفحة/.test(s))return result('read');
if(/\b(my docs|my documents|documents mein|docs mein|search docs|search document)\b|دستاویز میں|مستندات|المستندات/.test(s))return result('docs',{query:text.replace(/^(?:find|search|look for)\s*/i,'').replace(/\b(my docs|my documents|documents mein|docs mein|search docs|search document|about|for)\b/gi,'').replace(/دستاویز میں|مستندات|المستندات/g,'').trim()});
if(/\b(open tools|tools kholo)\b|ٹولز کھولو/.test(s))return result('navigate',{url:'https://aethexflow.online/tools'});
if(/\b(youtube audit|یوٹیوب آڈٹ)\b/.test(s)&&/open|khol|کھول|افتح/.test(s))return result('navigate',{url:'https://aethexflow.online/tools'});
const urlMatch=text.match(/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:[:]\d+)?(?:\/[^\s]*)?/i);
const openWord=/\b(open|visit|go to|navigate|khol|kholo|kholdo|kholo na)\b|کھول|افتح|اذهب إلى|براوزر/.test(s);
if(openWord||/^(?:https?:\/\/|www\.)/i.test(s)){
 const suppliedUrl=text.match(/https?:\/\/\S+/i);if(suppliedUrl&&!safeUrl(suppliedUrl[0]))return{kind:'blocked',message:'Local/private or unsafe URL is blocked in automatic navigation.',classification};
 if(urlMatch){const url=safeUrl(/^https?:\/\//i.test(urlMatch[0])?urlMatch[0]:`https://${urlMatch[0]}`);return url?result('navigate',{url}):{kind:'blocked',message:'Local/private or unsafe URL is blocked in automatic navigation.',classification};}
 for(const [alias,url] of Object.entries(shortcuts))if(new RegExp(`\\b${alias}\\b`,'i').test(s)||alias==='youtube'&&/یوٹیوب|يوتيوب/.test(s)||alias==='google'&&/گوگل|جوجل/.test(s))return result('navigate',{url});
 if(/\b(browser|brow[sz]er)\b|براوزر/.test(s))return result('launch');
 return{kind:'help',message:'Konsi site kholni hai? Website ka naam ya URL batayein.',classification};
}
if(/\b(search|google pe|google par|dhoondo|dhundo|find on web|look up)\b|سرچ|تلاش|ڈھونڈ|ابحث/.test(s)){
 let q=text.replace(/^(?:(?:web|internet) (?:pe|par) (?:search(?: karo| kar do)?|dhoondo)?|ویب پر (?:سرچ(?: کرو)?|تلاش(?: کرو)?)?|گوگل پر (?:تلاش(?: کرو)?|سرچ(?: کرو)?)?|search(?: for)?|google (?:pe|par)(?: search(?: karo)?)?|find on web|look up|سرچ(?: کرو)?|تلاش(?: کرو)?|ابحث(?: عن)?)\s*/i,'').replace(/\s*(?:search (?:karo|kar do)|dhoondo|dhundo|تلاش کرو|سرچ کرو|ڈھونڈو|ابحث)\s*$/i,'').trim();if(!q)return{kind:'help',message:'Kis topic ko search karna hai?',classification};const check=publicQuery(q);if(!check.ok)return{kind:'blocked',message:check.reason,classification};return result('navigate',{url:`https://www.google.com/search?q=${encodeURIComponent(q)}`,query:q});
}
const click=text.match(/^(?:click|press|click karo|dabao|کلک کرو|دباؤ|اضغط)\s+(?:on\s+)?(.+)$/i);if(click){const label=click[1].trim().replace(/^['"]|['"]$/g,'');if(!label||label.length>100)return{kind:'help',message:'Button ka exact label batayein.',classification};return{kind:'proposal',type:'click',label,classification,message:`Click “${label}” on the current page? Review before execution.`};}
// The trained classifier is a conservative fallback, never an unrestricted command generator.
// Require an intent-specific lexical cue and a strong class margin; high-impact actions cannot originate here.
if(classification.margin>=6&&text.length<=140){
 if(classification.label==='back'&&/\b(previous|back|pichay|pichhe|wapas|wapis)\b|پچھل|واپس|ارجع|رجوع/.test(s))return result('back',{},'trained-model-assisted');
 if(classification.label==='read'&&/\b(page|safha)\b|صفح[ہه]/.test(s)&&/\b(read|parho|explain|summarize)\b|پڑھ|خلاصہ|اقرأ/.test(s))return result('read',{},'trained-model-assisted');
}
if(classification.label==='search'&&classification.margin>=4&&/\b(find|look up|search|dhoondo|dhundo)\b|تلاش|سرچ|ابحث/.test(s)){
 const q=text.replace(/^(?:please\s+)?(?:find|look up|search(?: for)?|dhoondo|dhundo)\s*/i,'').trim();
 if(q.length>=3){const check=publicQuery(q);if(!check.ok)return{kind:'blocked',message:check.reason,classification};return result('navigate',{url:`https://www.google.com/search?q=${encodeURIComponent(q)}`,query:q},'trained-model-assisted');}
}
return{kind:'chat',text,classification};}
export {safeUrl};
