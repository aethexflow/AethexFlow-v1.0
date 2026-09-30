const crypto = require('crypto');
function env(name){ return String(globalThis.Netlify?.env?.get?.(name) || process.env[name] || ''); }
function derived(label){
  const root = env('AETHEX_MASTER_KEY');
  if(!root) return '';
  return crypto.createHmac('sha256', root).update(`aethexflow:v1:${label}`).digest('base64url');
}
function derivedHex(label){
  const root = env('AETHEX_MASTER_KEY');
  if(!root) return '';
  return crypto.createHmac('sha256', root).update(`aethexflow:v1:${label}`).digest('hex');
}
function secret(name,label){ return env(name) || derived(label || String(name || '').toLowerCase()); }
module.exports = { env, derived, derivedHex, secret };
