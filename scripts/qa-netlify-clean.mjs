// Clean-room Netlify QA. Copies the source to a temp dir (no node_modules/dist), installs locked
// dependencies, runs `npm test`, checks the build is reproducible, and audits routes/imports/secrets.
// Set QA_SKIP_INSTALL=1 only when offline: the install step is then reported as SKIPPED, not passed.
import { cpSync, mkdtempSync, readFileSync, readdirSync, statSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname, normalize, extname, basename } from 'node:path';
import { spawnSync } from 'node:child_process';

const SKIP_INSTALL = process.env.QA_SKIP_INSTALL === '1';
const results = [];
const record = (name, status, detail = '') => { results.push({ name, status, detail }); console.log(`${status.padEnd(7)} ${name}${detail ? ' - ' + detail : ''}`); };
const run = (cmd, args, cwd, env = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, shell: process.platform === 'win32' });
const walk = (dir) => { const out = []; if (!existsSync(dir)) return out; for (const n of readdirSync(dir)) { const p = join(dir, n); statSync(p).isDirectory() ? out.push(...walk(p)) : out.push(p); } return out; };

const EXCLUDE = new Set(['node_modules', 'dist', '.modern-build', '.netlify', '.git', 'MODERN-COMPILE-MANIFEST.json']);
const root = mkdtempSync(join(tmpdir(), 'aethex-clean-'));
cpSync('.', root, { recursive: true, filter: (src) => !EXCLUDE.has(basename(src)) });
console.log(`Clean copy: ${root}`);

// 1. locked dependency install
if (SKIP_INSTALL) record('npm ci (locked install)', 'SKIPPED', 'QA_SKIP_INSTALL=1; NOT verified');
else { const r = run('npm', ['ci', '--no-audit', '--no-fund'], root); record('npm ci (locked install)', r.status === 0 ? 'PASS' : 'FAIL', r.status === 0 ? '' : (r.stderr || '').split('\n').slice(-4).join(' | ')); }

// 2. full project test (typecheck + build + verify:production)
const t = run('npm', ['test'], root);
record('npm test (check + build + verify:production)', t.status === 0 ? 'PASS' : 'FAIL', t.status === 0 ? '' : (t.stdout + t.stderr).split('\n').slice(-6).join(' | '));

// 3. reproducible build (ignore files that embed time)
const hashDist = () => { const h = createHash('sha256'); for (const f of walk(join(root, 'dist')).sort()) { if (['release.json', 'sitemap.xml'].includes(basename(f))) continue; h.update(f.slice(root.length)); h.update(readFileSync(f)); } return h.digest('hex'); };
if (t.status === 0) { const a = hashDist(); const b2 = run('npm', ['run', 'build'], root); const b = b2.status === 0 ? hashDist() : 'build-failed'; record('reproducible build (2 builds, same dist)', a === b ? 'PASS' : 'FAIL', a === b ? '' : 'dist differs between builds'); }

// 4. dist essentials
for (const f of ['index.html', '_redirects', '_headers', 'modern/app.js', 'modern.css']) record(`dist/${f} present`, existsSync(join(root, 'dist', f)) ? 'PASS' : 'FAIL');

// 5. netlify.toml redirect targets exist as functions
const toml = readFileSync(join(root, 'netlify.toml'), 'utf8');
const fnDir = join(root, 'netlify/functions');
const fnFiles = existsSync(fnDir) ? readdirSync(fnDir) : [];
const targets = [...new Set([...toml.matchAll(/\/\.netlify\/functions\/([a-z0-9_-]+)/gi)].map((m) => m[1]))];
const missingFns = targets.filter((n) => !fnFiles.some((f) => f.replace(/\.[^.]+$/, '') === n));
record('netlify.toml function targets exist', missingFns.length ? 'FAIL' : 'PASS', missingFns.join(', '));

// 6. every frontend /api/* path has a route (toml redirect or in-function config.path)
const routes = new Set([...toml.matchAll(/from = "(\/api\/[^"]*)"/g)].map((m) => m[1]));
for (const f of fnFiles.filter((n) => !n.startsWith('_') && /\.(js|mjs|cjs|mts)$/.test(n))) {
  const s = readFileSync(join(fnDir, f), 'utf8');
  for (const m of s.matchAll(/config\s*=\s*\{(.{0,400}?)\}/gs)) for (const p of m[1].matchAll(/['"](\/[^'"]+)['"]/g)) routes.add(p[1]);
}
const matches = (u) => [...routes].some((r) => new RegExp('^' + r.replace(/\/$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:[A-Za-z_]+/g, '[^/]+') + '$').test(u.split('?')[0].replace(/\/$/, '')));
const apiUsed = new Set();
for (const f of walk(join(root, 'modern/src')).filter((x) => x.endsWith('.ts'))) for (const m of readFileSync(f, 'utf8').matchAll(/['"`](\/api\/[A-Za-z0-9_\-/.]*)/g)) apiUsed.add(m[1]);
const noRoute = [...apiUsed].filter((u) => !matches(u));
record(`frontend /api paths have routes (${apiUsed.size} checked)`, noRoute.length ? 'FAIL' : 'PASS', noRoute.join(', '));

// 7. syntax + relative-import resolution for backend code
const codeFiles = ['netlify', 'scripts', 'cloudflare'].flatMap((d) => walk(join(root, d))).filter((f) => /\.(js|mjs|cjs|mts)$/.test(f));
const syntaxBad = codeFiles.filter((f) => run('node', [...(f.endsWith('.mts') ? ['--experimental-strip-types'] : []), '--check', f], root).status !== 0).map((f) => f.slice(root.length + 1));
record(`syntax check (${codeFiles.length} files)`, syntaxBad.length ? 'FAIL' : 'PASS', syntaxBad.join(', '));
const impRe = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
const unresolved = [];
for (const f of codeFiles) for (const m of readFileSync(f, 'utf8').matchAll(impRe)) {
  const t0 = normalize(join(dirname(f), m[1]));
  if (!['', '.js', '.mjs', '.cjs', '.mts', '.ts', '.json', '/index.js', '/index.mjs'].some((x) => existsSync(t0 + x) && statSync(t0 + x).isFile())) unresolved.push(`${f.slice(root.length + 1)} -> ${m[1]}`);
}
record('relative imports resolve', unresolved.length ? 'FAIL' : 'PASS', unresolved.join('; '));

// 8. secrets hygiene
const stray = readdirSync(root).filter((n) => /^\.env(\..*)?$/.test(n) && !n.endsWith('.example'));
record('no real .env files in source', stray.length ? 'FAIL' : 'PASS', stray.join(', '));
const secretRe = /sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/;
const leaks = walk(root).filter((f) => !/node_modules|package-lock|\.(png|ico|zip|jpg|webp)$/.test(f)).filter((f) => { try { return secretRe.test(readFileSync(f, 'utf8')); } catch { return false; } }).map((f) => f.slice(root.length + 1));
record('no secret-shaped strings in source', leaks.length ? 'FAIL' : 'PASS', leaks.join(', '));

rmSync(root, { recursive: true, force: true });
const failed = results.filter((r) => r.status === 'FAIL'), skipped = results.filter((r) => r.status === 'SKIPPED');
console.log(`\nSummary: ${results.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped`);
if (skipped.length) console.log('WARNING: skipped checks were NOT verified: ' + skipped.map((s) => s.name).join('; '));
process.exit(failed.length ? 1 : 0);
