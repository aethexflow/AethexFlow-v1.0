/** Public, task-first discovery. These are shortcuts to existing routes, not new executable tools. */
export type TaskLevel='everyday'|'work'|'advanced';
export type TaskGroup='daily'|'creative'|'work'|'research'|'technical';
export type TaskShortcut={id:string;title:string;description:string;level:TaskLevel;group:TaskGroup;keywords:string;path:'/chat'|'/image'|'/video'|'/tools'|'/projects'|'/library'|'/my-workspace';prompt?:string;workflow?:'video-edit'};
export const taskShortcuts:readonly TaskShortcut[]=[
 {id:'question',title:'Understand something',description:'Plain-language explanation with follow-up questions',level:'everyday',group:'daily',keywords:'explain ask understand education learning',path:'/chat',prompt:'Explain this clearly and accurately: '},
 {id:'translate',title:'Translate or rewrite',description:'Translate or polish text without changing meaning',level:'everyday',group:'daily',keywords:'urdu english language rewrite translate',path:'/chat',prompt:'Translate or rewrite the following while preserving its meaning: '},
 {id:'message',title:'Write a message or email',description:'Draft, review and adjust the tone',level:'everyday',group:'daily',keywords:'email letter whatsapp message',path:'/chat',prompt:'Draft a clear message for this situation: '},
 {id:'plan-day',title:'Plan my day',description:'Build a manageable checklist and schedule',level:'everyday',group:'daily',keywords:'routine daily planner tasks',path:'/chat',prompt:'Organize my day with realistic priorities: '},
 {id:'learn',title:'Learn a skill',description:'A practical lesson and exercises',level:'everyday',group:'daily',keywords:'study learn course lesson practice',path:'/chat',prompt:'Teach me this skill step by step, with a practice exercise: '},
 {id:'decision',title:'Compare options',description:'Trade-offs, uncertainties and useful criteria',level:'everyday',group:'daily',keywords:'compare decisions choice buy',path:'/chat',prompt:'Compare these options factually with trade-offs and uncertainty: '},
 {id:'budget',title:'Organize a budget',description:'Draft a spending plan from numbers you choose to share',level:'everyday',group:'daily',keywords:'money expenses budget plan',path:'/chat',prompt:'Help me create a practical budget using these amounts: '},
 {id:'image',title:'Create or edit an image',description:'Existing Image Studio and opt-in Photopea editor',level:'everyday',group:'creative',keywords:'photo picture generate design psd thumbnail',path:'/image'},
 {id:'voice',title:'Prepare a voiceover',description:'Script and production guidance; provider availability varies',level:'work',group:'creative',keywords:'audio narration voice tts',path:'/chat',prompt:'Create a natural voiceover script for: '},
 {id:'video',title:'Edit a video',description:'Open the professional chat-driven video workflow: choose source, give timestamps/changes, render, QA and upload to Drive',level:'work',group:'creative',keywords:'video short clip captions edit drive timestamps',path:'/chat',workflow:'video-edit'},
 {id:'thumbnail',title:'Plan a thumbnail',description:'Text, layout and image workflow',level:'work',group:'creative',keywords:'design thumbnail youtube photo',path:'/image'},
 {id:'social',title:'Create social media content',description:'Draft captions, formats and content variations',level:'work',group:'creative',keywords:'social instagram posts captions',path:'/chat',prompt:'Prepare platform-appropriate social media copy and variations for: '},
 {id:'meeting',title:'Summarize meeting notes',description:'Decisions, action items and open questions',level:'work',group:'work',keywords:'meeting action item notes',path:'/chat',prompt:'Summarize these meeting notes into decisions, owners and next actions: '},
 {id:'proposal',title:'Write a professional proposal',description:'Scope, milestones, assumptions and deliverables',level:'work',group:'work',keywords:'freelance fiverr client proposal',path:'/chat',prompt:'Draft a clear professional proposal with scope and milestones for: '},
 {id:'resume',title:'Prepare a resume',description:'Organize relevant experience without fabricated credentials',level:'work',group:'work',keywords:'cv cover letter job',path:'/chat',prompt:'Help organize an accurate resume based on the following experience: '},
 {id:'documents',title:'Understand a document',description:'Attach your selected file to chat for review',level:'work',group:'work',keywords:'pdf doc docx summarize extract file',path:'/chat',prompt:'Review the file I attach, identify the important information and any uncertain items.'},
 {id:'organize-project',title:'Organize a project',description:'Use existing Projects to keep context together',level:'work',group:'work',keywords:'project files organize',path:'/projects'},
 {id:'library',title:'Open my library',description:'Use existing account-scoped saved documents',level:'work',group:'work',keywords:'library notes knowledge files',path:'/library'},
 {id:'website',title:'Check a website',description:'Existing public website health tool; not a full penetration test',level:'work',group:'research',keywords:'website seo performance audit security',path:'/tools'},
 {id:'youtube',title:'Review a YouTube channel',description:'Existing public-data YouTube audit',level:'work',group:'research',keywords:'youtube channel audit',path:'/tools'},
 {id:'shorts',title:'Create a Short or Reel',description:'Local 9:16 trim and export using Video Studio',level:'work',group:'creative',keywords:'shorts clips reel vertical trim',path:'/video'},
 {id:'timestamp-shorts',title:'Batch Shorts from timestamps',description:'Choose any available source video, create professional QA-checked 9:16 MP4 clips from timestamp ranges, and upload them to Drive',level:'work',group:'creative',keywords:'timestamps batch shorts reels 16:9 9:16 drive upload layered crop',path:'/chat',workflow:'video-edit'},
 {id:'dub',title:'Dub a video with my translated audio',description:'Local dubbed track mixer, not neural voice generation',level:'work',group:'creative',keywords:'dub dubbing voice translated audio',path:'/video'},
 {id:'audio-safe',title:'Prepare licensed audio',description:'Rights-Safe Audio Studio',level:'work',group:'creative',keywords:'licensed audio clean wav rights',path:'/tools'},
 {id:'research',title:'Research a question',description:'Evidence-first research with source limitations',level:'work',group:'research',keywords:'web sources citations fact check',path:'/chat',prompt:'Research this question carefully and distinguish verified facts from assumptions: '},
 {id:'data',title:'Plan a data analysis',description:'Define useful input, checks and intended export before execution',level:'advanced',group:'technical',keywords:'csv spreadsheet sql statistics analysis',path:'/chat',prompt:'Plan a verifiable data analysis for these files and objectives: '},
 {id:'code',title:'Build or debug code',description:'Inspect errors and propose testable changes',level:'advanced',group:'technical',keywords:'software coding programming bug',path:'/chat',prompt:'Help me implement and test this code task. Clearly separate executed checks from untested suggestions: '},
 {id:'workflow',title:'Design a repeatable workflow',description:'Break down work, permissions, fallback and validation',level:'advanced',group:'technical',keywords:'automation process workflow agents',path:'/chat',prompt:'Design a reliable workflow with permissions, fallback, verification and steps for: '},
 {id:'architecture',title:'Review a system architecture',description:'Trade-offs, data boundaries and security controls',level:'advanced',group:'technical',keywords:'system architecture api deployment security',path:'/chat',prompt:'Review this system architecture for reliability, security, maintainability and cost: '},
 {id:'qa',title:'Build a QA checklist',description:'Acceptance criteria, realistic smoke tests and evidence',level:'advanced',group:'technical',keywords:'test verification regressions release',path:'/chat',prompt:'Build a practical test and verification matrix for: '},
 {id:'privacy',title:'Review privacy implications',description:'Map data transfer, consent and retention questions',level:'advanced',group:'technical',keywords:'privacy security data threat model',path:'/chat',prompt:'Evaluate privacy, data flow, risks and mitigations for: '},
 {id:'workspace',title:'Open private workspace',description:'Existing account-bound local encrypted workspace',level:'advanced',group:'work',keywords:'local encrypted private workspace',path:'/my-workspace'},
];
export function recommendTasks(query:string,level:'all'|TaskLevel='all',limit=6):TaskShortcut[]{
 const q=query.toLocaleLowerCase().trim().slice(0,250);
 const words=q.split(/\s+/).filter(Boolean);
 return taskShortcuts.filter(t=>level==='all'||level===t.level).map((t,index)=>{
  const corpus=(t.title+' '+t.description+' '+t.keywords).toLocaleLowerCase();
  const score=words.length?words.reduce((n,w)=>n+(t.title.toLocaleLowerCase().includes(w)?6:0)+(t.keywords.toLocaleLowerCase().includes(w)?3:0)+(corpus.includes(w)?1:0),0):0;
  return {t,index,score};
 }).filter(row=>!words.length||row.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,Math.max(0,Math.min(limit,30))).map(row=>row.t);
}
