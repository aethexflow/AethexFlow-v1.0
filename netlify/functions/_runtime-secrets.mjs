import crypto from 'node:crypto';

function qaEnvIsolation(){
  return process.env.QA_ACCOUNT_STORE==='memory'||process.env.NODE_ENV==='test'||process.env.AETHEX_TEST_ENV==='true';
}

export function env(name){
  // Netlify exposes production env through globalThis.Netlify.env during builds.
  // Unit/QA tests intentionally mutate process.env; in QA mode those values must
  // be authoritative so tests cannot consume live production secrets/config.
  if(qaEnvIsolation())return String(process.env[name]||'');
  return String(globalThis.Netlify?.env?.get?.(name)||process.env[name]||'');
}
export function derived(label){const root=env('AETHEX_MASTER_KEY');if(!root)return'';return crypto.createHmac('sha256',root).update(`aethexflow:v1:${label}`).digest('base64url')}
export function derivedHex(label){const root=env('AETHEX_MASTER_KEY');if(!root)return'';return crypto.createHmac('sha256',root).update(`aethexflow:v1:${label}`).digest('hex')}
export function secret(name,label){return env(name)||derived(label||String(name||'').toLowerCase())}
