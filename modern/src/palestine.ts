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
  {value:'444 tons',label:'Essential medicines',note:'Alkhidmat-reported'},
  {value:'34,077',label:'Hygiene kits',note:'Alkhidmat-reported'},
  {value:'19,989',label:'Baby kits',note:'Alkhidmat-reported'},
  {value:'17,500',label:'Safe-delivery kits',note:'Alkhidmat-reported'},
  {value:'3',label:'Ambulances',note:'Alkhidmat-reported'}
];

function metrics(items:Metric[]){return `<div class="raw-metrics">${items.map(x=>`<article class="raw-metric"><strong>${esc(x.value)}</strong><span>${esc(x.label)}</span><small>${esc(x.note)}</small></article>`).join('')}</div>`}

function tabButton(id:string,label:string,active=false){return `<button class="pal-tab${active?' active':''}" type="button" data-pal-tab="${id}" aria-selected="${active?'true':'false'}">${label}</button>`}

export function renderPalestine(root:HTMLElement){
  root.innerHTML=`<div class="pal-shell">
    <div class="content-head palestine-head">
      <span class="eyebrow">PALESTINE · SOURCE-FIRST RECORD</span>
      <h1>Source-first humanitarian record</h1>
      <p>Humanitarian figures, Alkhidmat field-response reporting, photos, videos and original source links. Each figure keeps its source attribution visible.</p>
    </div>

    <div class="pal-tabs" role="tablist" aria-label="Palestine humanitarian record sections">
      ${tabButton('overview','Overview',true)}${tabButton('photos','Photos')}${tabButton('videos','Videos')}${tabButton('sources','Sources')}
    </div>

    <div class="pal-panel active" data-pal-panel="overview">
      <section class="pal-hero panel">
        <div><span class="eyebrow">RAW-DATA MODE</span><h2>Keep source and attribution attached</h2><p>Reported figures are displayed as reported by the named organization. A figure attributed by OCHA to the Gaza Ministry of Health remains labelled that way; Alkhidmat figures remain labelled as Alkhidmat-reported.</p></div>
        <div class="pal-hero-actions"><a class="primary link-button" target="_blank" rel="noopener" href="https://www.ochaopt.org/content/humanitarian-situation-report-11-september-2026">Latest OCHA report ↗</a><a class="ghost link-button" target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today">Alkhidmat record ↗</a></div>
      </section>

      <section class="pal-section"><div class="section-title"><div><span class="eyebrow">OCHA · 11 SEP 2026</span><h2>Recent reported impact</h2></div></div>${metrics(ocha)}<p class="source-foot">Source: OCHA Humanitarian Situation Report, with casualty figures attributed there to the Gaza Ministry of Health.</p></section>

      <section class="pal-section"><div class="section-title"><div><span class="eyebrow">ALKHIDMAT FOUNDATION PAKISTAN</span><h2>Field-response record</h2></div></div>${metrics(alkhidmat)}<p class="source-foot">These are Alkhidmat Foundation Pakistan's own reported delivery and impact figures, shown separately from UN humanitarian statistics.</p></section>
    </div>

    <div class="pal-panel" data-pal-panel="photos" hidden>
      <section class="pal-section"><div class="section-title"><div><span class="eyebrow">PHOTO & REPORT GALLERY</span><h2>Field-response visuals</h2></div><a class="tool-link" target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today">Open official gallery ↗</a></div>
        <div class="pal-gallery">
          <figure><img loading="lazy" src="https://alkhidmat.org/backend/images/appeal/impact-detail/17793607406a0ee3e40c04e.png" alt="Alkhidmat medical response vehicles" data-pal-image><figcaption><b>Medical-response vehicles</b><span>Alkhidmat Foundation Pakistan source</span><a target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today">Open source ↗</a></figcaption></figure>
          <figure><img loading="lazy" src="https://alkhidmat.org/backend/images/appeal/document/images/17843709356a5b56f756aa1.webp" alt="Alkhidmat Palestine relief report infographic" data-pal-image><figcaption><b>Palestine relief report</b><span>Alkhidmat Foundation Pakistan source</span><a target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today">Open source ↗</a></figcaption></figure>
        </div>
        <div class="panel pal-fallback-note"><b>If an external image is blocked</b><p>The original source button remains available. The app does not replace a blocked source image with an invented image.</p></div>
      </section>
    </div>

    <div class="pal-panel" data-pal-panel="videos" hidden>
      <section class="pal-section"><div class="section-title"><div><span class="eyebrow">VIDEO RECORD</span><h2>Field-response videos</h2></div></div>
        <div class="video-grid">
          <div class="video-card"><iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/YnhAxcWwzS4" title="Alkhidmat Palestine relief video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe><div class="video-meta"><span>Embedded from Alkhidmat's Palestine appeal</span><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=YnhAxcWwzS4">Open video ↗</a></div></div>
          <div class="video-card"><iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/9hs6C_apZs0" title="Alkhidmat Gaza field response video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe><div class="video-meta"><span>Embedded from Alkhidmat's field-response material</span><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=9hs6C_apZs0">Open video ↗</a></div></div>
        </div>
      </section>
    </div>

    <div class="pal-panel" data-pal-panel="sources" hidden>
      <section class="panel source-ledger"><div class="section-title"><div><span class="eyebrow">SOURCE LEDGER</span><h2>Open the original record</h2></div></div><div class="source-list">
        <a target="_blank" rel="noopener" href="https://www.ochaopt.org/content/humanitarian-situation-report-11-september-2026"><b>OCHA</b><span>Humanitarian Situation Report · 11 Sep 2026</span></a>
        <a target="_blank" rel="noopener" href="https://www.ochaopt.org/content/reported-impact-snapshot-gaza-strip-9-september-2026"><b>OCHA</b><span>Reported Impact Snapshot · 9 Sep 2026</span></a>
        <a target="_blank" rel="noopener" href="https://www.ochaopt.org/publications"><b>OCHA</b><span>Current publications index</span></a>
        <a target="_blank" rel="noopener" href="https://www.who.int/publications/m/item/herams-opt-gaza-infographics-2026-07"><b>WHO</b><span>HeRAMS Gaza health-services data · through 31 Jul 2026</span></a>
        <a target="_blank" rel="noopener" href="https://alkhidmat.org/donations/appeals/emergency-appeal-palestine-save-lives-in-gaza-today"><b>Alkhidmat</b><span>Palestine Emergency Appeal + relief reports</span></a>
      </div></section>
    </div>
  </div>`;

  root.querySelectorAll<HTMLImageElement>('[data-pal-image]').forEach(img=>img.addEventListener('error',()=>img.closest('figure')?.classList.add('media-failed'),{once:true}));

  const tabs=[...root.querySelectorAll<HTMLElement>('[data-pal-tab]')];
  const panels=[...root.querySelectorAll<HTMLElement>('[data-pal-panel]')];
  tabs.forEach(tab=>tab.onclick=()=>{
    const id=tab.dataset.palTab||'overview';
    tabs.forEach(x=>{const active=x===tab;x.classList.toggle('active',active);x.setAttribute('aria-selected',active?'true':'false')});
    panels.forEach(panel=>{const active=panel.dataset.palPanel===id;panel.classList.toggle('active',active);panel.hidden=!active});
  });
}
