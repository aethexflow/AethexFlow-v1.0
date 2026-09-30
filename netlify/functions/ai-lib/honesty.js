"use strict";
// Runtime checks supplement prompts. They do not certify the truth of generated text.
const SECRET = /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|xox[baprs])-[-A-Za-z0-9_]{12,}\b|\bAIza[A-Za-z0-9_-]{25,}\b|\bBearer\s+[-A-Za-z0-9._~+/=]{10,}\b|\b(?:password|passwd|api[_ -]?key|secret|recovery[_ -]?code|otp)\s*[:=]\s*[^\s,;]{5,}/gi;
const PRIVATE_SEARCH = /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:\+?\d[\s().-]*){10,}\b|\b(?:cnic|شناختی\s*کارڈ|bank\s*account|credit\s*card|medical\s*record|my\s*private\s*file|میرا\s*پاسورڈ)\b/i;
const RESEARCH_MARKER = /\[\[NEEDS_RESEARCH:\s*([^\]\r\n]{3,200})\s*\]\]/i;
const FAKE_ACTION = /\bI\s+(?:have\s+)?(?:deployed|published|installed|uploaded|sent|emailed|paid|purchased|created\s+(?:the\s+)?(?:file|zip|apk|exe)|verified\s+(?:the\s+)?(?:site|account|deployment))\b|(?:میں نے|ہم نے)\s*[^\n.۔]{0,80}(?:ڈیپلائ|اپلوڈ|ای میل بھیج|انسٹال|بنا\s*دیا|ویریفائی\s*کر\s*لیا)/i;
function redactSecrets(value){return String(value??'').replace(SECRET,'[REDACTED_SECRET]');}
function secretPresent(value){SECRET.lastIndex=0;return SECRET.test(String(value??''));}
function publicSearchQuery(query){
 const raw=String(query??'').trim();
 if(raw.length<3)return {ok:false,reason:'Use a public search query of at least 3 characters.'};
 if(secretPresent(raw)||PRIVATE_SEARCH.test(raw))return {ok:false,reason:'Search query may contain personal information or credentials. Search manually with a public, redacted query.'};
 if(/\b(?:my|our)\s+(?:email|chat|inbox|password|document|account|private|client)\b|(?:میرا|میری|میرے)\s*(?:ای میل|چیٹ|اکاؤنٹ|دستاویز|پاسورڈ)/i.test(raw))return {ok:false,reason:'Remove private account details before public search.'};
 const text=raw.replace(/\s+/g,' ').slice(0,240).trim();
 return {ok:true,query:text};
}
function researchRequest(text){const match=String(text??'').match(RESEARCH_MARKER);return match?publicSearchQuery(match[1]):null;}
function evidenceState({web=null,searchAttempted=false,searchError='',searchBlocked=false,usedLocalBrowser=false}={}){
 const sources=Array.isArray(web?.results)?web.results.filter(r=>r?.url&&r?.title):[];
 return {searchAttempted:!!searchAttempted,searchCompleted:!!sources.length,sourceCount:sources.length,searchProvider:sources.length?String(web.provider||'unknown'):null,searchError:searchError?String(searchError).slice(0,160):null,searchBlocked:!!searchBlocked,localBrowserUsed:!!usedLocalBrowser,verifiedFacts:false};
}
function researchUnavailable(state){
 let why=state.searchBlocked?'Query contains private information. No query was sent to a search provider.':state.searchError?'Live search failed.':'Live search was not available or returned no usable sources.';
 return `I cannot verify this information right now. ${why} I will not invent search results, citations or a current answer. You can open the dedicated local browser and search a public, redacted query, then review the original sources before deciding.`;
}
function enforceOutput(text,{toolExecutionEvidence=false}={}){
 const original=String(text||'');const warnings=[];let safe=redactSecrets(original);
 if(safe!==original)warnings.push('secret-redacted');
 if(!toolExecutionEvidence&&FAKE_ACTION.test(safe)){
  warnings.push('unverified-execution-claim-blocked');
  safe='I cannot confirm that an external action, deployment, upload or file creation occurred. No matching tool execution receipt was supplied. I will not describe it as completed.';
 }
 return {text:safe,warnings};
}
module.exports={redactSecrets,secretPresent,publicSearchQuery,researchRequest,evidenceState,researchUnavailable,enforceOutput};
