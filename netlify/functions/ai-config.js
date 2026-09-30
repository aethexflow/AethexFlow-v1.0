const { json, methodGuard, isPublicMode } = require('./ai-lib/http');
const { availableProviders, DEFAULT_MODELS, publicProviderCandidates } = require('./ai-lib/providers');
const { searchConfigured } = require('./ai-lib/search');
const { verifyEntitlement, tokenFromEvent } = require('./ai-lib/entitlement');
const Connector = require('./connector-lib');
const { PHASE2_VERSION } = require('./ai-lib/orchestrator');
const { ownerAuthorized } = require('./_owner-auth-esm.mjs');
const {secret:runtimeSecret}=require('./shared/runtime-secrets.cjs');

function ownerRequestFromEvent(event) {
  const source = event?.headers || {};
  return { headers: { get(name) {
    if (source && typeof source.get === 'function') return source.get(name) || '';
    const lower = String(name || '').toLowerCase();
    const upper = String(name || '').toUpperCase();
    return source[name] || source[lower] || source[upper] || event?.multiValueHeaders?.[lower]?.join('; ') || '';
  } } };
}
function safeOwnerAuthorized(event) {
  try { return Boolean(ownerAuthorized(ownerRequestFromEvent(event))); } catch { return false; }
}
function imageConfig(secrets={},media={},hasSavedOwnerConfig=false){
  const valid=p=>['aethex','custom','openai'].includes(String(p||'').trim().toLowerCase())?String(p).trim().toLowerCase():null;
  const providers={
    aethex:Boolean(media.aethexImageBaseUrl||process.env.AETHEX_IMAGE_BASE_URL),
    custom:Boolean(media.customImageBaseUrl||process.env.CUSTOM_IMAGE_BASE_URL),
    openai:Boolean(secrets.OPENAI_API_KEY||process.env.OPENAI_API_KEY),
  };
  const ownerPreferred=valid(media.preferredImageProvider),envPreferred=valid(process.env.AETHEX_IMAGE_PROVIDER);
  const explicitFallbacks=String(process.env.AETHEX_IMAGE_FALLBACKS||'').split(',').map(valid).filter(Boolean);
  const openaiAllowed=(hasSavedOwnerConfig&&ownerPreferred==='openai'&&media.openaiExplicitOptIn===true)||envPreferred==='openai'||explicitFallbacks.includes('openai');
  const requested=[...(hasSavedOwnerConfig?[ownerPreferred,envPreferred]:[envPreferred,ownerPreferred]),...explicitFallbacks].filter(p=>p&&(p!=='openai'||openaiAllowed));
  const auto=Object.entries(providers).filter(([p,ok])=>ok&&(p!=='openai'||openaiAllowed)).map(([p])=>p);
  const order=[...new Set([...requested,...auto,'aethex'])],primary=order.find(p=>providers[p])||order[0]||'aethex';
  return {engine:'Aethex Image Engine',enabled:media.imageGeneration!==false,primary,order,configured:media.imageGeneration!==false&&order.some(p=>providers[p]),providers,selfHostedConfigured:providers.aethex,generateModel:primary==='openai'?(process.env.OPENAI_IMAGE_MODEL||'gpt-image-2'):(process.env.AETHEX_IMAGE_MODEL||'black-forest-labs/FLUX.1-schnell'),editModel:primary==='openai'?(process.env.OPENAI_IMAGE_EDIT_MODEL||'gpt-image-2'):(process.env.AETHEX_IMAGE_EDIT_MODEL||'Qwen/Qwen-Image-Edit-2511'),openaiFallbackConfigured:order.includes('openai')&&providers.openai};
}

exports.handler = async (event) => {
  const guard = methodGuard(event, ['GET']); if (guard) return guard;
  const {getSafetyState,publicSafetyState}=await import('./_safety-store.mjs');
  const safety=publicSafetyState(await getSafetyState());
  let ownerConfig=null;try{ownerConfig=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig()}catch{}
  let ownerSecrets={};try{ownerSecrets=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets()}catch{}
  const entitlement=verifyEntitlement(tokenFromEvent(event));
  const runtimeAI=ownerConfig?.ai||{};
  const runtimeProvider={customBaseUrl:runtimeAI.customBaseUrl||'',modelOverrides:runtimeAI.models||{}};
  const available=availableProviders(ownerSecrets,runtimeProvider);
  const configuredOrder=(Array.isArray(runtimeAI.providerOrder)?runtimeAI.providerOrder:publicProviderCandidates(ownerSecrets,runtimeProvider)).filter(p=>available[p]&&!runtimeAI.disabledProviders?.includes(p));
  const ownerView = safeOwnerAuthorized(event);
  if (!ownerView) return json(200, {
    ok: true,
    publicMode: true,
    identity: 'AethexFlow AI',
    aiEngine: { name: 'AethexFlow AI', version: PHASE2_VERSION, orchestration: true, intentRouting: true, contextPacking: true, outputVerification: runtimeAI.verifyAnswers!==false },
    defaultRouting: 'AethexFlow AI',
    providerSelection: 'managed',
    modelVisibility: 'hidden',
    privacy: { default: 'strict', userProviderSelection: false }
  });
  return json(200, {
    ok: true,
    publicMode: isPublicMode(),
    youtubeApiConfigured: Boolean(process.env.YOUTUBE_API_KEY),
    webSearchConfigured: searchConfigured(ownerSecrets.BRAVE_SEARCH_API_KEY),
    providers: available,
    payments: { aiLicenseConfigured: Boolean(runtimeSecret('AETHEX_ENTITLEMENT_SECRET','entitlement-signing')), licenseFlow: true, licensed: entitlement.ok && ['ai','pro','tools_creator','single_tool'].includes(String(entitlement.payload?.product||'')), product: entitlement.ok ? String(entitlement.payload?.product||'') : '', toolsCreatorLicensed: entitlement.ok && ['tools_creator','single_tool','pro'].includes(String(entitlement.payload?.product||'')), toolsCreatorProductId: process.env.AETHEX_SINGLE_TOOL_PRODUCT_ID || process.env.AETHEX_TOOLS_CREATOR_PRODUCT_ID || '1380904', toolsCreatorVariantId: process.env.AETHEX_SINGLE_TOOL_VARIANT_ID || process.env.AETHEX_TOOLS_CREATOR_VARIANT_ID || '2157049' },
    aiEngine: { name:'AethexFlow AI', version: PHASE2_VERSION, orchestration: true, intentRouting: true, contextPacking: true, outputVerification: runtimeAI.verifyAnswers!==false, fallbackRouting: false, crossVendorFallbackRequiresServerBoundApproval:true },
    defaultRouting: 'AethexFlow AI',
    publicRouting: { identity: 'AethexFlow AI', backendPoolReady: configuredOrder.length > 0, backendOrder:configuredOrder, disabledProviders:runtimeAI.disabledProviders||[] },
    openRouterDefaultModel: runtimeAI.models?.openrouter || process.env.OPENROUTER_MODEL || DEFAULT_MODELS.openrouter,
    modelMap: {
      aethex: 'AethexFlow AI (orchestrator/router; not a single base model)',
      openrouter: runtimeAI.models?.openrouter || process.env.OPENROUTER_MODEL || DEFAULT_MODELS.openrouter,
      openai: runtimeAI.models?.openai || process.env.OPENAI_MODEL || DEFAULT_MODELS.openai,
      gemini: runtimeAI.models?.gemini || process.env.GEMINI_MODEL || DEFAULT_MODELS.gemini,
      anthropic: runtimeAI.models?.anthropic || process.env.ANTHROPIC_MODEL || DEFAULT_MODELS.anthropic,
      huggingface: runtimeAI.models?.huggingface || process.env.HUGGINGFACE_MODEL || DEFAULT_MODELS.huggingface,
      custom: runtimeAI.models?.custom || process.env.CUSTOM_AI_MODEL || null,
      imageGenerate: (ownerConfig?.media?.preferredImageProvider==='openai'?(process.env.OPENAI_IMAGE_MODEL||'gpt-image-2'):(process.env.AETHEX_IMAGE_MODEL||'black-forest-labs/FLUX.1-schnell')),
      imageEdit: (ownerConfig?.media?.preferredImageProvider==='openai'?(process.env.OPENAI_IMAGE_EDIT_MODEL||'gpt-image-2'):(process.env.AETHEX_IMAGE_EDIT_MODEL||'Qwen/Qwen-Image-Edit-2511'))
    },
    ownerRuntime:{effort:runtimeAI.defaultEffort||'balanced',webMode:runtimeAI.webMode||'auto',streaming:runtimeAI.streaming!==false,maxFallbacksReserved:runtimeAI.maxFallbacks||3},
    imageGeneration: imageConfig(ownerSecrets,ownerConfig?.media||{},Boolean(ownerConfig?.updatedAt)),
    connectors: Object.fromEntries((await Connector.connectorSummary(event,ownerSecrets)).map(x=>[x.provider,{configured:x.configured,connected:x.connected}])),
    safety,
  });
};
