import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {getStore,getDeployStore} from '@netlify/blobs';

const STORE='aethexflow-owner-secrets';
export const ALLOWED_OWNER_SECRETS=Object.freeze([
  'ADMIN_PASSWORD','OPENAI_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','OPENROUTER_API_KEY','HUGGINGFACE_API_KEY',
  'BRAVE_SEARCH_API_KEY','YOUTUBE_API_KEY','RESEND_API_KEY','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET',
  'LEMONSQUEEZY_API_KEY','LEMONSQUEEZY_WEBHOOK_SECRET','CUSTOM_AI_API_KEY',
  'AETHEX_IMAGE_API_KEY','CUSTOM_IMAGE_API_KEY','AETHEX_VIDEO_API_KEY','CUSTOM_VIDEO_API_KEY',
  'DROPBOX_APP_KEY','DROPBOX_APP_SECRET','GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET','MICROSOFT_CLIENT_ID','MICROSOFT_CLIENT_SECRET',
  'NOTION_CLIENT_ID','NOTION_CLIENT_SECRET','SLACK_CLIENT_ID','SLACK_CLIENT_SECRET','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET'
]);
function env(name){try{return globalThis.Netlify?.env?.get?.(name)||process.env[name]||''}catch{return process.env[name]||''}}
async function vaultStore(){const prod=String(env('CONTEXT')).toLowerCase()==='production';return prod?getStore(STORE,{consistency:'strong'}):getDeployStore(STORE)}
function masterKey(){const raw=env('AETHEX_MASTER_KEY');if(!raw)return null;return createHash('sha256').update(String(raw)).digest()}
function assertName(name){if(!ALLOWED_OWNER_SECRETS.includes(name))throw Object.assign(new Error('Unsupported owner secret.'),{statusCode:400})}
function encrypt(value){const key=masterKey();if(!key)throw Object.assign(new Error('AETHEX_MASTER_KEY is required once to use the Owner API vault.'),{statusCode:503});const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([cipher.update(String(value),'utf8'),cipher.final()]);const tag=cipher.getAuthTag();return {v:1,iv:iv.toString('base64'),tag:tag.toString('base64'),data:data.toString('base64'),updatedAt:new Date().toISOString()}}
function decrypt(row){if(!row?.data)return '';const key=masterKey();if(!key)return '';try{const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(row.iv,'base64'));decipher.setAuthTag(Buffer.from(row.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(row.data,'base64')),decipher.final()]).toString('utf8')}catch{return ''}}
export async function getVaultSecret(name){assertName(name);try{const store=await vaultStore();const row=await store.get(name,{type:'json'});return decrypt(row)}catch{return ''}}
export async function getRuntimeSecret(name){assertName(name);const fromVault=await getVaultSecret(name);return fromVault||String(env(name)||'')}
export async function getRuntimeSecrets(names=ALLOWED_OWNER_SECRETS){const out={};await Promise.all(names.map(async name=>{if(ALLOWED_OWNER_SECRETS.includes(name))out[name]=await getRuntimeSecret(name)}));return out}
export async function setVaultSecret(name,value){assertName(name);const v=String(value||'').trim();if(!v)throw Object.assign(new Error('Secret value cannot be empty.'),{statusCode:400});if(v.length>12000)throw Object.assign(new Error('Secret value is too large.'),{statusCode:413});const store=await vaultStore();await store.setJSON(name,encrypt(v));return {name,configured:true,source:'owner-vault'}}
export async function deleteVaultSecret(name){assertName(name);const store=await vaultStore();try{await store.delete(name)}catch{}return {name,configured:Boolean(env(name)),source:env(name)?'netlify-env':'none'}}
export async function secretStatus(){const store=await vaultStore();const rows=[];for(const name of ALLOWED_OWNER_SECRETS){let vault=false,updatedAt=null;try{const row=await store.get(name,{type:'json'});vault=Boolean(row?.data);updatedAt=row?.updatedAt||null}catch{}const environment=Boolean(env(name));rows.push({name,configured:vault||environment,source:vault?'owner-vault':environment?'netlify-env':'none',updatedAt})}return {ready:Boolean(masterKey()),items:rows}}
