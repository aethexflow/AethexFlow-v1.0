// Structured public API adapter for external clients. UI performs its comparison locally.
// Models are compared for exact normalized equality, never fake performance rankings.
const norm=s=>String(s||'').toLowerCase().replace(/[®™]/g,'').replace(/\b(processor|graphics|graphics card|gpu|cpu)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
function check(input){
 const bad=s=>{throw Object.assign(new Error(s),{statusCode:422})};
 if(!input||!['minimum','recommended'].includes(input.target)||!String(input.game||'').trim()||String(input.game).length>120)bad('Enter a game and target (minimum/recommended).');
 const h=input.hardware,r=input.requirements;if(!h||!r)bad('Enter PC hardware and published game requirements.');
 const rows=[];
 for(const [component,a,ls] of [['CPU',h.cpu,r.cpuModels],['GPU',h.gpu,r.gpuModels]]){
   const names=Array.isArray(ls)?ls.filter(x=>typeof x==='string'&&x.trim()).slice(0,12):[];const exact=!!String(a||'').trim()&&names.some(n=>norm(n)===norm(a));
   rows.push({component,status:exact?'met':'unknown',observed:String(a||'').slice(0,120)||'Not entered',required:names.join(' / ')||'Not supplied',reason:exact?'Exact listed model matched; not a benchmark.':'Unknown relative performance; no vetted benchmark comparison.'});
 }
 for(const [component,a,b,max] of [['RAM',h.ramGB,r.ramGB,1024],['VRAM',h.vramGB,r.vramGB,128],['Free storage',h.freeStorageGB,r.storageGB,20000]]){
   if(b===undefined||b===null||b==='')continue;
   if(typeof b!=='number'||!Number.isFinite(b)||b<0||b>max)bad(`Invalid ${component} requirement.`);
   if(a!==undefined&&a!==null&&a!==''&&(typeof a!=='number'||!Number.isFinite(a)||a<0||a>max))bad(`Invalid ${component} hardware amount.`);
   rows.push({component,status:a===undefined||a===null||a===''?'unknown':a>=b?'met':'below',observed:a===undefined||a===null||a===''?'Not provided':`${a} GB`,required:`${b} GB`,reason:a===undefined||a===null||a===''?'No reported value.':a>=b?'Reported amount reaches the entered requirement.':'Reported amount is below requirement.'});
 }
 if(!rows.some(x=>x.component==='RAM'))bad('Enter published RAM requirement.');
 let source=null;if(input.sourceUrl){try{const u=new URL(input.sourceUrl);if(u.protocol!=='https:'||u.username||u.password||u.href.length>500)bad('Source must be a public HTTPS URL.');source=u.href;}catch(e){if(e.statusCode)throw e;bad('Invalid source URL.')}}
 const fail=rows.some(x=>x.status==='below'),unknown=rows.some(x=>x.status==='unknown');
 return {ok:true,toolId:'can-my-pc-run-it',game:String(input.game).trim(),target:input.target,verdict:fail?'Below one or more entered numeric requirements':unknown?'Partially assessed — CPU/GPU or other inputs unverified':'Matches the exact listed models and entered numeric requirements',confidence:fail?'known-numeric-gap':unknown?'incomplete':'exact-listed-models-only',findings:rows,source:{url:source,verification:'User-entered source; not authenticated against publisher.'},method:'Manual evidence-limited comparison. No FPS prediction, driver/OS/DirectX verification or compatibility guarantee.'};
}
module.exports={comparePcSpecs:check};
