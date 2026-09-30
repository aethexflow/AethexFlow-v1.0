/** AethexFlow private workspace v1. A user passphrase never leaves this browser. */
export type Todo={id:string;title:string;done:boolean;createdAt:string;doneAt?:string};
export type Entry={id:string;kind:'sale'|'expense';description:string;amountMinor:number;createdAt:string};
export type Workflow={id:string;title:string;steps:string[];status:'approved';createdAt:string};
export type StudioData={html:string;css:string;js:string;notes:string;drawing:string};
export type Workspace={schema:1;label:string;industry:string;todos:Todo[];entries:Entry[];workflows:Workflow[];studio?:StudioData};
type Envelope={schema:'aethex-private-v1';accountId:string;salt:string;iv:string;data:string};
type VaultStorage={getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void};
const encoder=new TextEncoder();const decoder=new TextDecoder();
const b64=(a:Uint8Array)=>{let s='';for(const x of a)s+=String.fromCharCode(x);return btoa(s)};
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function validAccountId(id:string){if(!/^[a-zA-Z0-9_-]{8,80}$/.test(id))throw Error('A signed-in account is required.');return id}
export function storageKey(accountId:string){return `aethex.private.v1.${validAccountId(accountId)}`}
export const blankStudio=():StudioData=>({html:'<h1>Hello AethexFlow</h1>\n<p>Edit HTML, CSS and JavaScript to preview your page.</p>',css:'h1 { color: #e32636; }\nbody { font-family: system-ui; padding: 28px; }',js:'',notes:'',drawing:''});
export const defaultWorkspace=(industry='personal'):Workspace=>({schema:1,label:'My Workspace',industry,todos:[],entries:[],workflows:[],studio:blankStudio()});
const rand=(n:number)=>crypto.getRandomValues(new Uint8Array(n));
async function derive(passphrase:string,salt:Uint8Array){
 if(passphrase.length<12)throw Error('Use a separate vault passphrase of at least 12 characters.');
 const base=await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt as BufferSource,iterations:310000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function validateEnvelope(raw:string,accountId:string):Envelope{
 let v:any;try{v=JSON.parse(raw)}catch{throw Error('Vault backup is not valid JSON.')}
 if(v?.schema!=='aethex-private-v1'||v.accountId!==validAccountId(accountId)||![v.salt,v.iv,v.data].every((x:any)=>typeof x==='string'))throw Error('This backup is not for the signed-in account or is invalid.');
 if(raw.length>3500000||bytes(v.salt).length!==16||bytes(v.iv).length!==12||bytes(v.data).length>2500000)throw Error('Invalid vault size or encryption metadata.');
 return v as Envelope;
}
function validateWorkspace(w:any):Workspace{
 if(!w||w.schema!==1||typeof w.label!=='string'||typeof w.industry!=='string'||!Array.isArray(w.todos)||!Array.isArray(w.entries)||!Array.isArray(w.workflows)||w.todos.length>1000||w.entries.length>5000||w.workflows.length>250)throw Error('Unsupported or damaged workspace backup.');
 if(w.studio!==undefined){
  const s=w.studio;
  if(!s||typeof s!=='object'||typeof s.html!=='string'||s.html.length>100000||typeof s.css!=='string'||s.css.length>80000||typeof s.js!=='string'||s.js.length>80000||typeof s.notes!=='string'||s.notes.length>12000||typeof s.drawing!=='string'||s.drawing.length>350000||(s.drawing!==''&&!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s.drawing)))throw Error('Invalid or oversized studio data.');
 }
 return w as Workspace;
}
export function makeMoneyMinor(value:string){
 const s=String(value).trim();if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(s))throw Error('Enter a non-negative amount with up to two decimal places.');
 const [whole,dec='']=s.split('.');const n=Number(whole)*100+Number(dec.padEnd(2,'0'));
 if(!Number.isSafeInteger(n))throw Error('Amount exceeds the safe accounting range.');return n;
}
export function calculateSummary(w:Workspace){return w.entries.reduce((x,e)=>{if(e.kind==='sale')x.sales+=e.amountMinor;else x.expenses+=e.amountMinor;return x},{sales:0,expenses:0})}
export function workflowDraft(text:string){
 const input=text.trim().slice(0,350);if(input.length<5)throw Error('Describe your intended work in a short sentence.');
 const shop=/shop|dukan|دکان|stock|inventory|sale|سیل|ادھار|store/i.test(input);
 const freelancing=/fiverr|freelanc|client|proposal|کلائنٹ|آرڈر/i.test(input);
 const steps=shop?['Record each completed sale with the actual amount.','Record expenses separately.','Check stock manually or from verified stock records.','Review open tasks and reconcile the totals before closing.']:freelancing?['Record the client request and deadline.','Prepare a draft deliverable.','Check the deliverable against the brief.','Get approval before submission, then mark completed.']:['Record the desired outcome and due date.','Gather necessary information without sharing private data.','Perform the task using an approved tool or manually.','Verify results and request approval before finalizing.'];
 return{title:input,steps,source:'local-rule-based-template',status:'candidate' as const};
}
export function searchUrl(query:string){
 const q=query.trim();if(q.length<3||q.length>250)throw Error('Use a public, non-sensitive search query (3–250 characters).');
 if(/(?:password|api[_ -]?key|bearer\s|sk-[\w-]{12,}|private key|otp|پاسورڈ|شناختی کارڈ|cnic)/i.test(q))throw Error('Secret or identity-like text must not be sent to Google.');
 return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}
export class PrivateVault{
 private key:CryptoKey;private salt:Uint8Array;private doc:Workspace;
 private constructor(private accountId:string,private storage:VaultStorage,key:CryptoKey,salt:Uint8Array,doc:Workspace){this.key=key;this.salt=salt;this.doc=doc}
 static exists(accountId:string,storage:VaultStorage=localStorage){return storage.getItem(storageKey(accountId))!==null}
 static async create(accountId:string,passphrase:string,storage:VaultStorage=localStorage){
  if(PrivateVault.exists(accountId,storage))throw Error('An encrypted vault already exists; unlock it instead.');
  const salt=rand(16),key=await derive(passphrase,salt),v=new PrivateVault(validAccountId(accountId),storage,key,salt,defaultWorkspace());
  await v.save(v.doc);return v;
 }
 static async unlock(accountId:string,passphrase:string,storage:VaultStorage=localStorage){
  const raw=storage.getItem(storageKey(accountId));if(!raw)throw Error('No local vault found. Import your encrypted backup on this device or create a new vault.');
  const v=validateEnvelope(raw,accountId),salt=bytes(v.salt),key=await derive(passphrase,salt);
  let doc:Workspace;try{const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(v.iv) as BufferSource,additionalData:encoder.encode(accountId)},key,bytes(v.data) as BufferSource);doc=validateWorkspace(JSON.parse(decoder.decode(plain)))}catch{throw Error('Wrong passphrase or corrupt vault. Account password reset cannot unlock this vault.')}
  return new PrivateVault(accountId,storage,key,salt,doc);
 }
 snapshot(){return structuredClone(this.doc)}
 async modify(change:(draft:Workspace)=>void){const next=structuredClone(this.doc);change(next);validateWorkspace(next);await this.save(next);this.doc=next;return this.snapshot()}
 private async save(doc:Workspace){
  const payload=encoder.encode(JSON.stringify(doc));if(payload.length>2000000)throw Error('Workspace exceeds the 2 MB encrypted data limit. Export and archive older records.');
  const iv=rand(12),encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv:iv as BufferSource,additionalData:encoder.encode(this.accountId)},this.key,payload);
  const blob:Envelope={schema:'aethex-private-v1',accountId:this.accountId,salt:b64(this.salt),iv:b64(iv),data:b64(new Uint8Array(encrypted))};
  this.storage.setItem(storageKey(this.accountId),JSON.stringify(blob));
 }
 exportEncrypted(){const blob=this.storage.getItem(storageKey(this.accountId));if(!blob)throw Error('Vault has not been persisted.');return blob}
 static async importEncrypted(accountId:string,raw:string,passphrase:string,storage:VaultStorage=localStorage){
  if(PrivateVault.exists(accountId,storage))throw Error('Existing vault will not be overwritten. Export or remove it through a verified migration first.');
  const v=validateEnvelope(raw,accountId),key=await derive(passphrase,bytes(v.salt));
  try{const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(v.iv) as BufferSource,additionalData:encoder.encode(accountId)},key,bytes(v.data) as BufferSource);validateWorkspace(JSON.parse(decoder.decode(plain)))}catch{throw Error('Backup decryption failed. The passphrase or backup is incorrect.')}
  storage.setItem(storageKey(accountId),raw);return PrivateVault.unlock(accountId,passphrase,storage);
 }
}
