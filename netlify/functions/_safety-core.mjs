export const SAFETY_STATES=Object.freeze({NORMAL:'NORMAL',SAFE_MODE:'SAFE_MODE',FREEZE_LEARNING:'FREEZE_LEARNING',OFFLINE_SAFE:'OFFLINE_SAFE',SELF_QUARANTINE:'SELF_QUARANTINE',HARD_OFF:'HARD_OFF'});
const CAPS=Object.freeze({
  [SAFETY_STATES.NORMAL]:new Set(['ai','web','tools','connectors','automation','learning','public-tools']),
  [SAFETY_STATES.SAFE_MODE]:new Set(['ai']),
  [SAFETY_STATES.FREEZE_LEARNING]:new Set(['ai','web','tools','connectors','automation','public-tools']),
  [SAFETY_STATES.OFFLINE_SAFE]:new Set([]),
  [SAFETY_STATES.SELF_QUARANTINE]:new Set([]),
  [SAFETY_STATES.HARD_OFF]:new Set([]),
});
export function normalizeSafetyState(v){return Object.values(SAFETY_STATES).includes(String(v))?String(v):SAFETY_STATES.SAFE_MODE}
export function capabilityAllowed(state,capability){return Boolean(CAPS[normalizeSafetyState(state)]?.has(String(capability)))}
export function publicSafetyState(record){return {state:normalizeSafetyState(record?.state||SAFETY_STATES.NORMAL),generation:Number(record?.generation||1),updatedAt:record?.updatedAt||null,reason:String(record?.reason||'').slice(0,160)}}
