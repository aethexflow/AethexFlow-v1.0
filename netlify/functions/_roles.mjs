export const ROLES=Object.freeze({OWNER:'OWNER',SAFETY_CONTROLLER:'SAFETY_CONTROLLER',RECOVERY_SERVICE:'RECOVERY_SERVICE',AI_RUNTIME:'AI_RUNTIME',USER:'USER',READONLY_AUDITOR:'READONLY_AUDITOR'});
const CONTROL_ROLES=new Set([ROLES.OWNER,ROLES.SAFETY_CONTROLLER,ROLES.RECOVERY_SERVICE]);
export function canSetSafetyState(role){return CONTROL_ROLES.has(String(role||''))}
export function assertCanSetSafetyState(role){if(!canSetSafetyState(role))throw Object.assign(new Error('Actor role is not allowed to change the global safety state.'),{statusCode:403,code:'ROLE_FORBIDDEN'})}
export function runtimeRole(){return ROLES.AI_RUNTIME}
