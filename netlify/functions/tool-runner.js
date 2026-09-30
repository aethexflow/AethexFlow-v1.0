const { safety } = require('./_safety-cjs');
const { json, methodGuard, parseBody } = require('./ai-lib/http');
const staticCatalog = require('../../site/data/ai-tools.json');
const { comparePcSpecs } = require('./_pc-check.cjs');

function normalizeId(v){return String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'')}
function publicToolById(id){return (staticCatalog.tools||[]).find(t=>normalizeId(t.id)===normalizeId(id)&&t.enabled!==false&&t.visibility!=='private')}
function requiredNumber(input,name,min,max){
  const raw=input[name];
  if(raw===undefined||raw===null||String(raw).trim()==='')throw Object.assign(new Error(`Enter ${name} to compare your PC with the game's published requirements.`),{statusCode:422});
  const n=Number(raw);
  if(!Number.isFinite(n)||n<min||n>max)throw Object.assign(new Error(`${name} must be between ${min} and ${max}.`),{statusCode:422});
  return n;
}
const V2_LOADERS={
  'youtube-audit':()=>import('./youtube-audit.mjs'),
  'website-health-check':()=>import('./website-health-check.mjs'),
};
async function invokeV2(moduleName, body) {
  const loader=V2_LOADERS[moduleName];
  if(!loader)throw Object.assign(new Error('Executable tool adapter not found.'),{statusCode:501});
  const mod = await loader();
  const response = await mod.default(new Request(`https://aethexflow.local/.netlify/functions/${moduleName}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  }));
  const payload = await response.json().catch(() => ({}));
  return { statusCode: response.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(payload) };
}
function pcCapability(input={}) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw Object.assign(new Error('PC and target requirements must be provided.'),{statusCode:422});
  const cpu=requiredNumber(input,'cpu',1,10),gpu=requiredNumber(input,'gpu',1,10),ram=requiredNumber(input,'ram',2,256),vram=requiredNumber(input,'vram',0,64);
  const targetCpu=requiredNumber(input,'targetCpu',1,10),targetGpu=requiredNumber(input,'targetGpu',1,10),targetRam=requiredNumber(input,'targetRam',2,128),targetVram=requiredNumber(input,'targetVram',0,32);
  const ratios={cpu:cpu/targetCpu,gpu:gpu/targetGpu,ram:ram/targetRam};
  if(targetVram>0)ratios.vram=vram/targetVram;
  const weights={cpu:.30,gpu:.50,ram:.15,vram:.05};
  const totalWeight=Object.keys(ratios).reduce((sum,key)=>sum+weights[key],0);
  const score=Math.min(160,Object.entries(ratios).reduce((sum,[key,value])=>sum+Math.min(value,1.6)*weights[key],0)/totalWeight*100);
  const bottleneck=Object.entries(ratios).sort((a,b)=>a[1]-b[1])[0];
  const allMeet=Object.values(ratios).every(value=>value>=1);
  const verdict=allMeet?(bottleneck[1]>=1.2?'Above entered target':'Meets entered target'):
    bottleneck[1]>=.75?'Below entered target':'Substantially below entered target';
  return {ok:true,toolId:'can-my-pc-run-it',score:Math.round(score),verdict,meetsTarget:allMeet,
    bottleneck:{component:bottleneck[0].toUpperCase(),percentOfTarget:Math.round(bottleneck[1]*100)},
    ratios:Object.fromEntries(Object.entries(ratios).map(([key,value])=>[key,Math.round(value*100)])),
    method:'Manual relative-tier comparison only. Enter your PC and the game’s published minimum or recommended requirements. CPU/GPU tiers (1–10) are subjective; the weighted score is NOT FPS or game compatibility. Driver, architecture, graphics settings and exact model support are unverified.'};
}

exports.handler = async (event) => {
  const safetyState=await safety('tools'); if(!safetyState.allowed) return json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Tool execution is disabled.`,safety:safetyState});

  const guard=methodGuard(event,['POST']);if(guard)return guard;
  let body;try{body=parseBody(event)}catch(error){return json(400,{ok:false,error:error.message})}
  const tool=publicToolById(body.toolId||body.id);if(!tool)return json(404,{ok:false,error:'Tool not found or not public.'});
  const input=body.input&&typeof body.input==='object'?body.input:{};
  try{
    if(tool.id==='youtube-channel-audit')return invokeV2('youtube-audit',{channel:String(input.channel||'').slice(0,300)});
    if(tool.id==='website-health-check')return invokeV2('website-health-check',{url:String(input.url||'').slice(0,500),includeLighthouse:input.includeLighthouse===true});
    // Retired PC tool is deliberately not executable even when an old client sends its ID.
    return json(501,{ok:false,error:'This public tool is registered but has no executable adapter.'});
  }catch(error){return json(error.statusCode||500,{ok:false,error:error.statusCode===422?error.message:'Tool execution failed. Please retry or check the tool configuration.'})}
};

exports.pcCapability=pcCapability;
exports.comparePcSpecs=comparePcSpecs;
