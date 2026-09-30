import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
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

const source = files('modern/src', '.ts');
const compiled = files('.modern-build', '.js');
if (!source.length || !compiled.length) throw new Error('Modern source or fresh compiled output is missing.');
const manifest = {
  schema: 'aethexflow.typescript-compile.v2',
  sourceHash: digest(source),
  compiledHash: digest(compiled),
  sourceFiles: source.length,
  compiledFiles: compiled.length
};
writeFileSync('MODERN-COMPILE-MANIFEST.json', JSON.stringify(manifest, null, 2) + '\n');
console.log('Wrote fresh compile manifest', manifest.sourceHash.slice(0, 12));
