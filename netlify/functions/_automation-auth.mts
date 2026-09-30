import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
const require = createRequire(import.meta.url);
const { verifyEntitlement } = require('./ai-lib/entitlement.js');

function env(name) { return globalThis.Netlify?.env?.get?.(name) || process.env[name] || ''; }
function derived(label) { const root=String(env('AETHEX_MASTER_KEY')||''); return root ? createHmac('sha256',root).update(`aethexflow:v1:${label}`).digest('base64url') : ''; }
function safeEqual(a, b) {
  const aa = Buffer.from(String(a || '')); const bb = Buffer.from(String(b || ''));
  return aa.length > 0 && aa.length === bb.length && timingSafeEqual(aa, bb);
}
function cookie(req, name) {
  const raw = req.headers.get('cookie') || '';
  const match = raw.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return ''; }
}
export function authenticate(req) {
  if (ownerAuthorized(req)) return { ok: true, mode: 'owner-session', ownerKey: createHash('sha256').update('owner-session').digest('hex').slice(0, 32), accessExpiresAt: null };
  const ownerSecret = env('AETHEX_MASTER_KEY') || env('OWNER_MASTER_KEY') || env('AETHEX_AUDIT_TOOL_KEY');
  const supplied = req.headers.get('x-aethex-master-key') || '';
  if (ownerSecret && safeEqual(supplied, ownerSecret)) return { ok: true, mode: 'owner', ownerKey: createHash('sha256').update('owner').digest('hex').slice(0, 32), accessExpiresAt: null };
  const bearer = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i)?.[1] || '';
  const token = bearer || req.headers.get('x-aethex-entitlement') || cookie(req, 'aethex_entitlement');
  const entitlement = verifyEntitlement(token);
  const product = String(entitlement.payload?.product || '');
  if (entitlement.ok && ['ai', 'pro', 'tools_creator', 'single_tool'].includes(product)) {
    const subject = String(entitlement.payload?.sub || entitlement.payload?.productId || 'licensed');
    return { ok: true, mode: 'licensed', ownerKey: createHash('sha256').update(`${product}:${subject}`).digest('hex').slice(0, 32), accessExpiresAt: entitlement.payload?.exp ? new Date(Number(entitlement.payload.exp) * 1000).toISOString() : null };
  }
  return { ok: false, status: 401, error: 'A valid AethexFlow license or owner access is required for durable automations.' };
}

export function internalAuthorized(req) {
  const expected = env('AUTOMATION_INTERNAL_SECRET') || derived('automation-internal');
  return Boolean(expected && safeEqual(req.headers.get('x-aethex-automation-secret'), expected));
}

export function automationSecret() { return env('AUTOMATION_INTERNAL_SECRET') || derived('automation-internal'); }
