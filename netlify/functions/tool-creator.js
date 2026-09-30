const { safety } = require('./_safety-cjs');
const { json, parseBody, authorize, methodGuard } = require('./ai-lib/http');
const { providerCandidates, runProvider } = require('./ai-lib/providers');

function clean(value, max) {
  return String(value || '').replace(/[<>]/g, '').trim().slice(0, max);
}
function extractObject(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI did not return a valid tool specification.');
  return JSON.parse(raw.slice(start, end + 1));
}
function normalizeSpec(raw, fallback) {
  const name = clean(raw?.name || fallback.name, 80) || 'My private AI tool';
  const description = clean(raw?.description || raw?.desc || fallback.goal, 220);
  const inputLabel = clean(raw?.inputLabel || fallback.inputLabel || 'Input', 80) || 'Input';
  const systemPrompt = clean(raw?.systemPrompt, 6000);
  if (systemPrompt.length < 80) throw new Error('Generated tool instructions were incomplete.');
  return {
    schemaVersion: 'aethexflow.personal-tool.v2',
    version: 1,
    name,
    desc: description,
    inputLabel,
    systemPrompt,
    visibility: 'private-local',
  };
}
async function callProvider(prompt, requested = 'aethex-auto') {
  const candidates = providerCandidates(requested);
  if (!candidates.length) throw Object.assign(new Error('No AI provider is configured for Tool Creator.'), { statusCode: 503 });
  let last;
  for (const provider of candidates) {
    try {
      const result = await runProvider(provider, {
        messages: [], prompt, attachments: [], toolContext: '',
        systemContext: 'You build private prompt-powered tools. Follow the requested output format exactly and never include secrets.'
      });
      return { provider, text: result.text };
    } catch (error) { last = error; if (requested !== 'aethex-auto') break; }
  }
  throw last || new Error('Tool Creator provider failed.');
}

exports.handler = async (event) => {
  const safetyState=await safety('tools'); if(!safetyState.allowed) return json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Tool creation is disabled.`,safety:safetyState});

  const guard = methodGuard(event, ['POST']); if (guard) return guard;
  const auth = authorize(event, ['tools_creator']);
  if (!auth.ok) return json(auth.statusCode, { ok: false, code: 'TOOLS_CREATOR_REQUIRED', error: 'AethexflowTools creator license or owner access is required.' });
  try {
    const body = parseBody(event);
    const action = body.action === 'run' ? 'run' : 'create';
    if (action === 'create') {
      const fallback = { name: clean(body.name, 80), goal: clean(body.goal, 4000), inputLabel: clean(body.inputLabel, 80) };
      if (!fallback.name || fallback.goal.length < 20) return json(400, { ok: false, error: 'Tool name and a clear purpose are required.' });
      const prompt = `Create one reusable private AI tool specification.\nTool name: ${fallback.name}\nPurpose: ${fallback.goal}\nInput label: ${fallback.inputLabel || 'Input'}\nReturn JSON only with keys name, description, inputLabel, systemPrompt. systemPrompt must define the job, input handling, output structure, honesty limits, and when to state uncertainty. Do not add markdown.`;
      const generated = await callProvider(prompt, body.provider || 'aethex-auto');
      const spec = normalizeSpec(extractObject(generated.text), fallback);
      return json(200, { ok: true, provider: generated.provider, spec });
    }
    const spec = normalizeSpec(body.tool || {}, { name: body.tool?.name, goal: body.tool?.desc, inputLabel: body.tool?.inputLabel });
    const input = clean(body.input, 12000);
    if (!input) return json(400, { ok: false, error: 'Tool input is required.' });
    const generated = await callProvider(`${spec.systemPrompt}\n\nUSER INPUT:\n${input}`, body.provider || 'aethex-auto');
    return json(200, { ok: true, provider: generated.provider, text: generated.text, toolVersion: spec.version });
  } catch (error) {
    return json(error.statusCode || 500, { ok: false, error: error.message || 'Tool Creator failed.' });
  }
};
