import { existsSync, readdirSync, statSync, readFileSync, rmSync } from 'node:fs';
import { join, extname } from 'node:path';
const fail = (msg) => { throw new Error(`Production verification failed: ${msg}`); };
const required = ['dist/index.html','dist/modern/app.js','dist/modern.css','dist/manifest.webmanifest','site/data/ai-tools.json','netlify.toml','netlify/functions/ai.js','netlify/functions/health.mjs','netlify/functions/ai-lib/capabilities.js'];
for (const file of required) if (!existsSync(file)) fail(`missing ${file}`);
for (const dir of ['tests','extras','extensions','services']) if (existsSync(dir)) fail(`archive directory remains: ${dir}`);
rmSync('.modern-build', {recursive:true, force:true});
rmSync('MODERN-COMPILE-MANIFEST.json', {force:true});
if (existsSync('dist/.modern-build')) fail('temporary compiler output leaked into dist');
const html = readFileSync('dist/index.html','utf8');
for (const token of ['id="app"','/modern/app.js','/modern.css']) if (!html.includes(token)) fail(`deploy shell missing ${token}`);
if (readFileSync('dist/modern/app.js','utf8').length < 1000) fail('compiled application bundle is unexpectedly small');
const aiSource = readFileSync('netlify/functions/ai.js','utf8');
for (const token of ['capabilityContext','privacyMode','clientPrivacy']) if (!aiSource.includes(token)) fail(`AI privacy/capability bridge missing ${token}`);
const settingsSource = readFileSync('modern/src/store.ts','utf8');
if (!settingsSource.includes("privacyMode:'strict'")) fail('strict privacy default missing');
function walk(dir) { const out=[]; if (!existsSync(dir)) return out; for (const name of readdirSync(dir)) { const p=join(dir,name), s=statSync(p); if (s.isDirectory()) out.push(...walk(p)); else out.push(p); } return out; }
for (const file of walk('netlify/functions')) { if (['.js','.mjs'].includes(extname(file)) && /<<<<<<<|=======|>>>>>>>/.test(readFileSync(file,'utf8'))) fail(`merge conflict markers in ${file}`); }
console.log(`Production verification PASS: ${walk('netlify/functions').length} serverless files, compiled SPA present, deploy shell present, archive clutter removed.`);
