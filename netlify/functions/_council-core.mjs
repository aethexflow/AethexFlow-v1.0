// AethexFlow public deployment: bridge metadata only. Private Aethex Council code and storage are separate.
import {env} from './_runtime-secrets.mjs';
export function councilMode(){return 'external'}
export function councilConfigured(){return Boolean(env('AETHEX_COUNCIL_API_URL')&&env('AETHEX_COUNCIL_BRIDGE_KEY'))}
export function safeEndpoint(value){try{const u=new URL(String(value||''));return u.protocol==='https:'?u.origin:''}catch{return ''}}
export function publicCouncilConfig(){return {mode:'external',configured:councilConfigured(),endpoint:safeEndpoint(env('AETHEX_COUNCIL_API_URL')),ownerOnly:true,teamAccessible:false,publicAccessible:false,privateProjectSeparate:true}}
export function sanitizeCouncil(value){
 const raw=JSON.stringify(value??{}).replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi,'$1…redacted').replace(/("?(?:key|token|secret|password)"?\s*:\s*")[^"]+"/gi,'$1…redacted"').replace(/\b(?:sk|AIza|ghp|github_pat|xox[baprs]|hf_)[-A-Za-z0-9_]{12,}\b/gi,'…redacted');return JSON.parse(raw);
}
