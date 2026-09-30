const { json, methodGuard } = require('./ai-lib/http');
const { availableProviders, providerCandidates, DEFAULT_MODELS } = require('./ai-lib/providers');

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
  const firstProvider = candidates[0] || null;

  return json(candidates.length ? 200 : 503, {
    ok: candidates.length > 0,
    service: 'Aethex Flow AI Gateway',
    version: '2.0.0-phase2-ai-engine',
    time: new Date().toISOString(),
    providers,
    routeReady: candidates.length > 0,
    firstProvider,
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
