const { safety } = require('./_safety-cjs');
const { json, parseBody, authorize, methodGuard } = require('./ai-lib/http');
const { planAIRequest } = require('./ai-lib/orchestrator');

exports.handler = async (event) => {
  const safetyState=await safety('ai'); if(!safetyState.allowed) return json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow AI is ${safetyState.state}.`,safety:safetyState});

  const guard = methodGuard(event, ['POST']); if (guard) return guard;
  const auth = authorize(event, ['ai']); if (!auth.ok) return json(auth.statusCode, { ok: false, error: auth.message });
  try {
    const body = parseBody(event);
    const plan = planAIRequest({
      prompt: String(body.prompt || ''),
      messages: body.messages,
      requestedProvider: body.provider || 'aethex-auto',
      webMode: ['on','off','auto'].includes(body.webMode) ? body.webMode : 'auto',
      toolContext: body.toolContext || '',
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      authMode: auth.mode,
      betaEnabled: Boolean(body.betaEnabled),
    });
    return json(200, { ok: true, plan: {
      version: plan.version,
      intent: plan.intent,
      effort: plan.effort,
      providerRoute: plan.plannedProvider,
      effectiveWebMode: plan.effectiveWebMode,
      budget: plan.budget,
      messageCount: plan.messageCount,
      attachmentSummary: plan.attachmentSummary,
      connectorAttachments: plan.connectorAttachments,
      hasVision: plan.hasVision,
    }});
  } catch (err) {
    return json(err.statusCode || 500, { ok: false, error: err.message || 'AI planning failed.' });
  }
};
