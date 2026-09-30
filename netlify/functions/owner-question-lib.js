const crypto=require('crypto');
const STORE='aethexflow-owner-inbox-v1';
let blobApiPromise=null;
async function blobApi(){if(!blobApiPromise)blobApiPromise=import('@netlify/blobs');return blobApiPromise}
async function store(){const {getStore,getDeployStore}=await blobApi();const prod=String(globalThis.Netlify?.context?.deploy?.context||globalThis.Netlify?.env?.get?.('CONTEXT')||process.env.CONTEXT||process.env.NETLIFY_CONTEXT||'').toLowerCase()==='production';return prod?getStore(STORE,{consistency:'strong'}):getDeployStore(STORE)}
const clean=(v,n=2000)=>String(v||'').replace(/\u0000/g,'').replace(/\s+/g,' ').trim().slice(0,n);
const fingerprint=s=>crypto.createHash('sha256').update(clean(s,1800).toLowerCase()).digest('hex').slice(0,28);
async function queueOwnerQuestion({prompt='',reason='low-confidence',answerExcerpt='',intent=[]}={}){
  const q=clean(prompt,1800); if(!q)return null;
  try{
    const s=await store(), fid=fingerprint(q), key=`question/${fid}.json`, now=new Date().toISOString();
    const existing=await s.get(key,{type:'json'});
    if(existing&&existing.status==='open'){
      existing.lastSeenAt=now; existing.repeatCount=(Number(existing.repeatCount)||1)+1;
      existing.reason=clean(reason,260)||existing.reason; if(answerExcerpt)existing.answerExcerpt=clean(answerExcerpt,1400);
      await s.setJSON(key,existing); return existing;
    }
    const item={id:fid,status:'open',question:q,reason:clean(reason,260)||'low-confidence',answerExcerpt:clean(answerExcerpt,1400),intent:Array.isArray(intent)?intent.map(x=>clean(x,60)).filter(Boolean).slice(0,8):[],createdAt:now,lastSeenAt:now,repeatCount:1,ownerAnswer:'',resolvedAt:null};
    await s.setJSON(key,item); return item;
  }catch(e){console.error('Owner question queue failed:',e?.message||e);return null}
}
async function listOwnerQuestions({status='open',limit=100}={}){
  const s=await store(), {blobs}=await s.list({prefix:'question/'}), out=[];
  for(const b of blobs.slice(0,Math.max(1,Math.min(250,limit)))){const x=await s.get(b.key,{type:'json'});if(x&&(status==='all'||x.status===status))out.push(x)}
  return out.sort((a,b)=>String(b.lastSeenAt||b.createdAt).localeCompare(String(a.lastSeenAt||a.createdAt)));
}
async function answerOwnerQuestion(id,answer,{dismiss=false}={}){
  const s=await store(), key=`question/${clean(id,80)}.json`, x=await s.get(key,{type:'json'}); if(!x)return null;
  x.status=dismiss?'dismissed':'resolved'; x.ownerAnswer=clean(answer,12000); x.resolvedAt=new Date().toISOString(); x.lastSeenAt=x.resolvedAt;
  await s.setJSON(key,x); return x;
}
function extractOwnerRequest(text=''){
  const raw=String(text||''); const m=raw.match(/\[\[ASK_OWNER(?:\s*:\s*([\s\S]{1,600}?))?\]\]/i);
  const cleaned=raw.replace(/\s*\[\[ASK_OWNER(?:\s*:\s*[\s\S]{1,600}?)?\]\]\s*/ig,' ').replace(/\s{3,}/g,'  ').trim();
  const uncertainty=/\b(i\s*(?:am|'m)\s+not\s+(?:sure|certain)|i\s+don'?t\s+know|cannot\s+(?:determine|confirm|tell)|can'?t\s+(?:determine|confirm|tell)|insufficient\s+(?:information|context|evidence)|not\s+enough\s+(?:information|context)|unclear\s+from\s+(?:the\s+)?(?:available|provided))\b|(?:مجھے\s+(?:یقین|معلوم)\s+نہیں|واضح\s+نہیں|پتا\s+نہیں|سمجھ\s+نہیں)/i.test(raw);
  const refusal=/\b(can'?t help with|cannot assist with|not able to assist with|safety policy|illegal|harmful request)\b/i.test(raw);
  return {requested:Boolean(m)||Boolean(uncertainty&&!refusal),question:clean(m?.[1]||'',600),cleaned};
}
module.exports={STORE,queueOwnerQuestion,listOwnerQuestions,answerOwnerQuestion,extractOwnerRequest};
