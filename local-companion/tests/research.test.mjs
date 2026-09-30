import test from 'node:test';
import assert from 'node:assert/strict';
import {getResearchCatalog,searchResearch,researchContext} from '../core/research.mjs';
import {safeSourceURL,extractDetails,extractPdfLinks} from '../scripts/sync_research.mjs';

test('research catalog contains uniquely identified source-attributed titles, never fabricated PDF text',()=>{
 const c=getResearchCatalog();assert.equal(c.papers.length,27);
 assert.equal(new Set(c.papers.map(p=>p.id)).size,27);
 assert.match(c.catalog_status,/PDF_TEXT_NOT_FETCHED/);
 assert.ok(c.papers.every(p=>p.title_ur&&p.roman&&p.topics.length&&!('text' in p)));
});
test('Urdu, Roman Urdu, English and paper ID research discovery',()=>{
 assert.equal(searchResearch('کربلا')[0].id,'5-b');
 assert.equal(searchResearch('karbala')[0].id,'5-b');
 assert.equal(searchResearch('namaz')[0].topics.includes('namaz'),true);
 assert.equal(searchResearch('20')[0].id,'20');
 assert.deepEqual(searchResearch(''),[]);
});
test('catalog record never implies the complete PDF was indexed',()=>{
 const result=searchResearch('taqdeer')[0];assert.equal(result.content_status,'CATALOG_ONLY_UNTIL_PDF_IMPORTED');
 const ctx=researchContext('karbala',[]);assert.equal(ctx[0].fullTextAvailable,false);assert.equal(ctx[0].importedPages,0);
 const indexed=researchContext('karbala',[{sourceKind:'ahlesunnat-paper',paperId:'5-b',page:4}]);
 assert.equal(indexed[0].fullTextAvailable,true);assert.equal(indexed[0].importedPages,1);
});
test('PDF link discovery refuses insecure and offsite links',()=>{
 assert.throws(()=>safeSourceURL('http://www.ahlesunnatpak.com/research-paper/x'),/unsafe/);
 assert.throws(()=>safeSourceURL('https://evil.example/secret.pdf'),/unsafe/);
 assert.throws(()=>safeSourceURL('https://www.ahlesunnatpak.com.evil.test/sneak.pdf'),/unsafe/);
 const source='https://www.ahlesunnatpak.com/download/research-papers/7';
 const html='<a href="/docs/5-b.pdf">Urdu</a><a href="https://evil.example/secret.pdf">Download</a><a href="/api/download/123" download>Download</a>';
 assert.deepEqual(extractPdfLinks(html,source),['https://www.ahlesunnatpak.com/docs/5-b.pdf','https://www.ahlesunnatpak.com/api/download/123']);
 assert.deepEqual(extractDetails('<a href="/download/research-papers/7">Paper</a><a href="https://evil.example/download/research-papers/99">Bad</a>'),[source]);
});
