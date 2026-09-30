import { hashEmail } from './_account-core.mjs';
const env=n=>String(globalThis.Netlify?.env?.get?.(n)||process.env[n]||'');
const emailKey=e=>`by-email/${hashEmail(e)}.json`, idKey=id=>`by-id/${id}.json`;
const memory=globalThis.__AETHEX_ACCOUNT_QA_STORE||(globalThis.__AETHEX_ACCOUNT_QA_STORE=new Map());
async function realStore(){const {getStore}=await import('@netlify/blobs');return getStore({name:'aethex-accounts-v1',consistency:'strong'})}
function qa(){return env('QA_ACCOUNT_STORE')==='memory'}
export async function getAccountByEmail(email){if(qa())return structuredClone(memory.get(emailKey(email))||null);const s=await realStore();return s.get(emailKey(email),{type:'json',consistency:'strong'})}
export async function getAccountById(id){if(qa())return structuredClone(memory.get(idKey(id))||null);const s=await realStore();return s.get(idKey(id),{type:'json',consistency:'strong'})}
export async function putAccount(a,{onlyIfNew=false}={}){if(qa()){const ek=emailKey(a.email);if(onlyIfNew&&memory.has(ek))return false;memory.set(ek,structuredClone(a));memory.set(idKey(a.id),structuredClone(a));return true}const s=await realStore();if(onlyIfNew){const res=await s.setJSON(emailKey(a.email),a,{onlyIfNew:true});if(!res.modified)return false}else await s.setJSON(emailKey(a.email),a);await s.setJSON(idKey(a.id),a);return true}
export async function updateAccount(a){const next={...a,updatedAt:new Date().toISOString()};await putAccount(next);return next}
export function __clearQaAccountStore(){if(qa())memory.clear()}
