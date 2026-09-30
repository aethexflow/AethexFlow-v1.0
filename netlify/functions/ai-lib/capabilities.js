const CAPABILITIES = [
  ['youtube-channel-audit','YouTube Audit','Analyze a public YouTube channel or video using verified public data.'],
  ['website-health-check','Website Health Check','Check a public website for technical SEO, trust, accessibility and security signals.'],
  ['creator-seo-pack','Creator SEO Pack','Generate titles, descriptions, tags, chapters and pinned-comment drafts without inventing facts.'],
  ['hook-shorts-repurposer','Hook & Shorts Repurposer','Turn a supplied topic or transcript into hooks, Shorts scripts, captions and CTAs.'],
  ['thumbnail-brief-lab','Thumbnail Brief Lab','Create distinct thumbnail concepts, short text, composition and image prompts.'],
  ['image-compressor','Image Compressor & Converter','Compress, resize and convert images locally in the browser. Files should not be uploaded.'],
  ['keyword-cluster-lab','Keyword Cluster Lab','Build intent-based keyword clusters and editorial angles without fabricated search-volume metrics.'],
  ['content-calendar-engine','Content Calendar Engine','Build multi-platform publishing calendars from topics, cadence and production capacity.'],
  ['competitor-gap-lab','Competitor Gap Lab','Compare supplied competitor data and identify documented content gaps without inventing metrics.'],
  ['transcript-cleaner','Transcript Cleaner','Clean transcripts into readable copy, speaker blocks, chapters and notes while preserving meaning.'],
  ['content-brief-architect','Content Brief & Script Architect','Build research briefs, viewer promises, outlines, script beats, proof checklists and CTAs.'],
  ['shorts-creator','Shorts Creator','Local-first 9:16 video trimming and export.'],
  ['dubbing-studio','Dubbing Studio','Local supplied-audio dubbing/mix workflow.'],
  ['rights-safe-audio-studio','Rights-Safe Audio Studio','Local processing of owned or licensed audio.'],
  ['image-studio','Image Studio','Provider-aware image creation and editing workspace.'],
  ['video-studio','Video Studio','Local-first video editing, captions and export workspace.'],
  ['browser-research','Aethex Research','Use AethexFlow approved research route for public/current information without exposing private task context.'],
  ['aethex-workspace','Aethex Workspace','Use AethexFlow-owned project and library context with explicit user permission.'],
  ['projects-hub','Projects Hub','Keep project instructions, chats and deliverables together.'],
  ['library','Knowledge Library','Use explicitly enabled local library context in chat.'],
  ['automations','Automations','Create recurring workflows with explicit user approval.']
];
function capabilityContext(){
  return 'Available AethexFlow capabilities. Use these names when explaining or planning a capability. Do not claim execution unless a tool receipt is supplied. Local capabilities must remain local; never upload a local-only file merely to use a tool.\n' + CAPABILITIES.map(([id,name,desc])=>`- ${id}: ${name} — ${desc}`).join('\n');
}
module.exports={CAPABILITIES,capabilityContext};
