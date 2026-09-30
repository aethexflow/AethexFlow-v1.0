const MAX_SOURCES = 6;

function clean(value, max = 1400) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function independentSources(results = []) {
  const seen = new Set(), sources = [];
  for (const row of Array.isArray(results) ? results : []) {
    try {
      const url = new URL(String(row.url || ''));
      if (url.protocol !== 'https:') continue;
      const host = url.hostname.toLowerCase().replace(/^www\./, '');
      if (!host || seen.has(host)) continue;
      seen.add(host);
      sources.push({ title: clean(row.title, 240), url: url.href.slice(0, 800), snippet: clean(row.snippet) });
    } catch {}
    if (sources.length >= MAX_SOURCES) break;
  }
  return sources;
}

export function webEvidenceText(query, results, researchedAt = new Date().toISOString()) {
  const sources = independentSources(results);
  if (sources.length < 2) return null;
  const lines = [
    'AethexFlow web research evidence candidate',
    `Query: ${clean(query, 400)}`,
    `Researched at: ${researchedAt}`,
    'Status: CANDIDATE — retrieved snippets are evidence, not automatic truth. Review before approval.',
    '',
    ...sources.flatMap((s, i) => [`[${i + 1}] ${s.title || s.url}`, `URL: ${s.url}`, `Retrieved snippet: ${s.snippet || '(none)'}`, ''])
  ];
  return { text: lines.join('\n').trim(), sources };
}

export async function saveWebLearningCandidate({ actor, query, results, projectId = '' }) {
  const evidence = webEvidenceText(query, results);
  if (!evidence) return { status: 'skipped', reason: 'fewer-than-two-independent-sources' };
  const { ingest } = await import('./_knowledge-core.mjs');
  const filename = `web-research-${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}.txt`;
  const buffer = Buffer.from(evidence.text, 'utf8');
  const saved = await ingest(actor, { filename, mimeType: 'text/plain', size: buffer.byteLength, buffer }, projectId);
  return { status: 'candidate', documentId: saved.document.id, sourceCount: evidence.sources.length, duplicate: saved.duplicate };
}
