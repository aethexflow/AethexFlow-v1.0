import { SAFETY_STATES, normalizeSafetyState, capabilityAllowed, publicSafetyState } from './_safety-core.mjs';
import { assertCanSetSafetyState } from './_roles.mjs';
const NAME='aethex-global-control-v1',KEY='global/state.json';
const env=n=>String(globalThis.Netlify?.env?.get?.(n)||process.env[n]||'');
const qaMemory=globalThis.__AETHEX_SAFETY_QA_STORE||(globalThis.__AETHEX_SAFETY_QA_STORE=new Map());
async function store(){const {getStore}=await import('@netlify/blobs');return getStore({name:NAME,consistency:'strong'})}
function qaMemoryMode(){return env('QA_SAFETY_STORE')==='memory'}
export async function getSafetyState(){
  const qa=env('QA_SAFETY_STATE')||env('AETHEX_QA_SAFETY_STATE');if(qa)return {state:normalizeSafetyState(qa),generation:999,updatedAt:null,reason:'qa-override'};
  if(qaMemoryMode()){const r=qaMemory.get(KEY);return r?structuredClone(r):{state:SAFETY_STATES.NORMAL,generation:1,updatedAt:null,reason:'qa-initial-default'}}
  try{const s=await store(),r=await s.get(KEY,{type:'json',consistency:'strong'});return r?{...r,state:normalizeSafetyState(r.state)}:{state:SAFETY_STATES.NORMAL,generation:1,updatedAt:null,reason:'initial-default'};}
  catch(e){console.error('Safety state read failed:',e?.message||e);return {state:SAFETY_STATES.SAFE_MODE,generation:0,updatedAt:null,reason:'control-store-unavailable',degraded:true};}
}
export async function setSafetyState(nextState,{actor='owner',actorRole='',reason=''}={}){
  assertCanSetSafetyState(actorRole);
  const state=normalizeSafetyState(nextState);if(state!==String(nextState))throw Object.assign(new Error('Invalid safety state.'),{statusCode:400});
  if(env('QA_SAFETY_STATE')||env('AETHEX_QA_SAFETY_STATE'))throw Object.assign(new Error('Safety writes are disabled under QA override.'),{statusCode:403});
  const prev=await getSafetyState();const record={state,generation:Math.max(1,Number(prev.generation||0)+1),updatedAt:new Date().toISOString(),actor:String(actor).slice(0,120),actorRole:String(actorRole).slice(0,80),reason:String(reason||'').slice(0,160)};
  if(qaMemoryMode()){qaMemory.set(KEY,structuredClone(record));qaMemory.set(`audit/${String(record.generation).padStart(12,'0')}.json`,{...structuredClone(record),previousState:prev.state});return record}
  const s=await store();await s.setJSON(KEY,record);await s.setJSON(`audit/${String(record.generation).padStart(12,'0')}.json`,{...record,previousState:prev.state});return record;
}
export async function enforceCapability(capability){const record=await getSafetyState();return {allowed:capabilityAllowed(record.state,capability),...publicSafetyState(record)}}
export function __clearQaSafetyStore(){if(qaMemoryMode())qaMemory.clear()}
export {SAFETY_STATES,publicSafetyState};
