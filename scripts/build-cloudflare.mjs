import {copyFileSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
if(!existsSync('dist/index.html')||!existsSync('cloudflare/pages-worker.mjs'))throw Error('Run npm run build first.');
const worker=readFileSync('cloudflare/pages-worker.mjs','utf8');
if(!worker.includes('env.ASSETS.fetch')||worker.includes('process.env'))throw Error('Cloudflare Worker source contract failed.');
copyFileSync('cloudflare/pages-worker.mjs','dist/_worker.js');
// Cloudflare advanced mode owns the SPA routing and API adapter.
const info={release:'phase1-cloudflare-native',hosting:'Cloudflare Pages advanced-mode',authAndData:'Supabase Auth + RLS',ai:'Cloudflare Workers AI binding when configured',standaloneBackend:true,productionVerified:false};
writeFileSync('dist/cloudflare-gateway.json',JSON.stringify(info,null,2));
console.log('Cloudflare Pages advanced-mode dist/_worker.js created with native Supabase/API adapters.');
