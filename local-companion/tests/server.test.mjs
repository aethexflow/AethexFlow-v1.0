import test,{before,after} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import http from 'node:http';
const base='http://127.0.0.1:47800';let child,fixture='',seed=null;
const wait=async()=>{for(let i=0;i<70;i++){try{const r=await fetch(base+'/api/status');if(r.ok)return}catch{}await new Promise(r=>setTimeout(r,120))}throw new Error('Mini server did not start')};
const post=async(uri,data,headers={})=>fetch(base+uri,{method:'POST',headers:{origin:base,'content-type':'application/json',...headers},body:JSON.stringify(data)});
before(async()=>{fixture=path.join(process.cwd(),'data');fs.mkdirSync(fixture,{recursive:true});for(const f of ['documents.json','skills.json']){const p=path.join(fixture,f);if(fs.existsSync(p)){seed??={};seed[f]=fs.readFileSync(p)}}child=spawn(process.execPath,['server.mjs'],{cwd:process.cwd(),stdio:'ignore'});await wait()});
after(()=>{child?.kill('SIGTERM');for(const f of ['documents.json','skills.json']){const p=path.join(fixture,f);if(seed?.[f])fs.writeFileSync(p,seed[f]);else fs.rmSync(p,{force:true})}});
test('serves a real local UI and health',async()=>{const r=await fetch(base);assert.equal(r.status,200);assert.match(await r.text(),/AethexFlow AI Mini/);const s=await(await fetch(base+'/api/status')).json();assert.equal(s.commandModel,'trained-and-bundled')});
test('the server rejects foreign origins and host overrides',async()=>{assert.equal((await post('/api/interpret',{text:'go back'},{origin:'https://evil.example'})).status,403);assert.equal(await new Promise((resolve,reject)=>{const r=http.request(base+'/api/status',{headers:{Host:'evil.example'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});r.on('error',reject);r.end()}),403)});
test('API parses Urdu navigation without executing',async()=>{const r=await post('/api/interpret',{text:'یوٹیوب کھولو'});const v=await r.json();assert.equal(v.type,'navigate');assert.equal(v.args.url,'https://www.youtube.com');assert.equal(v.kind,'command')});
test('owner docs remain local and searchable with dedup',async()=>{let r=await post('/api/docs',{name:'steps.md',text:'Netlify production deploy needs preflight checks and a real live auth verification.'});assert.equal(r.status,201);let j=await r.json();assert.equal(j.ok,true);r=await post('/api/docs',{name:'steps.md',text:'Netlify production deploy needs preflight checks and a real live auth verification.'});assert.equal((await r.json()).duplicate,true);r=await fetch(base+'/api/docs/search?q=Netlify');j=await r.json();assert.equal(j.results[0].source,'steps.md');assert.ok(!JSON.stringify(await(await fetch(base+'/api/docs')).json()).includes('production deploy needs'))});
test('recipe-only catalog never advertises execution',async()=>{const j=await(await fetch(base+'/api/recipes?q=youtube metadata')).json();assert.equal(j.readiness,'DOCUMENTATION_ONLY');assert.ok(j.results.length);assert.ok(j.results.every(r=>r.readiness==='REFERENCE_ONLY'))});
test('memory is candidate-only until operator approval',async()=>{const missing=await post('/api/lesson/propose',{task:'Post a video',steps:['Click post']});assert.equal(missing.status,400);const secret=await post('/api/lesson/propose',{task:'Save secret',steps:['use api_key=abcdefghi'],evidence:'observed stable result'});assert.equal(secret.status,400);let r=await post('/api/lesson/propose',{task:'Navigate to example',steps:['Open approved site','Read back URL'],evidence:'Observed local Chromium snapshot at https://example.com'});assert.equal(r.status,201);const {id}=await r.json();let ls=await(await fetch(base+'/api/lessons')).json();assert.equal(ls.lessons.find(x=>x.id===id).status,'candidate');r=await post('/api/lesson/decision',{id,decision:'approve'});assert.equal((await r.json()).status,'approved');r=await post('/api/lesson/decision',{id,decision:'approve'});assert.equal(r.status,400)});
test('unsupported PDF is rejected, not claimed to be read',async()=>{const r=await post('/api/docs',{name:'source.pdf',text:'Not a parsed PDF'});assert.equal(r.status,400)});
test('research library is exposed in local API with separate catalog and imported text status',async()=>{
 const catalog=await(await fetch(base+'/api/research/catalog')).json();assert.equal(catalog.paperCount,27);
 let r=await fetch(base+'/api/research/search?q='+encodeURIComponent('کربلا'));assert.equal(r.status,200);
 let data=await r.json();assert.equal(data.catalogResults[0].id,'5-b');
 assert.equal(data.catalogResults[0].content_status,'CATALOG_ONLY_UNTIL_PDF_IMPORTED');
 assert.equal(data.textResults.length,0);
 assert.match(data.notice,/metadata|import/i);
});
test('research imported text is distinguishable from title metadata and gives exact page attribution',async()=>{
 const file=path.join(fixture,'documents.json');const old=fs.existsSync(file)?fs.readFileSync(file):null;
 try{
  const docs=old?JSON.parse(old):[];docs.push({name:'5-b_urdu.pdf',hash:'sample-pdf-test-hash',text:'UniqueResearchEvidence Karbala testing page excerpt.',sourceKind:'ahlesunnat-paper',paperId:'5-b',page:3,sourceUrl:'https://www.ahlesunnatpak.com/download/research-papers/7'});
  fs.writeFileSync(file,JSON.stringify(docs));
  const d=await(await fetch(base+'/api/research/search?q=UniqueResearchEvidence')).json();
  assert.equal(d.catalogResults.length,0);assert.equal(d.textResults.length,1);
  assert.equal(d.textResults[0].page,3);assert.equal(d.textResults[0].paperId,'5-b');
  assert.equal(d.textResults[0].sourceKind,'ahlesunnat-paper');
 }finally{if(old)fs.writeFileSync(file,old);else fs.rmSync(file,{force:true})}
});

test('deterministic calculator API returns result and basis',async()=>{const r=await post('/api/calculate',{expression:'25% of 480'});assert.equal(r.status,200);const j=await r.json();assert.equal(j.value,120);assert.match(j.basis,/deterministic/i)});
