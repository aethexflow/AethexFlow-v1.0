import { openSiteStore } from './shared/blob-store.mjs';
const STORE='aethexflow-owner-config',KEY='public-config.json';
const providerIds=['gemini','openai','anthropic','openrouter','huggingface','custom'];
export const OWNER_DEFAULTS=Object.freeze({
  planPriceUsd:0,
  checkoutUrl:'https://aethexflow.lemonsqueezy.com/checkout/buy/6e80a98e-c5d5-49c9-97b7-ba14be5bbe6e',
  supportEmail:'',
  homeTagline:'Useful AI, image, video and focused tools without the clutter.',
  identity:{appName:'AethexFlow AI',ownerLabel:'Owner Control Center',defaultTheme:'light',accent:'red'},
  ui:{greeting:'How can I help?',composerPlaceholder:'Message AethexFlow AI',sidebarMode:'simple',density:'comfortable',showCommandSearch:true,showPalestineHome:true,showWorkbenchDefault:false},
  ai:{
    defaultRoute:'aethex-auto',publicModelName:'AethexFlow AI',providerOrder:['custom','gemini','openrouter','huggingface','anthropic','openai'],disabledProviders:[],
    defaultEffort:'balanced',webMode:'auto',verifyAnswers:true,learnFromWeb:false,streaming:true,maxFallbacks:3,
    models:{openai:'gpt-5.6-sol',gemini:'gemini-3.8-flash',anthropic:'claude-sonnet-5',openrouter:'openrouter/free',huggingface:'Qwen/Qwen2.5-7B-Instruct',custom:'default'},
    customBaseUrl:''
  },
  memory:{mode:'online',publicKnowledge:true,ownerKnowledge:true,autoLearn:false,requireReview:true},
  voice:{enabled:true,liveEnabled:true,ttsModel:'gpt-4o-mini-tts'},
  media:{imageGeneration:true,imageUpscale:true,videoTools:true,preferredImageProvider:'aethex',aethexImageBaseUrl:'',customImageBaseUrl:'',aethexVideoBaseUrl:'',customVideoBaseUrl:''},
  auth:{publicSignup:true,emailVerification:true,googleLogin:true,ownerSessionHours:12},
  features:{tools:true,toolCreator:true,youtubeAudit:true,websiteHealth:true,pcChecker:true,browser:true,connectors:false,automations:true,beta:false,imageStudio:true,videoStudio:true,projects:true,library:true,memory:true,dashboard:false,privateWorkspace:true},
  privacy:{localFirst:true,minimalTelemetry:true,saveUserPromptsServerSide:false,redactSecrets:true},
  limits:{maxAttachments:5,maxPromptChars:20000,maxImagePayloadMb:4,requestTimeoutSec:56},
  updates:{channel:'stable',branch:'main',autoInstall:false,requireHealthCheck:true,keepRestorePoints:10},
  updatedAt:null
});
function env(name){try{return globalThis.Netlify?.env?.get?.(name)||process.env[name]||''}catch{return process.env[name]||''}}
async function configStore(){return openSiteStore(STORE,{consistency:'strong'})}
const str=(v,d='',n=500)=>String(v??d).slice(0,n);
const bool=(v,d)=>typeof v==='boolean'?v:d;
const num=(v,d,min,max)=>{const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):d};
const arr=(v,d,allowed)=>{const a=Array.isArray(v)?v:d;return [...new Set(a.map(x=>String(x).trim().toLowerCase()).filter(x=>!allowed||allowed.includes(x)))];};
export function normalizeOwnerConfig(raw={}){
  const r=raw&&typeof raw==='object'?raw:{};
  const ai=r.ai||{},memory=r.memory||{},voice=r.voice||{},media=r.media||{},auth=r.auth||{},features=r.features||{},privacy=r.privacy||{},limits=r.limits||{},updates=r.updates||{},identity=r.identity||{},ui=r.ui||{},models=ai.models||{};
  const oldDefault=['openai','gemini','anthropic','openrouter','huggingface','custom'];
  const incoming=arr(ai.providerOrder,OWNER_DEFAULTS.ai.providerOrder,providerIds);
  // Migrate only the exact shipped OpenAI-first default; preserve custom owner
  // orderings. An old default must not silently outrank the new Aethex policy.
  const legacyDefault=incoming.length===oldDefault.length&&incoming.every((p,i)=>p===oldDefault[i]);
  const providerOrder=legacyDefault?[...OWNER_DEFAULTS.ai.providerOrder]:incoming;
  for(const p of providerIds)if(!providerOrder.includes(p))providerOrder.push(p);
  const normalizedFeatures=Object.fromEntries(Object.entries(OWNER_DEFAULTS.features).map(([k,d])=>[k,bool(features[k],d)]));
  return {
    planPriceUsd:num(r.planPriceUsd,OWNER_DEFAULTS.planPriceUsd,0,999),
    checkoutUrl:str(r.checkoutUrl,OWNER_DEFAULTS.checkoutUrl,1000),supportEmail:str(r.supportEmail,'',320),homeTagline:str(r.homeTagline,OWNER_DEFAULTS.homeTagline,300),
    identity:{appName:str(identity.appName,OWNER_DEFAULTS.identity.appName,80),ownerLabel:str(identity.ownerLabel,OWNER_DEFAULTS.identity.ownerLabel,80),defaultTheme:['light','dark'].includes(identity.defaultTheme)?identity.defaultTheme:'light',accent:['red','blue','green','violet'].includes(identity.accent)?identity.accent:'red'},
    ui:{greeting:str(ui.greeting,OWNER_DEFAULTS.ui.greeting,120),composerPlaceholder:str(ui.composerPlaceholder,OWNER_DEFAULTS.ui.composerPlaceholder,120),sidebarMode:['simple','full'].includes(ui.sidebarMode)?ui.sidebarMode:'simple',density:['compact','comfortable'].includes(ui.density)?ui.density:'comfortable',showCommandSearch:bool(ui.showCommandSearch,true),showPalestineHome:bool(ui.showPalestineHome,true),showWorkbenchDefault:bool(ui.showWorkbenchDefault,false)},
    ai:{defaultRoute:'aethex-auto',publicModelName:str(ai.publicModelName,OWNER_DEFAULTS.ai.publicModelName,60).trim()||OWNER_DEFAULTS.ai.publicModelName,providerOrder,disabledProviders:arr(ai.disabledProviders,[],providerIds),defaultEffort:['fast','balanced','deep'].includes(ai.defaultEffort)?ai.defaultEffort:'balanced',webMode:['auto','on','off'].includes(ai.webMode)?ai.webMode:'auto',verifyAnswers:bool(ai.verifyAnswers,true),learnFromWeb:bool(ai.learnFromWeb,false),streaming:bool(ai.streaming,true),maxFallbacks:num(ai.maxFallbacks,3,1,6),models:{openai:str(models.openai,OWNER_DEFAULTS.ai.models.openai,120),gemini:str(models.gemini,OWNER_DEFAULTS.ai.models.gemini,120),anthropic:str(models.anthropic,OWNER_DEFAULTS.ai.models.anthropic,120),openrouter:str(models.openrouter,OWNER_DEFAULTS.ai.models.openrouter,180),huggingface:str(models.huggingface,OWNER_DEFAULTS.ai.models.huggingface,180),custom:str(models.custom,OWNER_DEFAULTS.ai.models.custom,180)},customBaseUrl:str(ai.customBaseUrl,'',800)},
    memory:{mode:['online','local-only'].includes(memory.mode)?memory.mode:'online',publicKnowledge:bool(memory.publicKnowledge,true),ownerKnowledge:bool(memory.ownerKnowledge,true),autoLearn:bool(memory.autoLearn,false),requireReview:bool(memory.requireReview,true)},
    voice:{enabled:bool(voice.enabled,true),liveEnabled:bool(voice.liveEnabled,true),ttsModel:str(voice.ttsModel,OWNER_DEFAULTS.voice.ttsModel,120)},
    media:{imageGeneration:bool(media.imageGeneration,true),imageUpscale:bool(media.imageUpscale,true),videoTools:bool(media.videoTools,true),preferredImageProvider:media.preferredImageProvider==='openai'&&media.openaiExplicitOptIn!==true?'aethex':(['openai','aethex','custom'].includes(media.preferredImageProvider)?media.preferredImageProvider:'aethex'),openaiExplicitOptIn:media.preferredImageProvider==='openai'&&media.openaiExplicitOptIn===true,aethexImageBaseUrl:str(media.aethexImageBaseUrl,'',800),customImageBaseUrl:str(media.customImageBaseUrl,'',800),aethexVideoBaseUrl:str(media.aethexVideoBaseUrl,'',800),customVideoBaseUrl:str(media.customVideoBaseUrl,'',800)},
    auth:{publicSignup:bool(auth.publicSignup,true),emailVerification:bool(auth.emailVerification,true),googleLogin:bool(auth.googleLogin,true),ownerSessionHours:num(auth.ownerSessionHours,12,1,168)},
    features:normalizedFeatures,
    privacy:{localFirst:bool(privacy.localFirst,true),minimalTelemetry:bool(privacy.minimalTelemetry,true),saveUserPromptsServerSide:bool(privacy.saveUserPromptsServerSide,false),redactSecrets:bool(privacy.redactSecrets,true)},
    limits:{maxAttachments:num(limits.maxAttachments,5,1,10),maxPromptChars:num(limits.maxPromptChars,20000,1000,100000),maxImagePayloadMb:num(limits.maxImagePayloadMb,4,1,20),requestTimeoutSec:num(limits.requestTimeoutSec,56,10,120)},
    updates:{channel:['stable','beta'].includes(updates.channel)?updates.channel:'stable',branch:str(updates.branch,'main',120),autoInstall:bool(updates.autoInstall,false),requireHealthCheck:bool(updates.requireHealthCheck,true),keepRestorePoints:num(updates.keepRestorePoints,10,1,50)},
    updatedAt:r.updatedAt||null
  };
}
export async function getOwnerRuntimeConfig(){try{const s=await configStore();const x=await s.get(KEY,{type:'json'});return normalizeOwnerConfig(x||{})}catch{return normalizeOwnerConfig({})}}
export async function saveOwnerRuntimeConfig(raw){const current=await getOwnerRuntimeConfig();const merged={...current,...raw,identity:{...current.identity,...(raw.identity||{})},ui:{...current.ui,...(raw.ui||{})},ai:{...current.ai,...(raw.ai||{}),models:{...current.ai.models,...(raw.ai?.models||{})}},memory:{...current.memory,...(raw.memory||{})},voice:{...current.voice,...(raw.voice||{})},media:{...current.media,...(raw.media||{})},auth:{...current.auth,...(raw.auth||{})},features:{...current.features,...(raw.features||{})},privacy:{...current.privacy,...(raw.privacy||{})},limits:{...current.limits,...(raw.limits||{})},updates:{...current.updates,...(raw.updates||{})},updatedAt:new Date().toISOString()};const config=normalizeOwnerConfig(merged);const s=await configStore();await s.setJSON(KEY,config);return config}
export function publicConfigView(c){const paid=env('AETHEX_ENABLE_PAID_TOOLS')==='true';return {planPriceUsd:paid?c.planPriceUsd:0,checkoutUrl:paid?c.checkoutUrl:'',supportEmail:c.supportEmail,homeTagline:c.homeTagline,identity:c.identity,ai:{modelName:c.ai.publicModelName,defaultRoute:'aethex-auto'},ui:c.ui,features:c.features,auth:{publicSignup:c.auth.publicSignup,emailVerification:c.auth.emailVerification,googleLogin:c.auth.googleLogin},voice:{enabled:c.voice.enabled,liveEnabled:c.voice.liveEnabled},media:{imageGeneration:c.media.imageGeneration,imageUpscale:c.media.imageUpscale,videoTools:c.media.videoTools}}}
