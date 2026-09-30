// Two durable registries. Runtime eligibility is a computed view, never a third authority.
const {createHash}=require('node:crypto');
const CAPABILITIES=Object.freeze(['image.generate','image.edit','image.upscale','video.edit','video.generate','audio.tts','app.apk']);
const ADAPTERS=Object.freeze({
 'image:aethex':{label:'Aethex image engine',capabilities:['image.generate','image.edit'],requires:['AETHEX_IMAGE_BASE_URL']},
 'image:custom':{label:'Connected image engine',capabilities:['image.generate','image.edit'],requires:['CUSTOM_IMAGE_BASE_URL']},
 'image:openai':{label:'OpenAI images',capabilities:['image.generate','image.edit'],requires:['OPENAI_API_KEY'],external:true},
 'image:local':{label:'Resize + sharpen (not AI super-resolution)',capabilities:['image.upscale'],requires:[]},
 'video:aethex':{label:'Aethex video editor',capabilities:['video.edit'],requires:['AETHEX_VIDEO_BASE_URL']},
 'video:custom':{label:'Connected video editor',capabilities:['video.edit'],requires:['CUSTOM_VIDEO_BASE_URL']},
 'speech:openai':{label:'OpenAI speech',capabilities:['audio.tts'],requires:['OPENAI_API_KEY'],external:true}
});
const env=n=>String(globalThis.Netlify?.env?.get?.(n)||process.env[n]||'');
const enabled=()=>env('AETHEX_CAPABILITY_REGISTRY')!=='off';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
function checkCapability(c){if(!CAPABILITIES.includes(c))throw fail('Unknown capability.');return c;}
function checkId(id){if(typeof id!=='string'||! /^[a-z][a-z0-9:-]{1,79}$/.test(id))throw fail('Invalid provider id.');return id;}
function configured(id,runtimeSecrets={}){return Boolean(ADAPTERS[id]&&ADAPTERS[id].requires.every(n=>String(runtimeSecrets?.[n]||env(n)||'')));}
async function stores(){const {getStore}=await import('@netlify/blobs');const context=env('CONTEXT')==='production'?'production':env('CONTEXT')||'local';const suffix=context.replace(/[^a-z0-9-]/gi,'-').slice(0,30);return {primary:getStore({name:`aethex-primary-${suffix}`,consistency:'strong'}),secondary:getStore({name:`aethex-secondary-${suffix}`,consistency:'strong'})};}
function makeRegistry(storage=stores,clock=()=>Date.now(),search=async q=>require('./search').searchWeb(q)){
 async function read(store,key){const r=await store.getWithMetadata(key,{type:'json'});return r?{value:r.data,etag:r.etag}:{value:null,etag:null};}
 async function policy(){const s=await storage();return read(s.primary,'policy');}
 async function savePolicy(value,etag){
  if(!value||!Array.isArray(value.providers)||value.providers.length>30)throw fail('Invalid provider policy.');
  const seen=new Set();const providers=value.providers.map(p=>{checkId(p.id);if(!ADAPTERS[p.id]||seen.has(p.id))throw fail('Unknown or duplicate adapter.');seen.add(p.id);if(typeof p.enabled!=='boolean'||!Array.isArray(p.capabilities)||!p.capabilities.length||p.capabilities.some(c=>!ADAPTERS[p.id].capabilities.includes(c)))throw fail('Invalid adapter capabilities.');return {id:p.id,enabled:p.enabled,capabilities:[...new Set(p.capabilities)],priority:Math.max(0,Math.min(100,Number(p.priority)||0))};});
  const s=await storage();const result=await s.primary.setJSON('policy',{providers,updatedAt:new Date(clock()).toISOString()},etag?{onlyIfMatch:etag}:{onlyIfNew:true});
  if(!result.modified)throw fail('Registry changed. Reload before saving.',409);
  return {etag:result.etag};
 }
 // Called only by server execution adapters after validated results. Never accepts prompts, files, credentials or model-authored success claims.
 async function observe(id,capability,{ok,latencyMs}){
  checkId(id);checkCapability(capability);if(!ADAPTERS[id]?.capabilities.includes(capability)||typeof ok!=='boolean')throw fail('Unsupported observation.');
  const s=await storage();await s.secondary.setJSON(`observed/${id}/${capability}`,{id,capability,status:ok?'observed-success':'observed-failure',ok,latencyMs:Math.max(0,Math.min(300000,Number(latencyMs)||0)),observedAt:new Date(clock()).toISOString()});
 }
 async function discover(raw){
  checkId(raw.id);checkCapability(raw.capability);
  const u=new URL(String(raw.docsUrl||''));if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!u.hostname.includes('.')||/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(u.hostname))throw fail('Use a public HTTPS documentation URL without credentials or query.');
  const s=await storage();const key=`candidate/${raw.id}/${raw.capability}`;
  // Discovery is metadata only: no fetch, credential attachment, installation, or executable URL.
  await s.secondary.setJSON(key,{id:raw.id,capability:raw.capability,docsUrl:u.href,status:'unverified',discoveredAt:new Date(clock()).toISOString()},{onlyIfNew:true});
 }
 async function missing(capability){
  checkCapability(capability);const s=await storage();
  await s.secondary.setJSON(`needs/${capability}`,{capability,status:'adapter-or-connection-required',requestedAt:new Date(clock()).toISOString()});
  if(env('AETHEX_PROVIDER_DISCOVERY_SEARCH')!=='on')return;
  // Operator opt-in; one search per capability per day. Never search private task text.
  const claim=await s.secondary.setJSON(`discovery/${capability}/${new Date(clock()).toISOString().slice(0,10)}`,{capability,status:'search-requested'},{onlyIfNew:true});
  if(!claim.modified)return;
  try{const result=await search(`${capability.replaceAll('.',' ')} provider official API documentation`);
   for(const item of (result?.results||[]).slice(0,6))try{
    const url=new URL(item.url);url.search='';url.hash='';
    const id='discovered-'+createHash('sha256').update(url.hostname).digest('hex').slice(0,16);
    await discover({id,capability,docsUrl:url.href});
   }catch{/* Invalid discovered URLs are not retained. */}
  }catch{console.warn('Provider discovery unavailable; candidates remain unverified.');}
 }
 async function snapshot(){const s=await storage();const primary=await read(s.primary,'policy');const {blobs}=await s.secondary.list();const records=await Promise.all(blobs.slice(0,200).map(b=>s.secondary.get(b.key,{type:'json'})));return {primary,secondary:records.filter(Boolean),adapters:Object.entries(ADAPTERS).map(([id,a])=>({id,label:a.label,capabilities:a.capabilities,configured:configured(id)})),capabilities:CAPABILITIES};}
 async function route(capability,candidates,runtimeSecrets={}){
  checkCapability(capability);const s=await storage(),p=await read(s.primary,'policy');
  // Initial source policy inherits only adapters already configured by the operator. A saved policy is authoritative, including an empty deny-all policy.
  const allowed=candidates.filter(id=>ADAPTERS[id]?.capabilities.includes(capability)&&configured(id,runtimeSecrets));
  const rows=allowed.map(id=>({id,rule:p.value?.providers.find(x=>x.id===id)})).filter(x=>!p.value||(x.rule?.enabled&&x.rule.capabilities.includes(capability)));
  const scored=await Promise.all(rows.map(async x=>{const observation=await s.secondary.get(`observed/${x.id}/${capability}`,{type:'json'});const age=clock()-Date.parse(observation?.observedAt||'');const cooldown=observation?.ok===false&&age>=0&&age<60000;return {...x,cooldown};}));
  const ids=scored.filter(x=>!x.cooldown).sort((a,b)=>(b.rule?.priority||0)-(a.rule?.priority||0)).map(x=>x.id);
  if(!ids.length&&!p.value)await missing(capability);
  return ids;
 }
 return {policy,savePolicy,observe,discover,missing,snapshot,route};
}
const registry=makeRegistry();
async function initialize(event){if(enabled()&&event?.blobs){const {connectLambda}=await import('@netlify/blobs');connectLambda(event);}}
async function route(capability,ids,runtimeSecrets={}){return enabled()?registry.route(capability,ids,runtimeSecrets):ids;}
async function observe(id,capability,result){if(!enabled())return;try{await registry.observe(id,capability,result);}catch{console.warn('Capability observation could not be persisted.');}}
module.exports={CAPABILITIES,ADAPTERS,makeRegistry,registry,route,observe,enabled,configured,initialize};
