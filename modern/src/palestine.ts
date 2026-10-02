const esc=(v:any)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

type Metric={value:string;label:string;note:string};
const ocha:Metric[]=[
  {value:'35',label:'Palestinians reported killed',note:'2–9 Sep 2026 · Gaza MoH figure reported by OCHA'},
  {value:'104',label:'People reported injured',note:'2–9 Sep 2026 · Gaza MoH figure reported by OCHA'},
  {value:'1,358',label:'Reported fatalities since ceasefire announcement',note:'Since 10 Oct 2025 · Gaza MoH figure cited by OCHA'},
  {value:'4,541',label:'Reported injuries since ceasefire announcement',note:'Since 10 Oct 2025 · Gaza MoH figure cited by OCHA'}
];
const alkhidmat:Metric[]=[
  {value:'7,302 tons',label:'Total relief aid delivered',note:'Alkhidmat-reported'},
  {value:'PKR 9.791B',label:'Reported total aid value',note:'Alkhidmat-reported'},
  {value:'73',label:'Relief trucks',note:'Alkhidmat-reported'},
  {value:'444 tons',label:'Essential medicines',note:'Alkhidmat-reported'}
];
function metrics(items:Metric[]){return `<div class="raw-metrics">${items.map(x=>`<article class="raw-metric"><strong>${esc(x.value)}</strong><span>${esc(x.label)}</span><small>${esc(x.note)}</small></article>`).join('')}</div>`}
function tab(id:string,label:string,active=false){return `<button class="pal-tab${active?' active':''}" type="button" data-pal-tab="${id}" aria-selected="${active?'true':'false'}">${label}</button>`}

export function renderPalestine(root:HTMLElement){
 root.innerHTML=`<div class="pal-shell">
  <div class="content-head palestine-head">
   <span class="eyebrow">PALESTINE · EVIDENCE LIBRARY</span>
   <h1>Humanitarian, legal and source record</h1>
   <p>A research library for original reports, humanitarian data, field documentation and international legal proceedings concerning Gaza and the occupied Palestinian territory. Sources remain attributed; claims and court findings are not merged together.</p>
  </div>
  <div class="pal-tabs" role="tablist" aria-label="Palestine evidence library sections">
   ${tab('overview','Overview',true)}${tab('humanitarian','Humanitarian')}${tab('legal','Legal record')}${tab('media','Field media')}${tab('sources','Sources')}
  </div>

  <div class="pal-panel active" data-pal-panel="overview">
   <section class="pal-hero panel"><div><span class="eyebrow">SOURCE-FIRST ARCHIVE</span><h2>Evidence before interpretation</h2><p>This section preserves who reported each figure, allegation or legal position. Humanitarian reports, court filings, court orders and aid-organization records remain separate so the record can be checked against original sources.</p></div><div class="pal-hero-actions"><button class="primary" data-pal-open="legal">Open legal record</button><button class="ghost" data-pal-open="sources">Browse sources</button></div></section>
   <section class="pal-section"><div class="section-title"><div><span class="eyebrow">CURRENT LIBRARY STRUCTURE</span><h2>What is documented here</h2></div></div><div class="card-grid"><article class="card"><h3>Humanitarian impact</h3><p>Attributed casualty, displacement, health, aid and infrastructure reporting from UN and humanitarian sources.</p></article><article class="card"><h3>Genocide Convention case</h3><p>South Africa’s allegations, Israel’s responses, and the International Court of Justice’s orders are documented as distinct legal records.</p></article><article class="card"><h3>Original material</h3><p>Direct links to source reports, court documents, field-response records, photos and videos where available.</p></article></div></section>
  </div>

  <div class="pal-panel" data-pal-panel="humanitarian" hidden>
   <section class="pal-section"><div class="section-title"><div><span class="eyebrow">OCHA · 11 SEP 2026</span><h2>Recent reported impact</h2></div></div>${metrics(ocha)}<p class="source-foot">Source: OCHA Humanitarian Situation Report. Gaza Ministry of Health figures remain labelled as figures attributed by OCHA to that ministry.</p></section>
   <section class="pal-section"><div class="section-title"><div><span class="eyebrow">ALKHIDMAT FOUNDATION PAKISTAN</span><h2>Field-response record</h2></div></div>${metrics(alkhidmat)}<p class="source-foot">These are Alkhidmat Foundation Pakistan’s own reported delivery figures, shown separately from UN humanitarian statistics.</p></section>
  </div>

  <div class="pal-panel" data-pal-panel="legal" hidden>
   <section class="panel source-ledger">
    <span class="eyebrow">INTERNATIONAL COURT OF JUSTICE · CASE 192</span>
    <h2>Application of the Genocide Convention in the Gaza Strip</h2>
    <p>South Africa instituted proceedings against Israel in December 2023 alleging violations of the Genocide Convention in relation to Palestinians in Gaza. Israel contests the genocide allegations and has stated that it is acting in accordance with international law.</p>
    <div class="stack">
     <article class="card"><b>26 January 2024 · Provisional measures</b><p>The ICJ found that at least some of the rights claimed by South Africa under the Genocide Convention were plausible for purposes of provisional protection and ordered provisional measures. A provisional-measures order is not a final judgment on whether genocide occurred.</p><a class="tool-link" target="_blank" rel="noopener" href="https://www.icj-cij.org/sites/default/files/case-related/192/192-20240126-ord-01-00-en.pdf">Read the ICJ order ↗</a></article>
     <article class="card"><b>28 March and 24 May 2024 · Additional measures</b><p>The Court subsequently indicated additional or modified provisional measures as conditions in Gaza changed. This library treats those orders as court records, not as a substitute for a final merits judgment.</p><a class="tool-link" target="_blank" rel="noopener" href="https://www.icj-cij.org/case/192">Open ICJ Case 192 ↗</a></article>
     <article class="card"><b>How AethexFlow labels the issue</b><p>“Genocide” is shown here when quoting or describing allegations, legal submissions, findings by identified bodies, or the Genocide Convention case. The library does not silently convert a party’s allegation into a final court determination.</p></article>
    </div>
   </section>
  </div>

  <div class="pal-panel" data-pal-panel="media" hidden>
   <section class="pal-section"><div class="section-title"><div><span class="eyebrow">FIELD MATERIAL</span><h2>Photos and video records</h2></div><a class="tool-link" target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today">Open Alkhidmat source ↗</a></div>
    <div class="pal-gallery"><figure><img loading="lazy" src="https://alkhidmat.org/backend/images/appeal/impact-detail/17793607406a0ee3e40c04e.png" alt="Alkhidmat medical response vehicles" data-pal-image><figcaption><b>Medical-response vehicles</b><span>Alkhidmat Foundation Pakistan source</span></figcaption></figure><figure><img loading="lazy" src="https://alkhidmat.org/backend/images/appeal/document/images/17843709356a5b56f756aa1.webp" alt="Alkhidmat Palestine relief report infographic" data-pal-image><figcaption><b>Palestine relief report</b><span>Alkhidmat Foundation Pakistan source</span></figcaption></figure></div>
    <div class="video-grid"><div class="video-card"><iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/YnhAxcWwzS4" title="Alkhidmat Palestine relief video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div><div class="video-card"><iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/9hs6C_apZs0" title="Alkhidmat Gaza field response video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div></div>
   </section>
  </div>

  <div class="pal-panel" data-pal-panel="sources" hidden>
   <section class="panel source-ledger"><div class="section-title"><div><span class="eyebrow">SOURCE LEDGER</span><h2>Original records</h2></div></div><div class="source-list">
    <a target="_blank" rel="noopener" href="https://www.icj-cij.org/case/192"><b>International Court of Justice</b><span>South Africa v. Israel · Case 192</span></a>
    <a target="_blank" rel="noopener" href="https://www.icj-cij.org/sites/default/files/case-related/192/192-20240126-ord-01-00-en.pdf"><b>ICJ</b><span>Provisional Measures Order · 26 Jan 2024</span></a>
    <a target="_blank" rel="noopener" href="https://www.ochaopt.org/content/humanitarian-situation-report-11-september-2026"><b>OCHA</b><span>Humanitarian Situation Report · 11 Sep 2026</span></a>
    <a target="_blank" rel="noopener" href="https://www.ochaopt.org/publications"><b>OCHA</b><span>Current publications index</span></a>
    <a target="_blank" rel="noopener" href="https://www.who.int/publications/m/item/herams-opt-gaza-infographics-2026-07"><b>WHO</b><span>Gaza health-services data</span></a>
    <a target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today"><b>Alkhidmat Foundation Pakistan</b><span>Palestine relief and field-response records</span></a>
   </div></section>
  </div>
 </div>`;

 const tabs=[...root.querySelectorAll<HTMLElement>('[data-pal-tab]')],panels=[...root.querySelectorAll<HTMLElement>('[data-pal-panel]')];
 const open=(id:string)=>{tabs.forEach(x=>{const active=x.dataset.palTab===id;x.classList.toggle('active',active);x.setAttribute('aria-selected',active?'true':'false')});panels.forEach(x=>{const active=x.dataset.palPanel===id;x.classList.toggle('active',active);x.hidden=!active})};
 tabs.forEach(x=>x.onclick=()=>open(x.dataset.palTab||'overview'));
 root.querySelectorAll<HTMLElement>('[data-pal-open]').forEach(x=>x.onclick=()=>open(x.dataset.palOpen||'overview'));
 root.querySelectorAll<HTMLImageElement>('[data-pal-image]').forEach(img=>img.addEventListener('error',()=>img.closest('figure')?.classList.add('media-failed'),{once:true}));
}