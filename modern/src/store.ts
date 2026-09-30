import type { Attachment, ChatMessage, LibraryItem, Project, Settings, ViewName } from './types.js';

export interface ChatSession { id: string; title: string; messages: ChatMessage[]; updatedAt: number; projectId?: string }

const K = {
  settings: 'aethex.modern.settings.v2',
  messages: 'aethex.modern.messages.v2',
  projects: 'aethex.modern.projects.v2',
  library: 'aethex.modern.library.v2',
  sessions: 'aethex.modern.sessions.v2',
  activeSession: 'aethex.modern.active-session.v2',
  temporary: 'aethex.modern.temporary.v2',
  activeProject: 'aethex.modern.active-project.v3'
};

// Sensitive legacy v2 global keys stay untouched but are not automatically loaded: their
// ownership cannot be established. New data is display-isolated per local guest scope or verified account.
// Plaintext legacy chat is NOT encrypted. Only My Workspace is a passphrase vault.
let accountScope='';
const privateKeys=new Set<string>([K.settings,K.messages,K.projects,K.library,K.sessions,K.activeSession,K.temporary,K.activeProject]);
function storageName(key:string){return privateKeys.has(key)?(accountScope?`${key}.scope.${accountScope}`:''):key}
export function currentAccountScope(){return accountScope}
export function scopedSessionKey(key:string){return `${key}.scope.${accountScope||'locked'}`}
export function scopeSensitiveKey(key:string){return storageName(key)}
export function switchAccountScope(id:string|null){
 const next=id===null?'guest':/^[a-f0-9]{8}-[a-f0-9-]{27,45}$/i.test(id)?id:'';
 if(next===accountScope)return false;
 accountScope=next;
 state.settings={...defaults,...read<Partial<Settings>>(K.settings,{}),useLibraryContext:false,learnFromWeb:false,privacyMode:'strict'};
 state.messages=read<ChatMessage[]>(K.messages,[]);
 state.sessions=read<ChatSession[]>(K.sessions,[]);
 state.activeSessionId=read<string>(K.activeSession,'');
 if(!state.sessions.some(x=>x.id===state.activeSessionId))state.activeSessionId='';
 state.temporary=read<boolean>(K.temporary,false);
 if(state.temporary){state.messages=[];state.activeSessionId=''}
 state.projects=read<Project[]>(K.projects,[]);
 state.activeProjectId=read<string>(K.activeProject,'');
 if(!state.projects.some(x=>x.id===state.activeProjectId))state.activeProjectId='';
 state.library=read<LibraryItem[]>(K.library,[]);
 state.attachments=[];
 return true;
}

function read<T>(key: string, fallback: T): T {
  try { const actual=storageName(key); if(!actual)return fallback; const v = localStorage.getItem(actual); return v ? JSON.parse(v) as T : fallback; }
  catch { return fallback; }
}

function write<T>(key: string, value: T): boolean {
  try { const actual=storageName(key); if(!actual)return false; localStorage.setItem(actual, JSON.stringify(value)); return true; }
  catch { return false; }
}

function forget(key: string) { try { const actual=storageName(key); if(actual)localStorage.removeItem(actual); } catch {} }

export const defaults: Settings = {
  theme: 'light', density:'comfortable', textScale:'normal', reducedMotion:false, language: 'auto', responseStyle:'balanced', webMode:'auto', aiMode: 'aethex', serverProvider: 'auto', customEndpoint: '',
  experimental: false, tts: false, ttsEngine: 'natural', ttsVoice: 'marin', ttsSpeed:1, ttsStyle:'balanced', showWorkbench: false, browserAiDrawer: false, browserBridgeEnabled: false, useLibraryContext: false, learnFromWeb: false, privacyMode:'strict'
};

const initialMessages = read<ChatMessage[]>(K.messages, []);
const initialSessions = read<ChatSession[]>(K.sessions, []);
const storedActive = read<string>(K.activeSession, '');
const matchedActive = storedActive && initialSessions.some(s => s.id === storedActive)
  ? storedActive
  : (initialMessages.length
      ? (initialSessions.find(s => s.messages.some(m => m.id === initialMessages.at(-1)?.id))?.id || '')
      : '');

export const state = {
  view: 'chat' as ViewName,
  // Explicit consent required on every reload: older globally saved opt-in is NOT trusted.
  settings: { ...defaults, useLibraryContext: false, learnFromWeb:false },
  messages: initialMessages,
  sessions: initialSessions,
  activeSessionId: matchedActive,
  temporary: read<boolean>(K.temporary, false),
  projects: read<Project[]>(K.projects, []),
  activeProjectId: read<string>(K.activeProject, ''),
  library: read<LibraryItem[]>(K.library, []),
  attachments: [] as Attachment[]
};

// Never resume a persisted normal-chat session as temporary chat context.
if (state.temporary) {
  state.messages = [];
  state.activeSessionId = '';
  forget(K.activeSession);
}

export function hasSavedSettings(){try{const actual=storageName(K.settings);return Boolean(actual&&localStorage.getItem(actual))}catch{return false}}
export function saveSettings() { return write(K.settings, state.settings); }

export function saveMessages(): boolean {
  const persistedMessages = state.messages.slice(-100).map(m => ({ ...m, content: String(m.content || '').slice(0, 30000) }));
  let ok = true;
  if (!state.temporary) ok = write(K.messages, persistedMessages) && ok;
  if (!state.activeSessionId || state.temporary) return ok;

  const i = state.sessions.findIndex(x => x.id === state.activeSessionId);
  const existing = i >= 0 ? state.sessions[i] : null;
  const autoTitle = (state.messages.find(x => x.role === 'user')?.content || 'New chat').slice(0, 70);
  const row: ChatSession = {
    id: state.activeSessionId,
    title: existing?.title || autoTitle,
    messages: persistedMessages,
    updatedAt: Date.now(),
    projectId: state.activeProjectId || existing?.projectId || undefined
  };
  if (i >= 0) state.sessions[i] = row; else state.sessions.unshift(row);

  // localStorage is intentionally bounded. Keep newest chats until the serialized session budget is reached.
  const sorted = state.sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  const kept: ChatSession[] = []; let chars = 0;
  for (const session of sorted) {
    const size = JSON.stringify(session).length;
    if (kept.length >= 40 || (kept.length > 0 && chars + size > 1_500_000)) continue;
    kept.push(session); chars += size;
  }
  state.sessions = kept;
  ok = write(K.sessions, state.sessions) && ok;
  ok = write(K.activeSession, state.activeSessionId) && ok;
  return ok;
}

/** Finish an in-flight response only in its original, still-existing saved chat. */
export function completeReplyForSession(sessionId: string, replyId: string, content: string): boolean {
  const session = state.sessions.find(s => s.id === sessionId);
  if (!session) return false;
  const reply = session.messages.find(m => m.id === replyId && m.role === 'assistant');
  if (!reply) return false;
  reply.content = content.slice(0, 30000);
  session.updatedAt = Date.now();
  state.sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  return write(K.sessions, state.sessions);
}

export function saveProjects() {
  const ok=write(K.projects, state.projects);
  if(state.activeProjectId)write(K.activeProject,state.activeProjectId); else forget(K.activeProject);
  return ok;
}
export function setActiveProject(id:string|null){
  const next=id&&state.projects.some(p=>p.id===id)?id:'';
  state.activeProjectId=next;
  if(next)write(K.activeProject,next); else forget(K.activeProject);
}
export function activeProject(){return state.projects.find(p=>p.id===state.activeProjectId)||null}
export function saveLibrary() { return write(K.library, state.library.slice(-200)); }

export function clearMessages() {
  state.messages = [];
  state.activeSessionId = '';
  forget(K.activeSession);
  if (!state.temporary) write(K.messages, []);
}

export function setTemporary(v: boolean) {
  if (state.temporary === v) { write(K.temporary, v); return; }
  state.temporary = v;
  write(K.temporary, v);
  state.activeSessionId = '';
  state.messages = [];
  forget(K.activeSession);
  // Leaving temporary mode must not allow its messages (or an older normal chat) to leak into the next normal chat.
  if (!v) write(K.messages, []);
}

export function ensureSession() {
  if (!state.activeSessionId && !state.temporary) {
    state.activeSessionId = uid();
    write(K.activeSession, state.activeSessionId);
  }
}

export function loadSession(id: string) {
  const s = state.sessions.find(x => x.id === id); if (!s) return;
  state.temporary = false;
  write(K.temporary, false);
  state.activeSessionId = s.id;
  setActiveProject(s.projectId || null);
  state.messages = [...s.messages];
  write(K.activeSession, s.id);
  write(K.messages, state.messages);
}

export function deleteSession(id: string) {
  state.sessions = state.sessions.filter(x => x.id !== id);
  write(K.sessions, state.sessions);
  if (state.activeSessionId === id) { clearMessages(); setActiveProject(null); }
}

export function renameSession(id: string, title: string) {
  const s = state.sessions.find(x => x.id === id);
  if (s) { s.title = title.slice(0, 80); s.updatedAt = Date.now(); write(K.sessions, state.sessions); }
}

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
