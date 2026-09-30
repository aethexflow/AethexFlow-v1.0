import crypto from 'node:crypto';

function env(name){ return process.env[name] || globalThis.Netlify?.env?.get?.(name) || ''; }

function keyMaterial(){
  const direct = env('AETHEX_TOKEN_ENCRYPTION_KEY');
  if(direct){
    const raw = Buffer.from(direct, direct.includes('=') ? 'base64' : 'utf8');
    return raw.length === 32 ? raw : crypto.createHash('sha256').update(raw).digest();
  }
  const master = env('AETHEX_MASTER_KEY');
  if(!master) throw new Error('Token encryption key is not configured.');
  return crypto.createHmac('sha256', master).update('aethexflow:oauth-token-vault:v1').digest();
}

export function encryptToken(plainText, aad = 'google-oauth-token'){
  if(!plainText) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyMaterial(), iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: 'AES-256-GCM',
    aad,
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
  };
}

export function decryptToken(payload){
  if(!payload) return '';
  const iv = Buffer.from(payload.iv, 'base64url');
  const tag = Buffer.from(payload.tag, 'base64url');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyMaterial(), iv);
  decipher.setAAD(Buffer.from(payload.aad || 'google-oauth-token'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
