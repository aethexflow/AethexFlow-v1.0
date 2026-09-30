const crypto = require('crypto');
const { json, methodGuard } = require('./ai-lib/http');
const staticCatalog = require('../../site/data/ai-tools.json');

const FORBIDDEN = [/aethexflow\s*player/i, /voice\s*cloning\s*pipeline/i, /progressive\s*dubbing\s*engine/i, /can.my.pc.run.it/i];
const PUBLIC_STATUSES = new Set(['live', 'beta']);
const APPROVED_PUBLIC_IDS = new Set(['youtube-channel-audit','website-health-check','shorts-creator','dubbing-studio','rights-safe-audio-studio']);

function asArray(v) { return Array.isArray(v) ? v : []; }
function slug(v) { return String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); }
function safeText(v, max = 500) { return String(v || '').replace(/[<>]/g, '').trim().slice(0, max); }
function safeRoute(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//') && !/ownerco|admin/i.test(s)) return s.slice(0, 160);
  if (/^https:\/\//i.test(s)) return s.slice(0, 240);
  return '';
}
function verifiedCheckoutConfiguration() {
  if (String(process.env.AETHEX_ENABLE_PAID_TOOLS||'').trim() !== 'true') return '';
  const raw = String(process.env.AETHEX_SINGLE_TOOL_CHECKOUT_URL || process.env.AETHEX_AUDIT_CHECKOUT_URL || staticCatalog.purchase?.singleTool?.checkoutUrl || staticCatalog.purchase?.audit?.checkoutUrl || staticCatalog.purchase?.toolsCreator?.checkoutUrl || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && url.hostname === 'aethexflow.lemonsqueezy.com' &&
        !url.username && !url.password && /^\/checkout\/buy\/[0-9a-f-]{36}$/i.test(url.pathname)) return url.href;
  } catch (_) {}
  return '';
}
function isForbiddenTool(tool) {
  const text = `${tool.id || ''} ${tool.title || tool.name || ''} ${tool.description || ''}`;
  return FORBIDDEN.some(rx => rx.test(text));
}
function sanitizeTool(raw) {
  const id = slug(raw.id || raw.slug || raw.title || raw.name);
  if (!id) return null;
  const tool = {
    id,
    title: safeText(raw.title || raw.name || id, 90),
    description: safeText(raw.description || raw.desc || '', 260),
    category: slug(raw.category || 'business') || 'business',
    segment: safeText(raw.segment || '', 12),
    status: slug(raw.status || 'planned') || 'planned',
    route: safeRoute(raw.route || raw.href || ''),
    icon: safeText(raw.icon || raw.title || id, 4) || '•',
    badge: safeText(raw.badge || raw.meta || raw.status || '', 60),
    executionMode: slug(raw.executionMode || raw.execution_mode || 'local_page') || 'local_page',
    privacy: safeText(raw.privacy || 'local-first', 80),
    aiConnectable: raw.aiConnectable !== false,
    enabled: raw.enabled !== false,
    visibility: slug(raw.visibility || 'public') || 'public',
    keywords: asArray(raw.keywords).map(x => safeText(x, 40)).filter(Boolean).slice(0, 20),
  };
  if (isForbiddenTool(tool)) return null;
  return tool;
}
function sanitizeCatalog(raw, source = 'unknown') {
  const base = raw && typeof raw === 'object' ? raw : {};
  const tools = asArray(base.tools).map(sanitizeTool).filter(Boolean).slice(0, 250);
  const seen = new Set();
  const deduped = [];
  for (const t of tools) {
    if (seen.has(t.id)) continue;
    seen.add(t.id); deduped.push(t);
  }
  const categories = asArray(base.categories).map(c => ({ id: slug(c.id || c.label), label: safeText(c.label || c.id, 40) })).filter(c => c.id).slice(0, 30);
  return {
    schemaVersion: 'aethexflow.tools.catalog.v1',
    catalogVersion: safeText(base.catalogVersion || base.version || staticCatalog.catalogVersion || 'dev', 80),
    updateMode: 'evergreen',
    source,
    generatedAt: new Date().toISOString(),
    cacheSeconds: Number(base.cacheSeconds || process.env.TOOLS_REGISTRY_CACHE_SECONDS || 300),
    showPlannedPublic: Boolean(base.showPlannedPublic),
    categories: categories.length ? categories : staticCatalog.categories,
    tools: deduped,
    purchase: staticCatalog.purchase,
    adminUpdate: staticCatalog.adminUpdate,
  };
}
function mergeCatalog(base, override, source) {
  if (!override || !Array.isArray(override.tools)) return base;
  const merged = new Map(base.tools.map(t => [t.id, t]));
  for (const t of sanitizeCatalog(override, source).tools) {
    const prev = merged.get(t.id) || {};
    merged.set(t.id, { ...prev, ...t });
  }
  const cats = override.categories ? sanitizeCatalog(override, source).categories : base.categories;
  return { ...base, source, categories: cats, tools: [...merged.values()] };
}
function publicSurface(catalog, surface = 'website') {
  const tools = catalog.tools.filter(t => APPROVED_PUBLIC_IDS.has(t.id) && t.enabled !== false &&
    t.visibility !== 'private' && PUBLIC_STATUSES.has(t.status)).map(t => {
      const verifiedBaseline = staticCatalog.tools.find(x => x.id === t.id);
      return { ...t, status: verifiedBaseline?.status || 'beta', badge: verifiedBaseline?.badge || 'Beta' };
    });
  return { ...catalog, surface, tools };
}
function etagFor(payload) { return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24); }

exports.handler = async (event) => {
  const guard = methodGuard(event, ['GET']); if (guard) return guard;
  // Aethex-owned static registry only. Remote/env catalog injection is intentionally disabled.
  // Tool definitions are reviewed and shipped with the application, so an external document
  // cannot silently add an executable helper, route, or privacy policy.
  const catalog = sanitizeCatalog(staticCatalog, 'aethex-static-registry');
  const warnings = [];
  const qs = event.queryStringParameters || {};
  const payload = publicSurface(catalog, qs.surface || 'website');
  // Resolve the dedicated paid-audit link from deployment settings, not from
  // a stale static checkout or an untrusted remote registry document.
  { const checkout=verifiedCheckoutConfiguration(); payload.purchase = { ...catalog.purchase, singleTool: { ...(catalog.purchase.singleTool||{}), checkoutUrl: checkout, embedUrl: checkout?`${checkout}?embed=1`:'' }, audit: { ...catalog.purchase.audit, checkoutUrl: checkout, embedUrl: checkout?`${checkout}?embed=1`:'' }, toolsCreator: { ...catalog.purchase.toolsCreator, checkoutUrl: checkout, embedUrl: checkout?`${checkout}?embed=1`:'' } }; }
  payload.ok = true; payload.warnings = warnings;
  const cacheSeconds = Math.max(60, Math.min(3600, Number(payload.cacheSeconds || 300)));
  return json(200, payload, {
    'cache-control': `public, max-age=${cacheSeconds}, stale-while-revalidate=3600`,
    etag: `"${etagFor(payload)}"`,
    'x-aethex-tool-registry': payload.source || 'static-site-data'
  });
};
