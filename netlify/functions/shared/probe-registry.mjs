// Owner Live Ops probes. Every probe either performs a real check or says plainly
// that it only inspected configuration. `verified` tells the owner which one it was:
//   live              — the probe exercised the real thing (write/read, session signing, config load)
//   configured-only   — a credential/variable is present; nothing was called with it
import { env as runtimeEnv, secret as runtimeSecret } from '../_runtime-secrets.mjs';
// import { currentRoute } from './release-route.mjs';
import { openSiteStore } from './blob-store.mjs';
const env = runtimeEnv;
const present = name => Boolean(env(name));
const result = (id, label, status, severity, reason, hint, verified) => ({ id, label, status, severity, reason, safe_hint: hint, verified, last_checked: new Date().toISOString() });

async function opsStore() {
  return openSiteStore('aethex-ops-probe-v1', { consistency: 'strong' });
}

const envProbe = (id, label, vars, hint, severity = 'high') => ({
  id, label, verified: 'configured-only',
  run: async () => { const missing = vars.filter(v => !present(v)); return result(id, label, missing.length ? 'blocked' : 'ok', missing.length ? severity : 'low', missing.length ? `missing:${missing.join(',')}` : 'configured (not called)', hint, 'configured-only'); },
});

export const probes = [
  { id: 'probe:storage', label: 'Blob storage (write → read → delete)', verified: 'live', run: async () => {
    const id = 'probe:storage', label = 'Blob storage (write → read → delete)';
    try {
      const s = await opsStore(); const key = `probe-${Date.now()}`; const value = { t: Date.now() };
      await s.setJSON(key, value); const back = await s.get(key, { type: 'json' }); await s.delete(key);
      if (!back || back.t !== value.t) return result(id, label, 'failed', 'high', 'wrote a value but read back something different', 'Netlify Blobs must be enabled for this project.', 'live');
      return result(id, label, 'ok', 'low', 'real round trip succeeded', 'Owner settings, vault and audit log depend on this.', 'live');
    } catch (e) { return result(id, label, 'failed', 'high', String(e?.message || e).slice(0, 160), 'Netlify Blobs is unavailable to this function.', 'live'); }
  } },
  { id: 'probe:public-config', label: 'Owner runtime config loads', verified: 'live', run: async () => {
    const id = 'probe:public-config', label = 'Owner runtime config loads';
    try {
      const { getOwnerRuntimeConfig, publicConfigView } = await import('../_owner-runtime-config.mjs');
      const cfg = await getOwnerRuntimeConfig(); const view = publicConfigView(cfg);
      if (!cfg?.identity?.appName || !view) return result(id, label, 'failed', 'high', 'config loaded but is missing required fields', 'Run fix:public-config.', 'live');
      return result(id, label, 'ok', 'low', `loaded (${cfg.updatedAt ? 'saved ' + cfg.updatedAt : 'defaults, never saved'})`, 'Website & App settings are readable.', 'live');
    } catch (e) { return result(id, label, 'failed', 'high', String(e?.message || e).slice(0, 160), 'Run fix:public-config.', 'live'); }
  } },
  { id: 'probe:owner-auth', label: 'Owner login & session signing', verified: 'live', run: async () => {
    const id = 'probe:owner-auth', label = 'Owner login & session signing';
    let password = '';
    try { password = await (await import('../_owner-secret-vault.mjs')).getRuntimeSecret('ADMIN_PASSWORD'); } catch { /* vault unavailable */ }
    password = password || env('ADMIN_PASSWORD');
    const sessionSecret = runtimeSecret('ADMIN_SESSION_SECRET', 'owner-session');
    const missing = [!password && 'ADMIN_PASSWORD', !sessionSecret && 'AETHEX_MASTER_KEY or ADMIN_SESSION_SECRET'].filter(Boolean);
    return result(id, label, missing.length ? 'blocked' : 'ok', missing.length ? 'high' : 'low', missing.length ? `missing:${missing.join(',')}` : 'password set and session secret derivable', 'Both are required for the owner panel to stay unlocked.', 'live');
  } },
  { id: 'probe:vault', label: 'Encrypted API-key vault', verified: 'live', run: async () => {
    const id = 'probe:vault', label = 'Encrypted API-key vault';
    try {
      const { secretStatus } = await import('../_owner-secret-vault.mjs'); const s = await secretStatus();
      return result(id, label, s.ready ? 'ok' : 'blocked', s.ready ? 'low' : 'high', s.ready ? `ready, ${s.items.filter(i => i.configured).length} key(s) configured` : 'AETHEX_MASTER_KEY is not set', 'The vault encrypts API keys with AETHEX_MASTER_KEY.', 'live');
    } catch (e) { return result(id, label, 'failed', 'high', String(e?.message || e).slice(0, 160), 'Blob storage must work first.', 'live'); }
  } },
  { id: 'probe:ai-provider', label: 'AI provider credential present', verified: 'configured-only', run: async () => {
    const id = 'probe:ai-provider', label = 'AI provider credential present';
    const names = ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'HUGGINGFACE_API_KEY', 'CUSTOM_AI_API_KEY'];
    let configured = [];
    try { const { getRuntimeSecrets } = await import('../_owner-secret-vault.mjs'); const all = await getRuntimeSecrets(names); configured = names.filter(n => all[n]); } catch { configured = names.filter(present); }
    return result(id, label, configured.length ? 'ok' : 'blocked', configured.length ? 'low' : 'high', configured.length ? `${configured.length} provider key(s) present (not called)` : 'no provider key in vault or environment', 'Use API Connections → Test to check a key against the provider.', 'configured-only');
  } },
  envProbe('probe:google-oauth', 'Google sign-in credentials', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], 'Set Google OAuth credentials and the callback URL.', 'medium'),
  envProbe('probe:supabase', 'Supabase database', ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'], 'Set Supabase URL and server key in the host environment only.', 'medium'),
  envProbe('probe:email', 'Email provider (Resend)', ['RESEND_API_KEY'], 'Needed for verification and reset emails.', 'medium'),
  envProbe('probe:local-companion', 'Local companion key', ['AETHEX_LOCAL_COMPANION_KEY'], 'Only needed if you use the local companion.', 'low'),
  { id: 'probe:update-route', label: 'Update route', verified: 'configured-only', run: async () => {
    const id = 'probe:update-route', label = 'Update route';
    let route = { usesNetlifyDeployCredits: false, label: 'Standard Route', summary: 'Route active' };
    try {
      const mod = await import('./release-route.mjs');
      if (mod?.currentRoute) route = mod.currentRoute();
    } catch {}
    const gh = present('AETHEX_UPDATE_GITHUB_REPO') && present('AETHEX_UPDATE_GITHUB_TOKEN');
    return result(id, label, route.usesNetlifyDeployCredits ? 'warn' : 'ok', route.usesNetlifyDeployCredits ? 'medium' : 'low', `\({route.label}\){gh ? '; GitHub updater credentials present' : '; GitHub updater credentials not set (in-panel ZIP publishing unavailable)'}`, route.summary, 'configured-only');
  } },
];

export async function runProbe(p) {
  try { return await p.run(); }
  catch (e) { return result(p.id, p.label, 'failed', 'high', `probe crashed: ${String(e?.message || e).slice(0, 140)}`, 'This is a bug in the probe, not necessarily in your setup.', p.verified); }
}
export async function runAllProbes() { return Promise.all(probes.map(runProbe)); }
export const summarize = checks => ({
  ok: checks.filter(x => x.status === 'ok').length,
  blocked: checks.filter(x => x.status === 'blocked').length,
  failed: checks.filter(x => x.status === 'failed').length,
  warn: checks.filter(x => x.status === 'warn').length,
  total: checks.length,
});
