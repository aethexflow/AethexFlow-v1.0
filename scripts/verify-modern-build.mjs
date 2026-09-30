import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

function files(dir, ext) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) out.push(...files(p, ext));
    else if (!ext || p.endsWith(ext)) out.push(p);
  }
  return out.sort();
}

function digest(paths) {
  const h = createHash('sha256');
  for (const p of paths) {
    h.update(relative('.', p).replaceAll('\\\\', '/'));
    h.update('\0');
    h.update(readFileSync(p));
    h.update('\0');
  }
  return h.digest('hex');
}

if (!existsSync('MODERN-COMPILE-MANIFEST.json')) {
  throw new Error('MODERN-COMPILE-MANIFEST.json missing after compile.');
}
const manifest = JSON.parse(readFileSync('MODERN-COMPILE-MANIFEST.json', 'utf8'));
const source = files('modern/src', '.ts');
const compiled = files('.modern-build', '.js');
if (!source.length) throw new Error('TypeScript source is missing.');
if (!compiled.length) throw new Error('Fresh compiled modern JS is missing.');
const sourceHash = digest(source);
const compiledHash = digest(compiled);
if (sourceHash !== manifest.sourceHash) throw new Error('Fresh TypeScript source hash does not match compile manifest.');
if (compiledHash !== manifest.compiledHash) throw new Error('Fresh compiled JS hash does not match compile manifest.');
if (source.length !== manifest.sourceFiles || compiled.length !== manifest.compiledFiles) {
  throw new Error(`Compile file count mismatch (${source.length}/${compiled.length}).`);
}
console.log(`Fresh TypeScript compile verified (${source.length} source / ${compiled.length} JS files).`);
