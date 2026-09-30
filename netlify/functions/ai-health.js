const { json, methodGuard } = require('./ai-lib/http');
const { availableProviders, providerCandidates, DEFAULT_MODELS } = require('./ai-lib/providers');

function ownerRequestFromEvent(event) {
  const source = event?.headers || {};
  return { headers: { get(name) {
    if (source && typeof source.get === 'function') return source.get(name) || '';
    const lower = String(name || '').toLowerCase();
    const upper = String(name || '').toUpperCase();
    return source[name] || source[lower] || source[upper] || event?.multiValueHeaders?.[lower]?.join('; ') || '';
  } } };
}
function safeOwnerAuthorized(ownerAuthorized, event) {
  try { return Boolean(ownerAuthorized(ownerRequestFromEvent(event))); } catch { return false; }
}
exports.handler = async (event) => {
  const guard = methodGuard(event, ['GET']); if (guard) return guard;

  let ownerConfig = null;
  try { ownerConfig = await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig(); } catch {}

  let runtimeSecrets = {};
  try { runtimeSecrets = await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets(); } catch {}

  const runtimeAI = ownerConfig?.ai || {};
  const runtimeProvider = {
    runtimeSecrets,
    modelOverrides: runtimeAI.models || {},
    customBaseUrl: runtimeAI.customBaseUrl || '',
  };

  const providers = availableProviders(runtimeSecrets, runtimeProvider);
  const disabled = new Set(Array.isArray(runtimeAI.disabledProviders) ? runtimeAI.disabledProviders : []);
  const candidates = providerCandidates('aethex-auto', runtimeSecrets, runtimeProvider).filter(p => !disabled.has(p));
  const routeReady = candidates.length > 0;

  const publicBody = {
    ok: routeReady,
    service: 'AethexFlow AI',
    identity: 'AethexFlow AI',
    version: '2.0.0-phase2-ai-engine',
    time: new Date().toISOString(),
    routeReady,
    providerSelection: 'managed',
    modelVisibility: 'hidden',
  };

  let ownerView = false;
  try { ownerView = safeOwnerAuthorized((await import('./_owner-auth-esm.mjs')).ownerAuthorized, event); } catch {}

  if (!ownerView) return json(routeReady ? 200 : 503, publicBody);

  return json(routeReady ? 200 : 503, {
    ...publicBody,
    ownerView: true,
    providers,
    firstProvider: candidates[0] || null,
    providerOrder: candidates,
    models: {
      openai: runtimeAI.models?.openai || process.env.OPENAI_MODEL || DEFAULT_MODELS.openai,
      gemini: runtimeAI.models?.gemini || process.env.GEMINI_MODEL || DEFAULT_MODELS.gemini,
      anthropic: runtimeAI.models?.anthropic || process.env.ANTHROPIC_MODEL || DEFAULT_MODELS.anthropic,
      openrouter: runtimeAI.models?.openrouter || process.env.OPENROUTER_MODEL || DEFAULT_MODELS.openrouter,
      huggingface: runtimeAI.models?.huggingface || process.env.HUGGINGFACE_MODEL || DEFAULT_MODELS.huggingface,
      custom: runtimeAI.models?.custom || process.env.CUSTOM_AI_MODEL || null,
    },
    disabledProviders: [...disabled],
  });
};
