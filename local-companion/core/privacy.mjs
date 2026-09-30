/** Data-minimizing public browser queries. Local data is never automatically searched online. */
export function publicQuery(raw){
 const q=String(raw||'').trim();
 if(q.length<3||q.length>250)return {ok:false,reason:'Public query must be 3–250 characters.'};
 const sensitive=/(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:\d[ -]?){12,19}\b|(?:password|passwd|passphrase|otp|secret|api[_ -]?key|authorization|bearer|session token|private key|cookie|cnic|شناختی کارڈ|پاسورڈ)\s*[:=]\s*\S+|(?:my|mera|meri|mera|میرا|میری)\s+(?:email|password|cnic|private|bank|account|invoice|document|chat|پاسورڈ|شناختی)|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;
 if(sensitive.test(q))return{ok:false,reason:'This looks like private information. Remove it before searching a public website.'};
 return{ok:true,query:q};
}
