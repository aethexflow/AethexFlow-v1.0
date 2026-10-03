import{existsSync,readFileSync}from'node:fs';import{spawnSync}from'node:child_process';
const checks=[];const rec=(name,ok,detail='')=>{checks.push({name,ok});console.log(`${ok?'PASS':'FAIL'}  ${name}${detail?' - '+detail:''}`)};
const run=(cmd,args)=>spawnSync(cmd,args,{encoding:'utf8',shell:process.platform==='win32'});
const worker='cloudflare/pages-worker.mjs',build='scripts/build-cloudflare.mjs';
rec('Cloudflare worker exists',existsSync(worker));
rec('Cloudflare build script exists',existsSync(build));
if(existsSync(worker)){const s=readFileSync(worker,'utf8');rec('Worker serves ASSETS',s.includes('env.ASSETS.fetch'));rec('Worker has native account adapter',s.includes("p==='/api/account-auth'"));rec('Worker has native memory adapter',s.includes("p==='/api/memory'"));rec('Worker has native automation adapter',s.includes("/api/automation/jobs"));rec('Worker has native team adapter',s.includes("p.startsWith('/api/team/')"));rec('Worker has private tool links adapter',s.includes("p==='/api/user/tool-links'"));rec('Worker protects owner/team pages',s.includes('privateRouteKind')&&s.includes('serveProtectedPage'));rec('Worker has native tools adapter',s.includes("p.startsWith('/api/tools/')"));rec('No legacy API-origin dependency',!s.includes('AETHEX_NETLIFY_API_ORIGIN'));rec('No process.env in Worker',!s.includes('process.env'));const n=run('node',['--check',worker]);rec('Worker syntax',n.status===0,(n.stderr||'').trim());}
if(existsSync(build)){const s=readFileSync(build,'utf8');rec('Cloudflare build declares native backend',s.includes("backend:'Cloudflare Worker + Supabase Auth/PostgREST'"));}
const uiFiles=['modern/src/app.ts','modern/src/render.ts','modern/src/memory.ts','modern/src/owner.ts','modern/src/team-panel.ts'];
for(const p of uiFiles){if(!existsSync(p)){rec(`${p} exists`,false);continue}const s=readFileSync(p,'utf8');rec(`${p} has no legacy hosting copy`,!/Netlify/i.test(s));}
const t=run('node',['vendor/typescript/bin/tsc','-p','tsconfig.modern.json','--noEmit']);rec('TypeScript check',t.status===0,(t.stdout+t.stderr).trim().split('\n').slice(-8).join(' | '));
const failed=checks.filter(x=>!x.ok);console.log(`\nCloudflare QA: ${checks.length-failed.length} passed, ${failed.length} failed`);process.exit(failed.length?1:0);
