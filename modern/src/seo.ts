import type { ViewName } from './types.js';

const SITE = 'https://aethexflow.online';

type SeoEntry = {
  path: string;
  title: string;
  description: string;
  image?: string;
  robots?: string;
  schemaType?: 'WebApplication' | 'SoftwareApplication' | 'AboutPage' | 'ContactPage' | 'FAQPage' | 'PrivacyPolicy' | 'CollectionPage';
};

const routeSeo: Record<string, SeoEntry> = {
  '/': {
    path: '/',
    title: 'AethexFlow AI — Privacy-conscious AI workspace and focused tools',
    description: 'AethexFlow AI is a privacy-conscious AI workspace with chat, project organization, media studios and focused tools for creators and small teams.',
    schemaType: 'WebApplication'
  },
  '/browser': {
    path: '/browser',
    title: 'AethexFlow In-app Browser — paired local Chromium',
    description: 'Account-bound in-app Chromium viewport for approved desktop browsing through the local AethexFlow bridge.',
    schemaType: 'WebApplication'
  },
  '/dashboard': {
    path: '/dashboard',
    title: 'AethexFlow Dashboard — AI workspace, projects and tools',
    description: 'Open recent chats, projects, focused tools and practical AI workflows from the AethexFlow dashboard.',
    schemaType: 'WebApplication'
  },
  '/team': {
    path: '/team',
    title: 'AethexFlow Team Panel — Team tools, members and workspace feed',
    description: 'AethexFlow Team Panel is a separate team workspace for members, custom tools, announcements and team interaction. Owner Council remains isolated under the Owner Command Center.',
    schemaType: 'WebApplication'
  },
  '/tools': {
    path: '/tools',
    title: 'AethexFlow Tools — YouTube Audit, Website Health, Shorts and Audio',
    description: 'Run focused AethexFlow tools including YouTube channel audits, website health checks, local Shorts export, dubbing mix and rights-safe audio workflows.',
    schemaType: 'CollectionPage'
  },
  '/image': {
    path: '/image',
    title: 'AethexFlow Image Studio — AI image workflow',
    description: 'Create, refine and manage image work in the AethexFlow Image Studio using provider-aware creative workflows.',
    schemaType: 'SoftwareApplication'
  },
  '/video': {
    path: '/video',
    title: 'AethexFlow Video Studio — Local-first video workspace',
    description: 'Use AethexFlow Video Studio for practical video, captions, shorts and local-first editing workflows.',
    schemaType: 'SoftwareApplication'
  },
  '/about': {
    path: '/about',
    title: 'About AethexFlow — Practical AI-first tools and services',
    description: 'Learn how AethexFlow builds practical AI-first tools, automation and privacy-conscious workflows with clear verification limits.',
    schemaType: 'AboutPage'
  },
  '/services': {
    path: '/services',
    title: 'AethexFlow Services — AI integration, automation and web tooling',
    description: 'AethexFlow services cover AI integration, automation, web tooling, audits and practical digital implementation work.',
    schemaType: 'CollectionPage'
  },
  '/portfolio': {
    path: '/portfolio',
    title: 'AethexFlow Portfolio — AI workspaces, tools and media systems',
    description: 'Explore AethexFlow work across AI workspaces, YouTube intelligence, diagnostics and media tooling.',
    schemaType: 'CollectionPage'
  },
  '/trust': {
    path: '/trust',
    title: 'AethexFlow Trust — Verification, privacy and honest limits',
    description: 'Review AethexFlow’s trust posture: privacy-conscious architecture, transparent limitations, verification gates and no fake claims.',
    schemaType: 'AboutPage'
  },
  '/how-we-work': {
    path: '/how-we-work',
    title: 'How AethexFlow Works — Outcome-first, verified delivery',
    description: 'AethexFlow uses outcome-first planning, simple reliable implementation, privacy by architecture and verified delivery gates.',
    schemaType: 'AboutPage'
  },
  '/privacy': {
    path: '/privacy',
    title: 'AethexFlow Privacy — Local-first workspace and data flow',
    description: 'Understand what AethexFlow stores locally, what may be sent to configured providers, and how account, memory and browser data are handled.',
    schemaType: 'PrivacyPolicy'
  },
  '/terms': {
    path: '/terms',
    title: 'AethexFlow Terms — Service scope and usage limits',
    description: 'Read the AethexFlow terms for service scope, account use, tool limitations and acceptable usage.',
    schemaType: 'AboutPage'
  },
  '/refund': {
    path: '/refund',
    title: 'AethexFlow Refund Policy — Billing and paid tool access',
    description: 'Review AethexFlow refund guidance for paid tools, subscriptions and digital service access.',
    schemaType: 'AboutPage'
  },
  '/contact': {
    path: '/contact',
    title: 'Contact AethexFlow — Support and implementation enquiries',
    description: 'Contact AethexFlow for support, paid tool questions, implementation work and AI workflow enquiries.',
    schemaType: 'ContactPage'
  },
  '/faq': {
    path: '/faq',
    title: 'AethexFlow FAQ — AI workspace, tools and privacy questions',
    description: 'Answers to common questions about AethexFlow AI, focused tools, local-first workspace data, accounts and providers.',
    schemaType: 'FAQPage'
  },
  '/palestine': {
    path: '/palestine',
    title: 'AethexFlow Palestine Record — Source-first public record',
    description: 'A source-first public record workspace inside AethexFlow for structured reference and humanitarian information.',
    schemaType: 'CollectionPage'
  },
  '/admin/live-ops': {
    path: '/admin/live-ops',
    title: 'AethexFlow Owner Command Center — Live Ops',
    description: 'Owner-only command center for probes, fix center, script registry, updater gate and training candidates.',
    schemaType: 'WebApplication'
  },
  '/admin/team': {
    path: '/admin/team',
    title: 'AethexFlow Admin Team Console — Owner team access',
    description: 'Owner-only Team Console inside the Admin Panel for interacting with team members, tools, approvals and announcements while keeping Aethex Council isolated.',
  },
  '/admin/council': {
    path: '/admin/council',
    title: 'AethexFlow Owner Council — Private owner-only agent bridge',
    description: 'Owner-only Council bridge inside AethexFlow Owner Command Center. Private prompts, agent health and memory controls are isolated from public client bundles.',
    schemaType: 'WebApplication'
  }
};

const viewFallback: Record<ViewName, string> = {
  chat: '/',
  dashboard: '/dashboard',
  browser: '/browser',
  tools: '/tools',
  team: '/team',
  image: '/image',
  video: '/video',
  palestine: '/palestine',
  info: location.pathname,
  'my-workspace': '/my-workspace',
  automations: '/automations',
  projects: '/projects',
  library: '/library',
  memory: '/memory',
  account: '/account',
  settings: '/settings',
  'owner-command': location.pathname==='/admin/council'?'/admin/council':location.pathname==='/admin/team'?'/admin/team':'/admin/live-ops'
};

const noindexPaths = new Set(['/team','/account', '/settings', '/projects', '/library', '/memory', '/automations', '/my-workspace', '/chat']);

function upsertMeta(selector: string, create: () => HTMLMetaElement, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) { el = create(); document.head.appendChild(el); }
  el.setAttribute('content', value);
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) { el = document.createElement('link'); el.rel = rel; document.head.appendChild(el); }
  el.href = href;
}

function setJsonLd(entry: SeoEntry) {
  const id = 'aethex-seo-jsonld';
  let el = document.getElementById(id) as HTMLScriptElement | null;
  if (!el) { el = document.createElement('script'); el.id = id; el.type = 'application/ld+json'; document.head.appendChild(el); }
  const url = `${SITE}${entry.path}`;
  const graph: any[] = [
    { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'AethexFlow', url: SITE, logo: `${SITE}/logo.png` },
    { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'AethexFlow AI', url: SITE, publisher: { '@id': `${SITE}/#organization` } },
    { '@type': entry.schemaType || 'WebApplication', '@id': `${url}#page`, name: entry.title, description: entry.description, url, isPartOf: { '@id': `${SITE}/#website` }, provider: { '@id': `${SITE}/#organization` } }
  ];
  if ((entry.schemaType || 'WebApplication').includes('Application')) {
    graph[2].applicationCategory = 'ProductivityApplication';
    graph[2].operatingSystem = 'Web';
  }
  el.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}

export function updateSeo(view: ViewName) {
  const path = viewFallback[view] || location.pathname || '/';
  const entry = routeSeo[location.pathname] || routeSeo[path] || routeSeo['/'];
  const canonicalPath = entry.path || '/';
  const canonical = `${SITE}${canonicalPath}`;
  const robots = noindexPaths.has(location.pathname) || noindexPaths.has(path) ? 'noindex,nofollow' : (entry.robots || 'index,follow,max-image-preview:large');

  document.title = entry.title;
  upsertMeta('meta[name="description"]', () => { const m = document.createElement('meta'); m.name = 'description'; return m; }, entry.description);
  upsertMeta('meta[name="robots"]', () => { const m = document.createElement('meta'); m.name = 'robots'; return m; }, robots);
  upsertMeta('meta[property="og:site_name"]', () => { const m = document.createElement('meta'); m.setAttribute('property', 'og:site_name'); return m; }, 'AethexFlow');
  upsertMeta('meta[property="og:type"]', () => { const m = document.createElement('meta'); m.setAttribute('property', 'og:type'); return m; }, 'website');
  upsertMeta('meta[property="og:title"]', () => { const m = document.createElement('meta'); m.setAttribute('property', 'og:title'); return m; }, entry.title);
  upsertMeta('meta[property="og:description"]', () => { const m = document.createElement('meta'); m.setAttribute('property', 'og:description'); return m; }, entry.description);
  upsertMeta('meta[property="og:url"]', () => { const m = document.createElement('meta'); m.setAttribute('property', 'og:url'); return m; }, canonical);
  upsertMeta('meta[property="og:image"]', () => { const m = document.createElement('meta'); m.setAttribute('property', 'og:image'); return m; }, entry.image || `${SITE}/logo.png`);
  upsertMeta('meta[name="twitter:card"]', () => { const m = document.createElement('meta'); m.name = 'twitter:card'; return m; }, 'summary_large_image');
  upsertMeta('meta[name="twitter:title"]', () => { const m = document.createElement('meta'); m.name = 'twitter:title'; return m; }, entry.title);
  upsertMeta('meta[name="twitter:description"]', () => { const m = document.createElement('meta'); m.name = 'twitter:description'; return m; }, entry.description);
  upsertMeta('meta[name="twitter:image"]', () => { const m = document.createElement('meta'); m.name = 'twitter:image'; return m; }, entry.image || `${SITE}/logo.png`);
  upsertLink('canonical', canonical);
  setJsonLd(entry);
}
