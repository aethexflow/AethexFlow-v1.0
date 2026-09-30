import crypto from 'node:crypto';
import { guarded, jsonResponse } from './_http-guard.mjs';
import { requireAccount } from './_auth-middleware.mjs';
import { encryptToken } from './_token-vault.mjs';

const env=n=>String(globalThis.Netlify?.env?.get?.(n)||process.env[n]||'');
const memory=globalThis.__AETHEX_USER_TOOL_LINKS_QA_STORE||(globalThis.__AETHEX_USER_TOOL_LINKS_QA_STORE=new Map());
const STORE='aethex-user-tool-links-v1';
const now=()=>new Date().toISOString();
const slugify=v=>String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'').slice(0,80);
const indexKey=id=>`account/${id}/links/index.json`;
const linkKey=(id,linkId)=>`account/${id}/links/${linkId}.json`;
function qa(){return env('QA_USER_TOOL_LINKS_STORE')==='memory'||env('QA_ACCOUNT_STORE')==='memory'}
async function store(){const { getStore } = await import('@netlify/blobs');return getStore({ name:STORE, consistency:'strong' });}
async function getJSON(k){if(qa())return structuredClone(memory.get(k)||null);return (await store()).get(k,{type:'json',consistency:'strong'});}
async function setJSON(k,v){if(qa()){memory.set(k,structuredClone(v));return v;}await (await store()).setJSON(k,v);return v;}
async function deleteKey(k){if(qa()){memory.delete(k);return;}await (await store()).delete(k);}
function publicLink(x){return x?{id:x.id,toolName:x.toolName,toolSlug:x.toolSlug,authType:'aethex-native',credentialStatus:'no external credential',paymentMode:'aethex-native',createdAt:x.createdAt,updatedAt:x.updatedAt,status:x.status||'ready'}:null}
async function listLinks(accountId){const ids=await getJSON(indexKey(accountId))||[];const out=[];for(const id of ids){const v=await getJSON(linkKey(accountId,id));if(v)out.push(publicLink(v));}return out.sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));}
async function upsertLink(account,body){const name=String(body.toolName||body.name||'').trim().slice(0,120);const prompt=String(body.nativePrompt||'').trim().slice(0,6000);if(!name||!prompt){const e=new Error('toolName and nativePrompt are required.');e.statusCode=400;throw e;}const id=body.id||crypto.randomUUID();if(body.endpoint||body.url||body.secret||body.apiKey||body.api_key||body.authType){const e=new Error('External endpoints and credentials are disabled. Use a native Aethex capability.');e.statusCode=400;throw e;}const prior=await getJSON(linkKey(account.id,id));const next={...(prior||{}),id,accountId:account.id,ownerEmail:account.email,toolName:name,toolSlug:'aethex-native',nativePrompt:prompt,authType:'aethex-native',credentialEnc:null,status:'ready',updatedAt:now(),createdAt:prior?.createdAt||now()};await setJSON(linkKey(account.id,id),next);const ids=await getJSON(indexKey(account.id))||[];if(!ids.includes(id))await setJSON(indexKey(account.id),[id,...ids].slice(0,100));return publicLink(next);}
async function removeLink(account,body){const id=String(body.id||body.linkId||'');if(!id){const e=new Error('link id required.');e.statusCode=400;throw e;}await deleteKey(linkKey(account.id,id));const ids=await getJSON(indexKey(account.id))||[];await setJSON(indexKey(account.id),ids.filter(x=>x!==id));return {removed:true,id};}

async function handlerInner(req){
  const { account } = await requireAccount(req);
  if(req.method==='GET')return jsonResponse(req,200,{ok:true,links:await listLinks(account.id)});
  if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body=await req.json().catch(()=>null);if(!body||typeof body!=='object')return jsonResponse(req,400,{ok:false,error:'Valid JSON body required.'});
  const action=String(body.action||'link');
  if(action==='remove')return jsonResponse(req,200,{ok:true,removed:await removeLink(account,body)});
  if(action==='test')return jsonResponse(req,200,{ok:true,status:'waiting',message:'Link saved; live external tool execution is gated until explicit run/permission is implemented.'});
  const link=await upsertLink(account,body);return jsonResponse(req,200,{ok:true,link});
}

export default async function handler(req){return guarded(req,handlerInner,{bucket:'user-tool-links',limit:80,windowSeconds:60});}
export const config={path:['/api/user/tool-links']};
export function __clearQaUserToolLinksStore(){memory.clear();}
