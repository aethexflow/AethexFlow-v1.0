/** Pure, fixed-destination metadata probes for authorized owner use. */
export const PROBES=Object.freeze({
  openai:{secret:'OPENAI_API_KEY',url:'https://api.openai.com/v1/models',headers:key=>({authorization:`Bearer ${key}`})},
  gemini:{secret:'GEMINI_API_KEY',url:'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',headers:key=>({'x-goog-api-key':key})},
  anthropic:{secret:'ANTHROPIC_API_KEY',url:'https://api.anthropic.com/v1/models?limit=1',headers:key=>({'x-api-key':key,'anthropic-version':'2023-06-01'})},
  brave:{secret:'BRAVE_SEARCH_API_KEY',url:'https://api.search.brave.com/res/v1/web/search?q=aethexflow&count=1',headers:key=>({'x-subscription-token':key,accept:'application/json'})}
});
export async function probeOwnerProvider(provider,{readKey,fetcher=fetch}={}){
  if(!Object.hasOwn(PROBES,provider))throw Object.assign(new Error('Unsupported read-only credential probe.'),{statusCode:400});
  const probe=PROBES[provider];
  const key=await readKey(probe.secret);
  const checkedAt=new Date().toISOString();
  if(!key)return {ok:true,provider,credential:'not-configured',probe:{outcome:'not-configured',checkedAt,inferenceAndQuotaVerified:false}};
  try{
    const res=await fetcher(probe.url,{method:'GET',headers:probe.headers(key),redirect:'error',signal:AbortSignal.timeout(7000)});
    const status=res.status;
    const outcome=res.ok?'metadata-reachable':status===401?'authentication-rejected':status===403?'access-denied':status===429?'rate-or-quota-limited':'upstream-error';
    return {ok:true,provider,credential:'configured',probe:{outcome,upstreamStatus:status,checkedAt,inferenceAndQuotaVerified:false}};
  }catch{
    return {ok:true,provider,credential:'configured',probe:{outcome:'unreachable',checkedAt,inferenceAndQuotaVerified:false}};
  }
}
