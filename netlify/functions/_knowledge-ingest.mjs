import crypto from 'node:crypto';

// Deliberately small first milestone: plain UTF-8 text only. PDF remains blocked
// until a reviewed parser and page-level citation contract are available.
export const MAX_TEXT_BYTES = 1024 * 1024;
export const CHUNK_SIZE = 1200;
const TOKEN = /[\p{L}\p{N}]{2,}/gu;

const fail = (message, statusCode = 400) =>
  Object.assign(new Error(message), { statusCode });

function normalizedText(buffer) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw fail('TXT source must be valid UTF-8.');
  }
  if (text.includes('\u0000')) throw fail('TXT source contains an invalid NUL character.');
  return text.replace(/\r\n?/g, '\n').normalize('NFC').trim();
}

export function validateTextSource({ filename = '', mimeType = '', size, buffer }) {
  const name = String(filename).trim();
  const type = String(mimeType).split(';', 1)[0].trim().toLowerCase();
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  const declaredSize = Number.isFinite(Number(size)) ? Number(size) : bytes.byteLength;
  if (/\.pdf$/i.test(name) || type === 'application/pdf') {
    throw fail('PDF ingestion is explicitly blocked until a reviewed parser is available.');
  }
  if (!/\.txt$/i.test(name) || (type && type !== 'text/plain')) {
    throw fail('Only approved UTF-8 TXT sources are supported.');
  }
  if (declaredSize !== bytes.byteLength) throw fail('Declared source size does not match the upload.');
  if (bytes.byteLength === 0) throw fail('TXT source is empty.');
  if (bytes.byteLength > MAX_TEXT_BYTES) throw fail(`TXT source exceeds the ${MAX_TEXT_BYTES}-byte limit.`, 413);
  const text = normalizedText(bytes);
  if (!text) throw fail('TXT source has no usable text.');
  return {
    filename: name,
    mimeType: 'text/plain',
    byteSize: bytes.byteLength,
    sourceHash: crypto.createHash('sha256').update(bytes).digest('hex'),
    text
  };
}

function splitChunks(text) {
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf(' ', end));
      if (boundary > start + Math.floor(CHUNK_SIZE * 0.6)) end = boundary;
    }
    const content = text.slice(start, end).trim();
    const contentStart = text.indexOf(content, start);
    const contentEnd = contentStart + content.length;
    if (content) chunks.push({ content, startChar: contentStart, endChar: contentEnd });
    start = end;
    while (start < text.length && /\s/.test(text[start])) start++;
  }
  return chunks;
}

export function ingestTextSource(input, { scope = 'user', ownerId = '', projectId = '' } = {}) {
  if (!['user', 'core'].includes(scope)) throw fail('Knowledge scope is invalid.');
  if (scope === 'user' && !String(ownerId).trim()) throw fail('User knowledge requires an owner ID.');
  if (scope === 'core' && ownerId) throw fail('Core knowledge cannot have a user owner.');
  const source = validateTextSource(input);
  const chunks = splitChunks(source.text).map((chunk, chunkIndex) => ({
    id: crypto.createHash('sha256')
      .update(`${source.sourceHash}:${chunkIndex}:${chunk.startChar}:${chunk.endChar}`)
      .digest('hex'),
    status: 'candidate',
    scope,
    ownerId: scope === 'user' ? String(ownerId) : null,
    projectId: String(projectId || ''),
    content: chunk.content,
    citation: {
      sourceHash: source.sourceHash,
      filename: source.filename,
      mimeType: source.mimeType,
      chunkIndex,
      startChar: chunk.startChar,
      endChar: chunk.endChar
    }
  }));
  return {
    id: `doc-${source.sourceHash.slice(0, 24)}`,
    status: 'candidate',
    scope,
    ownerId: scope === 'user' ? String(ownerId) : null,
    projectId: String(projectId || ''),
    filename: source.filename,
    mimeType: source.mimeType,
    byteSize: source.byteSize,
    sourceHash: source.sourceHash,
    chunks
  };
}

export function retrieveKnowledgeChunks(documents, query, { scope, ownerId = '', projectId = '', limit = 5 } = {}) {
  const terms = new Set((String(query).toLocaleLowerCase().match(TOKEN) || []));
  if (!terms.size) return [];
  return documents
    .filter(doc => doc.status === 'trusted' && doc.scope === scope)
    .filter(doc => doc.scope === 'core' || doc.ownerId === String(ownerId))
    .filter(doc => !projectId || doc.projectId === String(projectId))
    .flatMap(doc => doc.chunks.map(chunk => ({
      chunk,
      score: [...new Set(chunk.content.toLocaleLowerCase().match(TOKEN) || [])]
        .filter(term => terms.has(term)).length
    })))
    .filter(result => result.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
    .slice(0, Math.max(1, Math.min(20, Number(limit) || 5)))
    .map(({ chunk, score }) => ({ ...chunk, score }));
}

export { fail };
