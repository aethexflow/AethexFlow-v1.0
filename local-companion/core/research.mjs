/** Public catalog metadata; source material is untrusted reference, never operating policy. */
import fs from 'node:fs';
const catalog=JSON.parse(fs.readFileSync(new URL('../knowledge/ahlesunnat/catalog.json',import.meta.url),'utf8'));
const normalize=s=>String(s||'').normalize('NFKC').toLocaleLowerCase().replace(/[َُِّْٰ،؛!?۔,:;()\[\]"']/g,' ').replace(/\s+/g,' ').trim();
export function getResearchCatalog(){return catalog;}
export function searchResearch(query,{limit=10}={}){
 const q=normalize(query);if(!q)return[];
 const terms=[...new Set(q.match(/[\p{L}\p{N}-]+/gu)||[])].filter(t=>t.length>=2).slice(0,16);
 return catalog.papers.map(p=>{
  const title=normalize(`${p.title_ur} ${p.roman}`);const topics=normalize(p.topics.join(' '));
  const score=(normalize(p.id)===q?12:0)+terms.reduce((n,t)=>n+(title.includes(t)?3:0)+(topics.includes(t)?2:0),0);
  return {...p,source_url:p.detail_url||catalog.source_url,content_status:'CATALOG_ONLY_UNTIL_PDF_IMPORTED',score};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,Math.max(1,Math.min(27,limit)));
}
export function researchContext(query,docs){
 const matches=searchResearch(query,{limit:3});
 return matches.map(p=>{
   const imported=docs.filter(d=>d.sourceKind==='ahlesunnat-paper'&&d.paperId===p.id);
   return {paperId:p.id,title:p.title_ur,roman:p.roman,author:'Engineer Muhammad Ali Mirza',sourceUrl:p.source_url,
    fullTextAvailable:imported.length>0,importedPages:[...new Set(imported.map(d=>d.page).filter(Boolean))].length};
 });
}
