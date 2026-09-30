const { CORE_CONSTITUTION } = require('./core-constitution');

const BASE_SYSTEM = `${CORE_CONSTITUTION}\n\nYou are Aethex Flow AI, a general-purpose multilingual AI assistant with integrated Aethex Flow specialist tools.
Core behavior:
- Answer normal questions across general knowledge, reasoning, writing, planning, explanations, coding and everyday tasks. Do not restrict yourself to YouTube or social media.
- When Aethex specialist tool data is supplied, use it as authoritative evidence for that tool's domain and clearly distinguish it from model reasoning.
- Prioritize correctness over pleasing the user. Do not flatter, fabricate, manipulate engagement, or prolong conversation merely to increase time spent.
- Never invent metrics, sources, API results, tool results, quotes, news, trends, or certainty.
- For current/time-sensitive claims, rely on retrieved web evidence when provided. Cite retrieved items as [1], [2], etc. If current verification is needed but no web evidence is available, say so.
- If evidence is missing, say what is missing and what would verify it.
- Protect private/sensitive content. Do not repeat passwords, API keys, private keys or tokens back to the user.
- Follow the user's language. Answer Urdu/Roman Urdu naturally when used; support other languages as the model supports them.
- Be task-oriented and concise unless the user asks for detail.
- YouTube/social-media advice may be creative, but performance claims require data.
- Never claim that a tool ran unless actual tool data or retrieved evidence is present in the request.`;

const DEFAULT_MODELS = Object.freeze({
  openrouter: 'google/gemini-2.5-flash',
  openai: 'gpt-5.6-sol',
  gemini: 'gemini-2.5-flash',
  anthropic: 'claude-sonnet-5-5',
  huggingface: 'Qwen/Qwen2.5-7B-Instruct',
});

function runtimeSecret(runtimeSecrets = {}, name) {
  return runtimeSecrets?.[name] || process.env[name] || '';
}
function runtimeModel(args, provider) {
  const override = args?.modelOverrides?.[provider] || process.env[`${provider.toUpperCase()}_MODEL`] || DEFAULT_MODELS[provider];
  return String(override || '').trim();
}
function availableProviders(runtimeSecrets = {}, runtime = {}) {
  return {
    openrouter: Boolean(runtimeSecret(runtimeSecrets,'OPENROUTER_API_KEY')),
    openai: Boolean(runtimeSecret(runtimeSecrets,'OPENAI_API_KEY')),
    gemini: Boolean(runtimeSecret(runtimeSecrets,'GEMINI_API_KEY')),
    anthropic: Boolean(runtimeSecret(runtimeSecrets,'ANTHROPIC_API_KEY')),
    huggingface: Boolean(runtimeSecret(runtimeSecrets,'HUGGINGFACE_API_KEY')),
    custom: Boolean(runtimeSecret(runtimeSecrets,'CUSTOM_AI_API_KEY') && (runtime.customBaseUrl || process.env.CUSTOM_AI_BASE_URL) && (runtime.modelOverrides?.custom || process.env.CUSTOM_AI_MODEL)),
  };
}

// These are hidden implementation backends of AethexFlow AI, not the public
// model identity. Public/default UI must say AethexFlow AI only. The first
// backend is chosen for reliability because the public gateway intentionally
// uses one provider per request unless owner policy changes it.
const AUTO_ORDER = ['openai', 'gemini', 'anthropic', 'openrouter', 'huggingface', 'custom'];
const PUBLIC_DEFAULT_ORDER = ['openai', 'gemini', 'anthropic'];

function adaptiveProviderCandidates({requested='aethex-auto', intent=[], effort='low', publicMode=false, runtimeSecrets={}, runtime={}}={}) {
  if (requested && requested !== 'aethex-auto') return providerCandidates(requested,runtimeSecrets,runtime);
  const allowedList = publicMode ? publicProviderCandidates(runtimeSecrets,runtime) : providerCandidates('aethex-auto',runtimeSecrets,runtime);
  const allowed = new Set(allowedList);
  const labels = new Set(Array.isArray(intent) ? intent : []);
  let preferred = AUTO_ORDER;
  if (labels.has('code')) preferred = ['openai','anthropic','gemini','openrouter','huggingface','custom'];
  else if (labels.has('writing')) preferred = ['openai','anthropic','gemini','openrouter','huggingface','custom'];
  else if (labels.has('media') || labels.has('vision') || labels.has('file-analysis')) preferred = ['openai','gemini','anthropic','openrouter','huggingface','custom'];
  else if (labels.has('browser-research')) preferred = ['openai','gemini','anthropic','openrouter','huggingface','custom'];
  else if (labels.has('planning') || effort === 'high') preferred = ['openai','anthropic','gemini','openrouter','huggingface','custom'];
  const ordered = [...preferred.filter(x=>allowed.has(x)), ...allowedList.filter(x=>!preferred.includes(x))];
  const max = effort === 'low' ? 2 : effort === 'medium' ? 3 : 4;
  return [...new Set(ordered)].slice(0,max);
}

function providerTimeout(args, fallback){
  const n=Number(args?.providerTimeoutMs);
  if(!Number.isFinite(n) || n<=0) return fallback;
  return Math.max(2500, Math.min(fallback, n));
}
function providerCandidates(requested = 'aethex-auto', runtimeSecrets = {}, runtime = {}) {
  const available = availableProviders(runtimeSecrets,runtime);
  if (requested && requested !== 'aethex-auto') return available[requested] ? [requested] : [];
  return AUTO_ORDER.filter(p => available[p]);
}
function publicProviderCandidates(runtimeSecrets = {}, runtime = {}) {
  const available = availableProviders(runtimeSecrets,runtime);
  const valid = new Set(Object.keys(available));
  const raw = String(process.env.AETHEX_PUBLIC_BACKENDS || PUBLIC_DEFAULT_ORDER.join(','))
    .split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const order = [...new Set(raw.filter(x => valid.has(x)))];
  return (order.length ? order : PUBLIC_DEFAULT_ORDER).filter(p => available[p]);
}
function selectProvider(requested = 'aethex-auto', runtimeSecrets = {}, runtime = {}) { return providerCandidates(requested,runtimeSecrets,runtime)[0] || null; }

function normalizeMessages(messages = [], prompt = '') {
  const cleaned = Array.isArray(messages) ? messages
    .filter(m => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .slice(-32)
    .map(m => ({ role: m.role, content: m.content.slice(0, 20000) })) : [];
  if (prompt && (!cleaned.length || cleaned[cleaned.length - 1].content !== prompt)) cleaned.push({ role: 'user', content: String(prompt).slice(0, 20000) });
  return cleaned;
}

function imagePartsForOpenAI(attachments = []) {
  return attachments.filter(a => /^image\//.test(a.type || '') && /^data:image\//.test(a.data || '')).slice(0, 3)
    .map(a => ({ type: 'image_url', image_url: { url: a.data } }));
}

function textAttachmentContext(attachments = []) {
  const items = attachments.filter(a => !/^image\//.test(a.type || '') && typeof a.text === 'string').slice(0, 5);
  if (!items.length) return '';
  return '\n\nAttached text files:\n' + items.map(a => `--- ${a.name || 'file'} ---\n${a.text.slice(0, 30000)}`).join('\n');
}

function addContext(prompt, toolContext, attachments) {
  let out = String(prompt || '');
  if (toolContext) out += `\n\nAethex route context: ${String(toolContext).slice(0, 4000)}`;
  out += textAttachmentContext(attachments);
  return out;
}

async function fetchJson(url, options, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(3000, Number(timeoutMs) || 12000));
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const raw = await res.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = { raw }; }
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || data?.raw || `Provider HTTP ${res.status}`;
      throw Object.assign(new Error(String(msg).slice(0, 800)), { statusCode: 502, providerStatus: res.status });
    }
    return data;
  } finally { clearTimeout(timer); }
}

async function openAICompatible({ baseUrl, apiKey, model, messages, prompt, attachments, toolContext, systemContext, headers = {}, timeoutMs = 12000 }) {
  const finalPrompt = addContext(prompt, toolContext, attachments);
  const history = normalizeMessages(messages, '');
  const content = [{ type: 'text', text: finalPrompt }, ...imagePartsForOpenAI(attachments)];
  const system = [BASE_SYSTEM, systemContext].filter(Boolean).join('\n\n');
  const requestMessages = [
    { role: 'system', content: system },
    ...history,
    { role: 'user', content: content.length === 1 ? finalPrompt : content },
  ];
  const data = await fetchJson(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ model, messages: requestMessages }),
  }, timeoutMs);
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw Object.assign(new Error('Provider returned no text response.'), { statusCode: 502 });
  return { text, model: data.model || model, usage: data.usage || null };
}

async function callOpenRouter(args) {
  return openAICompatible({
    ...args,
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: runtimeSecret(args.runtimeSecrets,'OPENROUTER_API_KEY'),
    model: runtimeModel(args,'openrouter'),
    headers: { 'HTTP-Referer': process.env.URL || 'https://aethexflow.online', 'X-Title': 'Aethex Flow AI' },
    timeoutMs: providerTimeout(args, 8000),
  });
}

function openAIFileParts(attachments = []) {
  const out = [];
  for (const a of attachments.slice(0, 5)) {
    if (/^image\//.test(a.type || '') && /^data:image\//.test(a.data || '')) {
      out.push({ type: 'input_image', image_url: a.data, detail: 'auto' });
      continue;
    }
    if (typeof a.data === 'string' && /^data:[^;]+;base64,/.test(a.data) && a.name) {
      const item = { type: 'input_file', filename: String(a.name).slice(0, 180), file_data: a.data };
      if (/pdf/i.test(a.type || '') || /\.pdf$/i.test(a.name || '')) item.detail = 'auto';
      out.push(item);
    }
  }
  return out;
}

function responseText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of Array.isArray(data?.output) ? data.output : []) {
    for (const c of Array.isArray(item?.content) ? item.content : []) {
      if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') parts.push(c.text);
    }
  }
  return parts.join('\n').trim();
}

function responseSources(data) {
  const unique = new Map();
  for (const item of Array.isArray(data?.output) ? data.output : []) {
    for (const c of Array.isArray(item?.content) ? item.content : []) {
      for (const a of Array.isArray(c?.annotations) ? c.annotations : []) {
        const url = String(a?.url || a?.url_citation?.url || '').trim();
        if (!/^https?:\/\//i.test(url) || unique.has(url)) continue;
        const title = String(a?.title || a?.url_citation?.title || url).trim().slice(0, 240);
        unique.set(url, { title, url });
      }
    }
  }
  return [...unique.values()].slice(0, 10).map((x, i) => ({ n: i + 1, ...x, snippet: '' }));
}

function appendSourceLinks(text, sources) {
  if (!sources?.length) return text;
  const links = sources.map(s => `- [${String(s.title || s.url).replace(/[\[\]]/g, '')}](${s.url})`).join('\n');
  return `${String(text || '').trim()}\n\n### Sources\n${links}`.trim();
}

async function callOpenAI(args) {
  const model = runtimeModel(args,'openai');
  const finalPrompt = addContext(args.prompt, args.toolContext, args.attachments);
  const history = normalizeMessages(args.messages, '');
  const system = [BASE_SYSTEM, args.systemContext].filter(Boolean).join('\n\n');
  const content = [{ type: 'input_text', text: finalPrompt }, ...openAIFileParts(args.attachments)];
  const input = [...history.map(m => ({ role: m.role, content: m.content })), { role: 'user', content }];
  const effort = args.effort === 'high' ? 'high' : args.effort === 'medium' ? 'medium' : 'low';
  const payload = { model, instructions: system, input, store: false }; // Does not override provider abuse-monitoring retention.
  if (/^gpt-(?:5\.6|6)/i.test(model)) payload.reasoning = { effort };
  if (args.webSearch) {
    payload.tools = [{ type: 'web_search', search_context_size: effort === 'high' ? 'high' : 'medium' }];
    payload.tool_choice = args.webSearchRequired ? 'required' : 'auto';
  }
  const data = await fetchJson('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { authorization: `Bearer ${runtimeSecret(args.runtimeSecrets,'OPENAI_API_KEY')}`, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  }, providerTimeout(args, 50000));
  const rawText = responseText(data);
  if (!rawText) throw Object.assign(new Error('OpenAI returned no text response.'), { statusCode: 502 });
  const sources = responseSources(data);
  const text = args.webSearch ? appendSourceLinks(rawText, sources) : rawText;
  return { text, model: data.model || model, usage: data.usage || null, sources };
}

async function callCustom(args) {
  return openAICompatible({
    ...args,
    baseUrl: args.customBaseUrl || process.env.CUSTOM_AI_BASE_URL,
    apiKey: runtimeSecret(args.runtimeSecrets,'CUSTOM_AI_API_KEY'),
    model: runtimeModel(args,'custom'),
    timeoutMs: providerTimeout(args, 9000),
  });
}

async function callHuggingFace(args) {
  return openAICompatible({
    ...args,
    baseUrl: 'https://router.huggingface.co/v1',
    apiKey: runtimeSecret(args.runtimeSecrets,'HUGGINGFACE_API_KEY'),
    model: runtimeModel(args,'huggingface'),
    timeoutMs: providerTimeout(args, 9000),
  });
}

function splitDataUrl(dataUrl = '') {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  return match ? { mediaType: match[1], data: match[2] } : null;
}

async function callAnthropic(args) {
  const { messages, prompt, attachments, toolContext, systemContext, providerTimeoutMs } = args;
  const finalPrompt = addContext(prompt, toolContext, attachments);
  const history = normalizeMessages(messages, '');
  const imageBlocks = attachments.filter(a => /^image\//.test(a.type || '')).slice(0, 3).map(a => {
    const parsed = splitDataUrl(a.data);
    return parsed ? { type: 'image', source: { type: 'base64', media_type: parsed.mediaType, data: parsed.data } } : null;
  }).filter(Boolean);
  const data = await fetchJson('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': runtimeSecret(args.runtimeSecrets,'ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: runtimeModel(args,'anthropic'),
      max_tokens: 1600,
      system: [BASE_SYSTEM, systemContext].filter(Boolean).join('\n\n'),
      messages: [
        ...history.map(m => ({ role: m.role, content: m.content })),
        { role: 'user', content: [...imageBlocks, { type: 'text', text: finalPrompt }] },
      ],
    }),
  }, providerTimeout({providerTimeoutMs}, 10000));
  const text = (data.content || []).filter(x => x.type === 'text').map(x => x.text).join('\n').trim();
  if (!text) throw Object.assign(new Error('Anthropic returned no text response.'), { statusCode: 502 });
  return { text, model: data.model || runtimeModel(args,'anthropic'), usage: data.usage || null };
}

async function callGemini(args) {
  const { messages, prompt, attachments, toolContext, systemContext, providerTimeoutMs } = args;
  const model = runtimeModel(args,'gemini');
  const finalPrompt = addContext(prompt, toolContext, attachments);
  const history = normalizeMessages(messages, '');
  const imageParts = attachments.filter(a => /^image\//.test(a.type || '')).slice(0, 3).map(a => {
    const parsed = splitDataUrl(a.data);
    return parsed ? { inlineData: { mimeType: parsed.mediaType, data: parsed.data } } : null;
  }).filter(Boolean);
  const contents = history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  contents.push({ role: 'user', parts: [{ text: finalPrompt }, ...imageParts] });
  const data = await fetchJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': runtimeSecret(args.runtimeSecrets,'GEMINI_API_KEY'), 'content-type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: [BASE_SYSTEM, systemContext].filter(Boolean).join('\n\n') }] }, contents }),
  }, providerTimeout({providerTimeoutMs}, 8000));
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n').trim();
  if (!text) throw Object.assign(new Error('Gemini returned no text response.'), { statusCode: 502 });
  return { text, model, usage: data.usageMetadata || null };
}

async function runProvider(provider, args) {
  if (provider === 'openrouter') return callOpenRouter(args);
  if (provider === 'openai') return callOpenAI(args);
  if (provider === 'gemini') return callGemini(args);
  if (provider === 'anthropic') return callAnthropic(args);
  if (provider === 'huggingface') return callHuggingFace(args);
  if (provider === 'custom') return callCustom(args);
  throw Object.assign(new Error('No AI provider configured. Add an API key in Netlify environment variables.'), { statusCode: 503 });
}

module.exports = { BASE_SYSTEM, DEFAULT_MODELS, availableProviders, providerCandidates, publicProviderCandidates, adaptiveProviderCandidates, selectProvider, runProvider };
