import {searchUrl} from './private-vault.js';
/** Deterministic, browser-only task interpretation. No third-party LLM receives page data. */
export type BrowserPlan={type:'navigate'|'read'|'signup'|'find'|'search';url?:string;label:string;hint:string};
const sites:Record<string,string>={tiktok:'https://www.tiktok.com/',google:'https://www.google.com/',youtube:'https://www.youtube.com/',instagram:'https://www.instagram.com/',facebook:'https://www.facebook.com/',fiverr:'https://www.fiverr.com/',github:'https://github.com/',linkedin:'https://www.linkedin.com/',x:'https://x.com/'};
const signup=/(?:account|اکاؤنٹ|اکاونٹ|signup|sign up|register|رجسٹر|کھاتہ|create account)/i;
export function planBrowserTask(input:string,currentUrl=''):BrowserPlan{
 const text=input.trim();if(text.length<3||text.length>320)throw Error('Describe a short browser task (3–320 characters).');
 const wantsSearch=/(?:\b(?:search|google\s+(?:for|pe|par)|look\s+up|find\s+online)\b|سرچ|تلاش|گوگل\s*(?:پر|پہ|میں))/i.test(text);
 if(wantsSearch){const q=text.replace(/(?:google|گوگل)\s*(?:pe|par|par\s+search|پر|پہ|میں)?/gi,'').replace(/(?:search|سرچ|تلاش|look\s+up|find\s+online|karo|krdo|کر(?:و|یں)?|کر دو|please|ابھی|فوراً)/gi,'').trim();if(!q)throw Error('Specify a public search topic.');return {type:'search',url:searchUrl(q),label:'Search Google (send public query)',hint:`Confirm: your search topic will be sent to Google. Its AI Overview may be wrong or missing. Check the original source pages; local browser research is not automatically saved or sent to Aethex cloud.`};}
 const raw=text.match(/https?:\/\/[^\s<>"']+/i)?.[0],site=Object.keys(sites).find(k=>new RegExp(`\\b${k}\\b`,'i').test(text));
 let url=raw||sites[site||''];
 if(!url&&/^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/[^\s]*)?$/i.test(text))url='https://'+text;
 if(url){const u=new URL(url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||/(?:password|token|api_key|secret|otp)=/i.test(u.search))throw Error('Use a public URL without credentials or private tokens.');url=u.href}
 const wantsSignup=signup.test(text)&&/(?:bana|بن|create|کھول|open|sign|register|رجسٹر)/i.test(text);
 if(url)return {type:wantsSignup?'signup':'navigate',url,label:wantsSignup?'Open website and inspect its sign-up controls':'Open website in isolated Chromium',hint:wantsSignup?'AI can guide registration on the actual website. Enter passwords, OTP and CAPTCHA directly in Chromium; approve final submission.':'Browser navigation is local. The visited website receives normal requests.'};
 if(/(?:read|پڑھ|observe|page|صفحہ|overview)/i.test(text))return {type:'read',label:'Read active page locally',hint:'Page contents remain in the browser; nothing is sent to a cloud AI.'};
 if(/(?:search|تلاش|google|سرچ)/i.test(text))throw Error('Enter a public search topic or URL. Do not include private account data.');
 if(/(?:click|دبا|press|select)/i.test(text))return {type:'find',label:'Find requested button on active page',hint:'Inspect the live page and review a matching control before clicking.'};
 return {type:'read',label:'Inspect page before acting',hint:currentUrl?'Read the active page and decide the next safe action.':'Open a website first.'};
}
export function browserCandidate(intent:string,els:Array<{id:string;text:string;aria?:string;sensitive?:boolean;tag?:string;type?:string}>){
 const account=signup.test(intent),click=/(?:click|دبا|press|select)\s+(.+)/i.exec(intent)?.[1]?.trim();
 const matches=els.filter(e=>!e.sensitive && e.id && ['a','button'].includes(e.tag||'') && (account?/(?:sign ?up|create account|register|join|رجسٹر|اکاؤنٹ بنائیں)/i.test([e.text,e.aria].join(' ')):click?String(e.text||e.aria||'').toLowerCase().includes(click.toLowerCase()):false));
 return matches.length===1?matches[0]:null;
}

/** One safe step only: observe -> propose -> execute -> observe. Do not hallucinate completion.
 * Local DOM heuristics are intentionally narrow; websites may change their markup. */
export type LocalObservation={url:string;title?:string;text?:string;humanChallenge?:boolean;elements:Array<{id:string;text:string;aria?:string;tag?:string;type?:string;sensitive?:boolean;role?:string}>};
export type NextStep={kind:'human'|'click'|'review-fields'|'inspect'|'blocked';targetId?:string;label:string;reason:string};
export function nextBrowserStep(task:string,page:LocalObservation):NextStep{
 if(page.humanChallenge)return{kind:'human',label:'Verification required',reason:'The website presented CAPTCHA/human verification. Complete it manually in the in-app Chromium viewport; automatic challenge solving is not implemented. Inspect again after verification.'};
 if(!Array.isArray(page.elements))return{kind:'blocked',label:'Page unreadable',reason:'No observed controls; do not assume the task has completed.'};
 const protectedControls=page.elements.filter(e=>e.sensitive);
 const ordinaryInputs=page.elements.filter(e=>!e.sensitive&&e.id&&['input','textarea','select'].includes(e.tag||'')&&!['hidden','submit','button','checkbox','radio','file'].includes(e.type||''));
 const account=/(?:account|اکاؤنٹ|اکاونٹ|signup|sign up|register|رجسٹر)/i.test(task);
 const explicitClick=/(?:click|press|کلک|دبا|دباؤ)\s+(.+)/i.exec(task)?.[1]?.trim();
 const labels=account?/(?:sign.?up|create account|register|join now|continue with email|رجسٹر|اکاؤنٹ بنائیں)/i:explicitClick?null:null;
 const clickable=page.elements.filter(e=>!e.sensitive&&e.id&&['a','button'].includes(e.tag||'')&&(labels?labels.test([e.text,e.aria].join(' ')):explicitClick?([e.text,e.aria].join(' ').toLowerCase().includes(explicitClick.toLowerCase())):false));
 // A visible form is never submitted until the user enters/approves required data.
 if(account&&ordinaryInputs.length)return{kind:'review-fields',label:'Complete registration form',reason:`${ordinaryInputs.length} normal fields are visible; protected/password/OTP fields (${protectedControls.length}) must be entered in the in-app Chromium viewport. This is not yet a created account.`};
 if(clickable.length===1)return{kind:'click',targetId:clickable[0].id,label:(clickable[0].text||clickable[0].aria||'Matched control').slice(0,90),reason:'One matching observed control. Verify its destination and confirm before action; clicking is not task completion.'};
 if(clickable.length>1)return{kind:'inspect',label:'Multiple matching controls',reason:'Ambiguous controls. Inspect and choose the intended one; no guessing.'};
 if(account&&protectedControls.length)return{kind:'human',label:'Credentials or verification needed',reason:'Complete password/OTP/passkey or verification in the in-app Chromium viewport; never enter secrets in the assistant.'};
 return{kind:'inspect',label:'Observe next page',reason:'No uniquely matching action observed. The AI cannot infer that account creation or any other remote task succeeded.'};
}
