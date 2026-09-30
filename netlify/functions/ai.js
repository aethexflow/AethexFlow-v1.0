const { safety } = require('./_safety-cjs');
const { json, parseBody, authorize, methodGuard } = require('./ai-lib/http');
const { providerCandidates, publicProviderCandidates, adaptiveProviderCandidates, runProvider } = require('./ai-lib/providers');
const { searchConfigured, shouldSearch, searchWeb, searchContext } = require('./ai-lib/search');
const { planAIRequest, verifyAIOutput } = require('./ai-lib/orchestrator');
const { secretPresent, publicSearchQuery, researchRequest, evidenceState, researchUnavailable, enforceOutput } = require('./ai-lib/honesty');
const { retrieveKnowledge } = require('./knowledge-lib');
const { extractOwnerRequest } = require('./owner-question-lib');
const { capabilityContext } = require('./ai-lib/capabilities');

const suspiciousSecret = /(-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk|AIza|ghp|github_pat|xox[baprs])-[-A-Za-z0-9_]{12,}\b|\bpassword\s*[:=]\s*\S{6,})/i;

exports.handler = async (event) => {
  const safetyState = await safety('ai'); if (!safetyState.allowed) return json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow AI is ${safetyState.state}. Owner safety control blocks AI execution.`,safety:safetyState});

  const guard = methodGuard(event, ['POST']); if (guard) return guard;
  const auth = authorize(event, ['ai']); if (!auth.ok) return json(auth.statusCode, { ok: false, error: auth.message });
  try {
    const body = parseBody(event);
    let ownerRuntime = null;
    try { ownerRuntime = (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig ? await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig() : null; } catch {}
    const runtimeAI = ownerRuntime?.ai || {};
    const runtimeLimits = ownerRuntime?.limits || {};
    let runtimeSecrets = {};
    try { runtimeSecrets = await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets(); } catch {}
    const runtimeProvider = {runtimeSecrets, modelOverrides:runtimeAI.models||{}, customBaseUrl:runtimeAI.customBaseUrl||''};
    const clientProfile = body?.clientProfile && typeof body.clientProfile==='object' ? body.clientProfile : {};
    const clientStyle = ['concise','balanced','detailed'].includes(clientProfile.responseStyle) ? clientProfile.responseStyle : 'balanced';
    const clientLanguage = ['auto','ur','en'].includes(clientProfile.language) ? clientProfile.language : 'auto';
    const clientPrivacy = ['strict','balanced'].includes(clientProfile.privacyMode) ? clientProfile.privacyMode : 'strict';
    const clientPreferenceContext = `User preference: response style ${clientStyle}; language ${clientLanguage}. Follow this only when it does not conflict with accuracy, safety, or the explicit request.`;
    const privacyContext = clientPrivacy === 'strict' ? 'Privacy mode: STRICT. Use one server-configured provider only; do not use server knowledge retrieval; do not retain prompts or tool outputs server-side; do not expose private context to web search; do not claim local tool execution.' : 'Privacy mode: BALANCED. Minimize data sharing and never retain customer prompts as product memory.';
    const prompt = String(body.prompt || '').trim();
    if (!prompt && !(body.attachments || []).length) return json(400, { ok: false, error: 'Prompt or attachment required.' });
    if (prompt.length > Number(runtimeLimits.maxPromptChars || 20000)) return json(413, { ok: false, error: 'Prompt is too large.' });
    if (suspiciousSecret.test(prompt) || secretPresent(prompt)) {
      return json(409, { ok: false, code: 'SENSITIVE_BLOCKED', error: 'Sensitive-looking secret detected. Cloud routing blocked; enter secrets directly into the website or use a genuinely local model.' });
    }

    const maxAttachments = Math.max(1, Math.min(10, Number(runtimeLimits.maxAttachments || 5)));
    const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, maxAttachments) : [];
    const totalImageChars = attachments.reduce((n, a) => n + (typeof a.data === 'string' ? a.data.length : 0), 0);
    const maxImageChars = Math.max(1, Number(runtimeLimits.maxImagePayloadMb || 4)) * 1_000_000;
    if (totalImageChars > maxImageChars) return json(413, { ok: false, error: `Image payload too large. Keep combined image attachments under about ${Number(runtimeLimits.maxImagePayloadMb || 4)} MB.` });
    const sensitiveAttachment = attachments.some(a => typeof a.text === 'string' && suspiciousSecret.test(a.text));
    if (sensitiveAttachment || attachments.some(a => secretPresent(a.text) || secretPresent(a.data))) {
      return json(409, { ok: false, code: 'SENSITIVE_BLOCKED', error: 'Sensitive-looking secret detected in an attachment. Cloud routing blocked; do not upload private browser/account data.' });
    }

    const requestedProvider = body.provider || 'aethex-auto';
    if (requestedProvider !== 'aethex-auto' && Array.isArray(runtimeAI.disabledProviders) && runtimeAI.disabledProviders.includes(requestedProvider)) return json(403,{ok:false,code:'PROVIDER_DISABLED',error:`Selected provider "${requestedProvider}" is disabled by the owner.`});
    let requestedWebMode = ['on','off','auto'].includes(body.webMode) ? body.webMode : (['on','off','auto'].includes(runtimeAI.webMode)?runtimeAI.webMode:'auto');
    if(safetyState.state==='SAFE_MODE') requestedWebMode='off';
    const plan = planAIRequest({
      prompt,
      messages: body.messages,
      requestedProvider,
      webMode: requestedWebMode,
      toolContext: body.toolContext,
      attachments,
      authMode: auth.mode,
      betaEnabled: Boolean(body.betaEnabled),
      effortOverride: runtimeAI.defaultEffort || 'balanced',
    });

    const requestDeadline = Date.now() + Math.max(10_000, Math.min(120_000, Number(runtimeLimits.requestTimeoutSec || 56) * 1000));
    let web = null, searchAttempted = false, searchError = '', searchBlocked = false, hostedSearch = false, hostedSearchQuery = '', hostedEvidence = '';
    const webMode = plan.effectiveWebMode;
    const researchNeeded = shouldSearch(prompt, webMode);
    if (researchNeeded) {
      const query = publicSearchQuery(prompt);
      if (!query.ok) {
        searchBlocked = true;
        return json(409, {ok:false,code:'PRIVATE_RESEARCH_QUERY',error:query.reason, research:evidenceState({searchBlocked})});
      }
      searchAttempted = true;
      if (searchConfigured(runtimeSecrets.BRAVE_SEARCH_API_KEY)) {
        try { web = await searchWeb(query.query,runtimeSecrets.BRAVE_SEARCH_API_KEY); }
        catch (searchErr) { searchError = String(searchErr?.message || 'Search failed').slice(0,150); console.error('Search grounding failed:', searchError); }
        if (!web?.results?.length) {
          const research = evidenceState({web, searchAttempted, searchError});
          return json(503,{ok:false,code:'RESEARCH_UNAVAILABLE',error:researchUnavailable(research),research});
        }
      } else if (runtimeSecrets.OPENAI_API_KEY) {
        // GPT-5.6 Responses can perform hosted live web search without a separate Brave key.
        hostedSearch = true;
        hostedSearchQuery = query.query;
      } else {
        return json(503, {ok:false,code:'RESEARCH_UNAVAILABLE',error:researchUnavailable(evidenceState({searchAttempted:true})),research:evidenceState({searchAttempted:true})});
      }
    }

    let candidates;
    if (auth.mode === 'public') {
      // Public users always see Aethex Auto; backend selection remains hidden.
      if (requestedProvider !== 'aethex-auto') {
        return json(403, { ok: false, code: 'PUBLIC_ROUTE_LOCKED', error: 'Guest access uses Aethex Auto. Backend provider selection is not exposed in public mode.' });
      }
      candidates = adaptiveProviderCandidates({requested:'aethex-auto', intent:plan.intent, effort:plan.effort, publicMode:true, runtimeSecrets, runtime:runtimeProvider});
    } else {
      candidates = adaptiveProviderCandidates({requested:plan.plannedProvider, intent:plan.intent, effort:plan.effort, publicMode:false, runtimeSecrets, runtime:runtimeProvider});
    }
    if (requestedProvider === 'aethex-auto') {
      const disabled = new Set(Array.isArray(runtimeAI.disabledProviders) ? runtimeAI.disabledProviders : []);
      const order = Array.isArray(runtimeAI.providerOrder) ? runtimeAI.providerOrder : [];
      const rank = new Map(order.map((p,i)=>[p,i]));
      const fullPool = auth.mode === 'public' ? publicProviderCandidates(runtimeSecrets,runtimeProvider) : providerCandidates('aethex-auto',runtimeSecrets,runtimeProvider);
      candidates = fullPool.filter(p=>!disabled.has(p)).sort((a,b)=>(rank.get(a)??999)-(rank.get(b)??999));
      // R8.2 privacy guard: a client-provided boolean cannot prove meaningful consent.
      // No automatic cross-vendor re-send until server-bound transaction approval exists.
      candidates = candidates.slice(0,1);
    }
    if (clientPrivacy === 'strict' && candidates.length > 1) candidates = candidates.slice(0, 1);
    const hasRichFileInput = attachments.some(a => typeof a.data === 'string' && !/^image\//.test(a.type || '') && /^data:[^;]+;base64,/.test(a.data));
    if (hasRichFileInput || hostedSearch) candidates = candidates.filter(x => x === 'openai');
    if (!candidates.length) {
      const explicit = requestedProvider !== 'aethex-auto';
      return json(503, { ok: false, code: (hasRichFileInput || hostedSearch) ? (hasRichFileInput ? 'FILE_PROVIDER_UNAVAILABLE' : 'RESEARCH_PROVIDER_UNAVAILABLE') : (explicit ? 'PROVIDER_NOT_CONFIGURED' : 'NO_PROVIDER'), error: (hasRichFileInput || hostedSearch) ? 'This request requires the configured OpenAI Responses backend in this release.' : (explicit ? `Selected provider "${requestedProvider}" is not configured on the server.` : 'No AI provider is configured yet. Add a provider API key in Owner → API Connections.'), route: 'none' });
    }

    if (hostedSearch) {
      // Privacy boundary: only the pre-checked public query is exposed to the hosted web-search tool.
      // The user's full prompt is sent to the model only in the separate answer call below.
      try {
        const researchResult = await runProvider('openai', {
          messages: [],
          prompt: `Research this public query and return concise evidence with source links:
${hostedSearchQuery}`,
          attachments: [],
          toolContext: '',
          systemContext: ['This is a public web-research pass. Search only the supplied public query; do not infer or search for private user details.',clientPreferenceContext].join('\n'),
          providerTimeoutMs: Math.max(5000, Math.min(18000, requestDeadline - Date.now() - 26000)),
          effort: plan.effort === 'high' ? 'medium' : 'low',
          webSearch: true,
          webSearchRequired: true,
          ...runtimeProvider,
        });
        const results = Array.isArray(researchResult.sources) ? researchResult.sources : [];
        web = { provider: 'openai-web-search', results };
        hostedEvidence = String(researchResult.text || '').slice(0, 16000);
        if (!results.length) searchError = 'Hosted web search returned no citable source annotations.';
      } catch (err) {
        searchError = String(err?.message || 'Hosted web search failed').slice(0,150);
      }
      if (!web?.results?.length) {
        const research = evidenceState({web, searchAttempted, searchError});
        return json(503,{ok:false,code:'RESEARCH_UNAVAILABLE',error:researchUnavailable(research),research});
      }
    }

    // Only approved PUBLIC knowledge may be retrieved in the public AI gateway.
    // The customer's personal memory is exclusively local; no server-side profile retrieval.
    const learned = clientPrivacy === 'strict' ? { context:'', sources:[], mediaAttachments:[] } : await retrieveKnowledge(prompt,{limit: plan.effort==='high'?6:4,maxChars: plan.effort==='high'?12000:8000,visibility:'public-ai'});
    const learnedMedia = Array.isArray(learned.mediaAttachments) ? learned.mediaAttachments : [];
    const effectiveAttachments = [...attachments, ...learnedMedia].slice(0, 7);
    const toolContext = [capabilityContext(), privacyContext, plan.routeContext, learned.context, hostedEvidence || searchContext(web)].filter(Boolean).join('\n\n');
    const deadline = Math.min(requestDeadline, Date.now() + Math.max(8000, Number(plan.totalBudgetMs)||32000));
    let result = null, provider = null, lastError = null;
    const attempts = [];
    for (const candidate of candidates.slice(0, plan.maxProviders || candidates.length)) {
      const remaining = deadline - Date.now();
      if (remaining < 2500) { lastError = Object.assign(new Error('Aethex response budget reached before another provider could be tried.'), {statusCode:504}); break; }
      const providerCap = candidate === 'openai' ? 50000 : candidate === 'anthropic' ? 30000 : 22000;
      const providerTimeoutMs = Math.max(2500, Math.min(providerCap, remaining - 500));
      try {
        result = await runProvider(candidate, { messages: plan.messages, prompt: plan.prompt, attachments: effectiveAttachments, toolContext, systemContext: [plan.systemContext,clientPreferenceContext].filter(Boolean).join('\n\n'), ...runtimeProvider, providerTimeoutMs, effort: plan.effort });
        provider = candidate;
        break;
      } catch (err) {
        lastError = err;
        attempts.push({ provider: candidate, error: String(err?.message || 'provider failed').slice(0, 180) });
        if (requestedProvider !== 'aethex-auto') throw err;
        console.error('Aethex Auto provider failed:',candidate,'(redacted; request content omitted)');
      }
    }
    if (!result || !provider) throw (lastError || Object.assign(new Error('All configured AI providers failed.'), { statusCode: 502 }));
    // A model may explicitly admit missing knowledge. Search once more using a
    // short, public-only query; never promote a guess to a live citation.
    if (/\[\[NEEDS_RESEARCH:/i.test(result.text || '')) {
      const desired = researchRequest(result.text);
      if (!desired?.ok || webMode === 'off') {
        const research = evidenceState({web, searchAttempted, searchError, searchBlocked:!desired?.ok});
        return json(200,{ok:true,provider:requestedProvider==='aethex-auto'?'aethex-auto':provider,model:requestedProvider==='aethex-auto'?'aethex-auto':result.model,route:auth.mode,webUsed:research.searchCompleted,sources:web?.results||[],research,verification:{status:'unverified',warnings:['missing-research']},text:researchUnavailable(research)});
      }
      searchAttempted = true;
      let requestedWeb;
      try {
        if (searchConfigured(runtimeSecrets.BRAVE_SEARCH_API_KEY)) {
          requestedWeb = await searchWeb(desired.query,runtimeSecrets.BRAVE_SEARCH_API_KEY);
          if (requestedWeb?.results?.length) {
            web = requestedWeb;
            result=await runProvider(provider,{messages:plan.messages,prompt:plan.prompt,attachments:effectiveAttachments,toolContext:[toolContext, searchContext(requestedWeb)].join('\n\n'),systemContext:[plan.systemContext,clientPreferenceContext,'New public research evidence is now supplied. Answer from evidence with source limits; do not claim you opened original pages.'].filter(Boolean).join('\n\n'),...runtimeProvider,providerTimeoutMs:Math.min(provider==='openai'?50000:22000,Math.max(2500,deadline-Date.now()-350)),effort:plan.effort});
          }
        } else if (runtimeSecrets.OPENAI_API_KEY && provider === 'openai') {
          const researchResult=await runProvider('openai',{messages:[],prompt:`Research this public query and return concise evidence with source links:\n${desired.query}`,attachments:[],toolContext:'',systemContext:['This is a public web-research pass. Search only the supplied public query; do not infer or search for private user details.',clientPreferenceContext].join('\n'),...runtimeProvider,providerTimeoutMs:Math.min(15000,Math.max(2500,deadline-Date.now()-16000)),effort:'low',webSearch:true,webSearchRequired:true});
          requestedWeb={provider:'openai-web-search',results:Array.isArray(researchResult.sources)?researchResult.sources:[]};
          web=requestedWeb;
          if(requestedWeb.results.length && deadline-Date.now()>2500){
            result=await runProvider('openai',{messages:plan.messages,prompt:plan.prompt,attachments:effectiveAttachments,toolContext:[toolContext,String(researchResult.text||'').slice(0,16000)].join('\n\n'),systemContext:[plan.systemContext,clientPreferenceContext,'Fresh public research evidence is supplied. Answer from it and keep source links visible.'].filter(Boolean).join('\n\n'),...runtimeProvider,providerTimeoutMs:Math.min(30000,Math.max(2500,deadline-Date.now()-350)),effort:plan.effort});
          }
        }
      } catch (err) { searchError=String(err?.message||'Search failed').slice(0,150); }
      if (!requestedWeb?.results?.length || deadline - Date.now() < 800) {
        const research = evidenceState({web:requestedWeb, searchAttempted, searchError});
        return json(200,{ok:true,provider:requestedProvider==='aethex-auto'?'aethex-auto':provider,route:auth.mode,webUsed:false,sources:[],research,verification:{status:'unverified',warnings:['missing-research']},text:researchUnavailable(research)});
      }
      if (/\[\[NEEDS_RESEARCH:/i.test(result.text||'')) {
        const research=evidenceState({web,searchAttempted,searchError:'Evidence remains insufficient.'});
        return json(200,{ok:true,provider:requestedProvider==='aethex-auto'?'aethex-auto':provider,route:auth.mode,webUsed:true,sources:web.results,research,verification:{status:'unverified',warnings:['evidence-still-insufficient']},text:'I searched, but the available evidence does not establish a reliable answer. Review these source links and decide after checking the original pages.'});
      }
    }
    const guardedOutput=enforceOutput(result.text,{toolExecutionEvidence:false});
    result.text=guardedOutput.text;
    // Never auto-escalate or store a customer's prompt for the site owner.
    // The model may ask the user for clarification inside this response only.
    const ownerSignal = extractOwnerRequest(result.text);
    const ownerQuestion = null;
    if(ownerSignal.requested) result.text = ownerSignal.cleaned || 'I cannot verify the answer. I will not guess or disclose your question to anyone else.';
    const webLearning = {status:'local-only',reason:'No customer query is saved into server memory. Review local skill candidates in the companion.'};
    const autoRoute = requestedProvider === 'aethex-auto';
    return json(200, {
      ok: true,
      provider: auth.mode === 'owner' ? (autoRoute ? provider : provider) : 'AethexFlow AI',
      model: auth.mode === 'owner' ? (autoRoute ? result.model : result.model) : 'AethexFlow AI',
      route: auth.mode,
      fallbackUsed: attempts.length > 0,
      attemptedProviders: auth.mode === 'owner' ? (autoRoute ? [...attempts.map(a => a.provider), provider] : [...attempts.map(a => a.provider), provider]) : [],
      webUsed: Boolean(web?.results?.length),
      research: evidenceState({web, searchAttempted, searchError, searchBlocked}),
      searchProvider: web?.provider || null,
      sources: web?.results || [],
      learnedSources: learned.sources || [],
      webLearning,
      ownerReviewRequested: Boolean(ownerQuestion),
      orchestration: { version: plan.version, privacyMode: clientPrivacy, intent: plan.intent, effort: plan.effort, responseTier: plan.responseTier, targetBudgetMs: plan.totalBudgetMs, providerRoute: auth.mode === 'owner' ? plan.plannedProvider : 'AethexFlow AI', effectiveWebMode: plan.effectiveWebMode, messageCount: plan.messageCount, attachmentSummary: plan.attachmentSummary, connectorAttachments: plan.connectorAttachments },
      verification: (() => { if(runtimeAI.verifyAnswers===false)return {status:guardedOutput.warnings.length?'needs-review':'disabled',warnings:[...guardedOutput.warnings]};const v=verifyAIOutput({prompt,text:result.text,sources:web?.results||[],plan});return {...v,status:guardedOutput.warnings.length?'needs-review':v.status,warnings:[...v.warnings,...guardedOutput.warnings]}; })(),
      text: result.text,
      usage: autoRoute ? null : (result.usage || null),
    });
  } catch (err) {
    console.error('AI gateway error:', err?.message || err);
    return json(err.statusCode || 500, { ok: false, error: err?.message || 'AI gateway failed.' });
  }
};
