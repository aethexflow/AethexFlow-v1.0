import crypto from 'node:crypto';
import { ACCOUNT_COOKIE, cookieFromHeader, sessionMatchesAccount, verifySession } from './_account-core.mjs';
import { getAccountById } from './_account-store.mjs';
import { env, secret as runtimeSecret } from './_runtime-secrets.mjs';
import { guarded } from './_http-guard.mjs';

const BUCKET = 'user_assets';
const MAX_FILE_BYTES = 1_000_000;
const MAX_ITEMS = 200;
const MAX_TOTAL_BYTES = 10_000_000;
const allowedTypes = new Set(['text/plain','text/markdown','text/csv','application/csv','application/json']);
let bucketReady=false;

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
});

function cfg(){
  const base=env('SUPABASE_URL').replace(/\/$/,'');
  const key=env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
  if(!/^https:\/\/[-a-z0-9]+\.supabase\.co$/i.test(base)||!key){
    const e=new Error('Library storage is not configured.');e.statusCode=503;throw e;
  }
  return {base,key};
}

async function accountFor(req){
  const token=cookieFromHeader(req.headers.get('cookie')||'',ACCOUNT_COOKIE);
  const session=verifySession(token,runtimeSecret('ACCOUNT_SESSION_SECRET','account-session'));
  if(!session)return null;
  const account=await getAccountById(session.sub);
  return sessionMatchesAccount(session,account)?account:null;
}

function cleanName(value){
  const name=String(value||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,180);
  return name||'library-item.txt';
}
function cleanType(value,name=''){
  const t=String(value||'').toLowerCase().trim();
  if(allowedTypes.has(t))return t;
  const n=String(name||'').toLowerCase();
  if(n.endsWith('.md'))return 'text/markdown';
  if(n.endsWith('.csv'))return 'text/csv';
  if(n.endsWith('.json'))return 'application/json';
  return 'text/plain';
}
function safeId(value){
  const id=String(value||'');
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)?id:crypto.randomUUID();
}
function storedObjectName(id,name){return `${id}--${encodeURIComponent(cleanName(name))}`}
function parseObjectName(name){
  const m=String(name||'').match(/^([0-9a-f-]{36})--(.+)$/i);if(!m)return null;
  let decoded='';try{decoded=decodeURIComponent(m[2])}catch{decoded=m[2]}
  return {id:m[1],name:cleanName(decoded)};
}
function encodePath(path){return String(path).split('/').map(encodeURIComponent).join('/')}
function userPrefix(accountId){return `users/${accountId}/library`}
function objectPath(accountId,id,name){return `${userPrefix(accountId)}/${storedObjectName(id,name)}`}

async function storageRaw(path,init={}){
  const {base,key}=cfg();
  const headers=new Headers(init.headers||{});
  headers.set('apikey',key);headers.set('authorization',`Bearer ${key}`);
  return fetch(`${base}/storage/v1${path}`,{...init,headers,signal:init.signal||AbortSignal.timeout(15000)});
}
async function ensureBucket(){
  if(bucketReady)return;
  const check=await storageRaw(`/bucket/${BUCKET}`);
  if(check.ok){bucketReady=true;return;}
  if(check.status!==404){
    let detail='';try{const d=await check.json();detail=String(d?.message||d?.error||'')}catch{}
    const e=new Error(detail?`Library bucket check failed: ${detail}`:`Library bucket check failed (${check.status}).`);e.statusCode=check.status;throw e;
  }
  const create=await storageRaw('/bucket',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:BUCKET,name:BUCKET,public:false,file_size_limit:MAX_FILE_BYTES,allowed_mime_types:[...allowedTypes]})});
  if(!create.ok&&create.status!==409){
    let detail='';try{const d=await create.json();detail=String(d?.message||d?.error||'')}catch{}
    const e=new Error(detail?`Library bucket create failed: ${detail}`:`Library bucket create failed (${create.status}).`);e.statusCode=create.status;throw e;
  }
  bucketReady=true;
}
async function storageFetch(path,init={}){
  if(!path.startsWith('/bucket'))await ensureBucket();
  const res=await storageRaw(path,init);
  if(!res.ok){
    let detail='';try{const d=await res.json();detail=String(d?.message||d?.error||'')}catch{}
    const e=new Error(detail?`Library storage request failed: ${detail}`:`Library storage request failed (${res.status}).`);
    e.statusCode=res.status===404?503:res.status;throw e;
  }
  return res;
}

async function listObjects(accountId){
  const res=await storageFetch(`/object/list/${BUCKET}`,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({prefix:userPrefix(accountId),limit:MAX_ITEMS,offset:0,sortBy:{column:'created_at',order:'desc'}})
  });
  const data=await res.json().catch(()=>[]);
  return Array.isArray(data)?data.filter(x=>x&&x.id&&x.name):[];
}
async function downloadText(path){
  const res=await storageFetch(`/object/authenticated/${BUCKET}/${encodePath(path)}`,{method:'GET'});
  return (await res.text()).slice(0,MAX_FILE_BYTES);
}
async function uploadText(accountId,item,{upsert=false}={}){
  const id=safeId(item.id),name=cleanName(item.name),type=cleanType(item.type,name),text=String(item.text||'');
  const size=Buffer.byteLength(text,'utf8');
  if(size>MAX_FILE_BYTES){const e=new Error('Library text/data files must be under 1 MB.');e.statusCode=413;throw e}
  const path=objectPath(accountId,id,name);
  await storageFetch(`/object/${BUCKET}/${encodePath(path)}`,{
    method:'POST',
    headers:{'content-type':type,'x-upsert':upsert?'true':'false','cache-control':'private, max-age=0'},
    body:text
  });
  return {id,name,type,size,text,addedAt:Number(item.addedAt)||Date.now()};
}
async function removePaths(paths){
  if(!paths.length)return;
  await storageFetch(`/object/${BUCKET}`,{
    method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({prefixes:paths})
  });
}
async function listLibrary(accountId){
  const objects=await listObjects(accountId);
  const items=[];let total=0;
  for(const obj of objects){
    const parsed=parseObjectName(obj.name);if(!parsed)continue;
    const size=Number(obj.metadata?.size||0);
    if(size>MAX_FILE_BYTES||total+size>MAX_TOTAL_BYTES)continue;
    const path=`${userPrefix(accountId)}/${obj.name}`;
    const text=await downloadText(path);
    const type=cleanType(obj.metadata?.mimetype||obj.metadata?.contentType,parsed.name);
    const actualSize=size||Buffer.byteLength(text,'utf8');
    const addedAt=Date.parse(obj.created_at||obj.updated_at||'')||Date.now();
    items.push({id:parsed.id,name:parsed.name,type,size:actualSize,text,addedAt});
    total+=actualSize;
  }
  return items;
}

async function libraryHandler(req){
  try{
    const account=await accountFor(req);
    if(!account)return json(401,{ok:false,code:'AUTH_REQUIRED',error:'Sign in to use the synced Library.'});

    if(req.method==='GET'){
      return json(200,{ok:true,mode:'cloud',items:await listLibrary(account.id)});
    }
    if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed.'});

    let body={};try{body=await req.json()}catch{return json(400,{ok:false,error:'Invalid JSON.'})}
    const action=String(body.action||'upload');

    if(action==='upload'){
      const item=await uploadText(account.id,body,{upsert:false});
      return json(201,{ok:true,item});
    }
    if(action==='delete'){
      const requested=String(body.id||'');
      const objects=await listObjects(account.id);
      const hit=objects.find(x=>parseObjectName(x.name)?.id===requested);
      if(hit)await removePaths([`${userPrefix(account.id)}/${hit.name}`]);
      return json(200,{ok:true,deleted:Boolean(hit),id:requested});
    }
    if(action==='replace'){
      const incoming=Array.isArray(body.items)?body.items.slice(0,MAX_ITEMS):[];
      const normalized=[];let total=0;
      for(const raw of incoming){
        const text=String(raw?.text||''),size=Buffer.byteLength(text,'utf8');
        if(size>MAX_FILE_BYTES)throw Object.assign(new Error(`${cleanName(raw?.name)} is larger than 1 MB.`),{statusCode:413});
        total+=size;if(total>MAX_TOTAL_BYTES)throw Object.assign(new Error('Imported Library is too large.'),{statusCode:413});
        normalized.push({...raw,id:safeId(raw?.id),name:cleanName(raw?.name),type:cleanType(raw?.type,raw?.name),text,size});
      }
      const existing=await listObjects(account.id);
      await removePaths(existing.map(x=>`${userPrefix(account.id)}/${x.name}`));
      const items=[];
      for(const item of normalized)items.push(await uploadText(account.id,item,{upsert:true}));
      return json(200,{ok:true,replaced:true,items});
    }
    return json(400,{ok:false,error:'Unsupported Library action.'});
  }catch(e){
    console.error('Library API error:',e?.message||e);
    return json(e?.statusCode||500,{ok:false,error:e?.message||'Library request failed.'});
  }
}

export default async function handler(req){
  return guarded(req, libraryHandler, { bucket:'library', limit:90, windowSeconds:60 });
}

export const config={path:'/api/library'};
