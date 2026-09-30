/** Optional, explicitly requested Google PageSpeed Insights lab measurement.
 * Keep the static public HTML audit useful without a Google key, quota or consent.
 * This endpoint never returns the upstream body, API key or user-specific tokens.
 */
export function summarizePagespeed(data){
  const lr=data?.lighthouseResult;
  if(!lr?.categories||!lr?.audits)throw new Error('PageSpeed returned no Lighthouse measurement.');
  const scores={};
  for(const [key,label] of [['performance','performance'],['accessibility','accessibility'],['best-practices','bestPractices'],['seo','seo']]){
    const n=lr.categories[key]?.score;
    scores[label]=typeof n==='number'&&n>=0&&n<=1?Math.round(n*100):null;
  }
  const vitals={};
  for(const [id,label] of [['first-contentful-paint','fcp'],['largest-contentful-paint','lcp'],['speed-index','speedIndex'],['total-blocking-time','tbt'],['cumulative-layout-shift','cls']]){
    const a=lr.audits[id];vitals[label]=a&&typeof a.numericValue==='number'?{value:a.numericValue,unit:a.numericUnit||'',display:a.displayValue||''}:null;
  }
  const opportunities=Object.entries(lr.audits).filter(([,a])=>a?.details?.type==='opportunity'&&typeof a.numericValue==='number'&&a.numericValue>0&&a.score!==null&&a.score<.9).sort((a,b)=>(b[1].details?.overallSavingsMs||0)-(a[1].details?.overallSavingsMs||0)).slice(0,6).map(([id,a])=>({id,title:String(a.title||id).slice(0,150),displayValue:String(a.displayValue||'').slice(0,100)}));
  return {status:'measured',provider:'Google PageSpeed Insights / Lighthouse',strategy:'mobile',measuredAt:data.analysisUTCTimestamp||lr.fetchTime||null,finalUrl:lr.finalUrl||null,lighthouseVersion:lr.lighthouseVersion||null,scores,vitals,opportunities,fieldData:'not-included; consult CrUX API separately',method:'Controlled lab measurement; results vary across runs and are separate from AethexFlow static heuristics.'};
}
export async function runPagespeed(validatedUrl,{key=process.env.PAGESPEED_API_KEY,fetchImpl=fetch,timeoutMs=22000}={}){
  if(!key)return {status:'unavailable',reason:'PAGESPEED_API_KEY is not configured; static audit completed without Google transfer.'};
  const u=new URL('https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed');
  u.searchParams.set('url',validatedUrl);u.searchParams.set('strategy','mobile');
  for(const c of ['performance','accessibility','best-practices','seo'])u.searchParams.append('category',c);
  u.searchParams.set('key',key);
  try{
    const res=await fetchImpl(u.href,{method:'GET',signal:AbortSignal.timeout(timeoutMs),headers:{accept:'application/json'},redirect:'error'});
    if(!res.ok)return {status:'unavailable',reason:res.status===429?'Google PageSpeed quota/rate limit reached.':`PageSpeed measurement unavailable (HTTP ${res.status}).`};
    const d=await res.json();return summarizePagespeed(d);
  }catch(e){return {status:'unavailable',reason:e?.name==='TimeoutError'||e?.name==='AbortError'?'Google PageSpeed did not respond in time.':'PageSpeed could not return a complete measurement.'};}
}
