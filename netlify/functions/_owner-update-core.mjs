import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { env as runtimeEnv } from './_runtime-secrets.mjs';

export const UPDATE_STORE='aethex-owner-updates-v1';
export const MAX_ZIP_BYTES=160*1024*1024;
export const MAX_UNPACKED_BYTES=320*1024*1024;
export const MAX_FILES=12000;
export const MAX_SINGLE_FILE_BYTES=100*1024*1024;
export const CHUNK_BYTES=2*1024*1024;
const API_VERSION='2026-03-10';
const FORBIDDEN_EXACT=new Set(['.env','.env.local','.env.production','.env.development','.env.netlify','.npmrc']);
const FORBIDDEN_PREFIX=['.git/','.netlify/','node_modules/'];

const env=runtimeEnv;
const cleanPath=(value)=>String(value||'').replace(/\\/g,'/').replace(/^\.\//,'');
export const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export function sameOriginWrite(req){const origin=req.headers.get('origin');if(!origin)return false;let expected='';try{expected=new URL(req.url).origin}catch{return false}const fetchSite=(req.headers.get('sec-fetch-site')||'').toLowerCase();return origin===expected&&(!fetchSite||['same-origin','none'].includes(fetchSite))}
export function randomId(prefix='upd'){return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(8).toString('hex')}`}
export const sha256=(data)=>crypto.createHash('sha256').update(data).digest('hex');
export function gitBlobSha(data){const body=Buffer.isBuffer(data)?data:Buffer.from(data);return crypto.createHash('sha1').update(Buffer.from(`blob ${body.length}\0`)).update(body).digest('hex')}

const cleanBranch=(v)=>String(v||'').trim().replace(/^refs\/heads\//,'');
export function updaterConfig(){
  const repo=env('AETHEX_UPDATE_GITHUB_REPO').trim();
  const token=env('AETHEX_UPDATE_GITHUB_TOKEN').trim();
  // productionBranch is the branch Netlify publishes. Installs go to stagingBranch, which never becomes
  // a production deploy (Netlify: branch deploys are 0 credits, each production deploy is 15 credits).
  const productionBranch=cleanBranch(env('AETHEX_UPDATE_GITHUB_BRANCH'))||'main';
  const stagingBranch=cleanBranch(env('AETHEX_UPDATE_STAGING_BRANCH'))||'aethex-staging';
  const directToProduction=stagingBranch===productionBranch;
  const skipStagingBuild=/^(1|true|yes|on)$/i.test(env('AETHEX_UPDATE_SKIP_STAGING_BUILD').trim());
  const publishingEnabled=/^(1|true|yes|on)$/i.test(env('AETHEX_SOURCE_PUBLISHING_ENABLED').trim());
  const apiBase=(env('AETHEX_UPDATE_GITHUB_API_BASE').trim()||'https://api.github.com').replace(/\/$/,'');
  return {repo,token,branch:stagingBranch,stagingBranch,productionBranch,directToProduction,skipStagingBuild,apiBase,configured:Boolean(repo&&token),publishingEnabled,maxZipBytes:MAX_ZIP_BYTES,chunkBytes:CHUNK_BYTES};
}

export async function updateStore(){
  const {getStore,getDeployStore}=await import('@netlify/blobs');
  const context=String(globalThis.Netlify?.context?.deploy?.context||globalThis.Netlify?.env?.get?.('CONTEXT')||process.env.CONTEXT||process.env.NETLIFY_CONTEXT||'').toLowerCase();
  return context==='production'?getStore(UPDATE_STORE,{consistency:'strong'}):getDeployStore(UPDATE_STORE);
}

function findEocd(buf){
  const min=Math.max(0,buf.length-0xffff-22);
  for(let i=buf.length-22;i>=min;i--)if(buf.readUInt32LE(i)===0x06054b50)return i;
  throw Object.assign(new Error('Invalid ZIP: central directory was not found.'),{statusCode:400});
}
function unixMode(extAttr){return (extAttr>>>16)&0xffff}
function isSymlink(extAttr){return (unixMode(extAttr)&0xf000)===0xa000}
function safeEntryName(raw){
  const name=cleanPath(raw);
  if(!name||name.includes('\0')||name.startsWith('/')||/^[A-Za-z]:\//.test(name)||name.split('/').some(x=>x==='..'))throw Object.assign(new Error(`Unsafe ZIP path: ${raw}`),{statusCode:400});
  return name;
}

export function unzipSnapshot(buffer){
  const buf=Buffer.isBuffer(buffer)?buffer:Buffer.from(buffer);
  if(buf.length>MAX_ZIP_BYTES)throw Object.assign(new Error(`Update ZIP is larger than ${Math.round(MAX_ZIP_BYTES/1048576)} MB.`),{statusCode:413});
  const eocd=findEocd(buf);
  const disk=buf.readUInt16LE(eocd+4),cdDisk=buf.readUInt16LE(eocd+6),entries=buf.readUInt16LE(eocd+10),cdSize=buf.readUInt32LE(eocd+12),cdOffset=buf.readUInt32LE(eocd+16);
  if(disk!==0||cdDisk!==0)throw Object.assign(new Error('Multi-disk ZIP files are not supported.'),{statusCode:400});
  if(entries===0xffff||cdOffset===0xffffffff||cdSize===0xffffffff)throw Object.assign(new Error('ZIP64 packages are not supported. Create a standard ZIP release package.'),{statusCode:400});
  if(entries>MAX_FILES)throw Object.assign(new Error(`Update contains too many files (${entries}; max ${MAX_FILES}).`),{statusCode:413});
  if(cdOffset+cdSize>buf.length)throw Object.assign(new Error('Invalid ZIP central directory bounds.'),{statusCode:400});
  const out=[];let pos=cdOffset,total=0;const seen=new Set();
  for(let n=0;n<entries;n++){
    if(pos+46>buf.length||buf.readUInt32LE(pos)!==0x02014b50)throw Object.assign(new Error('Invalid ZIP central directory entry.'),{statusCode:400});
    const flags=buf.readUInt16LE(pos+8),method=buf.readUInt16LE(pos+10),crc=buf.readUInt32LE(pos+16),compressed=buf.readUInt32LE(pos+20),uncompressed=buf.readUInt32LE(pos+24),nameLen=buf.readUInt16LE(pos+28),extraLen=buf.readUInt16LE(pos+30),commentLen=buf.readUInt16LE(pos+32),extAttr=buf.readUInt32LE(pos+38),localOffset=buf.readUInt32LE(pos+42);
    if(flags&1)throw Object.assign(new Error('Encrypted ZIP entries are not supported.'),{statusCode:400});
    const rawName=buf.subarray(pos+46,pos+46+nameLen).toString((flags&0x800)?'utf8':'utf8');
    const name=safeEntryName(rawName);
    pos+=46+nameLen+extraLen+commentLen;
    if(name.endsWith('/'))continue;
    if(seen.has(name))throw Object.assign(new Error(`Duplicate ZIP path: ${name}`),{statusCode:400});seen.add(name);
    if(isSymlink(extAttr))throw Object.assign(new Error(`Symlinks are not allowed in update packages: ${name}`),{statusCode:400});
    if(uncompressed>MAX_SINGLE_FILE_BYTES)throw Object.assign(new Error(`File is too large in update package: ${name}`),{statusCode:413});
    total+=uncompressed;if(total>MAX_UNPACKED_BYTES)throw Object.assign(new Error('Expanded update package is too large.'),{statusCode:413});
    if(localOffset+30>buf.length||buf.readUInt32LE(localOffset)!==0x04034b50)throw Object.assign(new Error(`Invalid local ZIP header for ${name}.`),{statusCode:400});
    const localNameLen=buf.readUInt16LE(localOffset+26),localExtraLen=buf.readUInt16LE(localOffset+28),dataStart=localOffset+30+localNameLen+localExtraLen,dataEnd=dataStart+compressed;
    if(dataEnd>buf.length)throw Object.assign(new Error(`Invalid ZIP data bounds for ${name}.`),{statusCode:400});
    const packed=buf.subarray(dataStart,dataEnd);let data;
    if(method===0)data=Buffer.from(packed);else if(method===8)data=zlib.inflateRawSync(packed,{maxOutputLength:MAX_SINGLE_FILE_BYTES});else throw Object.assign(new Error(`Unsupported ZIP compression method ${method} for ${name}.`),{statusCode:400});
    if(data.length!==uncompressed)throw Object.assign(new Error(`Size check failed for ${name}.`),{statusCode:400});
    if(crc32(data)!==crc)throw Object.assign(new Error(`Integrity check failed for ${name}.`),{statusCode:400});
    const mode=(unixMode(extAttr)&0o111)?'100755':'100644';out.push({path:name,data,mode,size:data.length,sha:gitBlobSha(data)});
  }
  return out;
}

let crcTable;
export function crc32(data){
  if(!crcTable){crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0})}
  let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;
}

export function validateSnapshot(files){
  const map=new Map(files.map(x=>[x.path,x]));
  for(const f of files){
    const lower=f.path.toLowerCase();
    if(FORBIDDEN_EXACT.has(lower)||FORBIDDEN_PREFIX.some(p=>lower.startsWith(p)))throw Object.assign(new Error(`Forbidden file in update package: ${f.path}`),{statusCode:400});
    if(/(^|\/)(?:id_rsa|id_ed25519|credentials\.json|service-account[^/]*\.json)$/i.test(f.path))throw Object.assign(new Error(`Possible secret file is not allowed: ${f.path}`),{statusCode:400});
  }
  for(const required of['package.json','netlify.toml','modern/src/app.ts','modern/src/owner.ts'])if(!map.has(required))throw Object.assign(new Error(`Update is incomplete: missing ${required}.`),{statusCode:400});
  const pkg=parseJson(map.get('package.json').data,'package.json');
  if(pkg.name!=='aethexflow-unified-web')throw Object.assign(new Error('This ZIP is not an AethexFlow release package.'),{statusCode:400});
  let manifest={};if(map.has('aethex-update.json'))manifest=parseJson(map.get('aethex-update.json').data,'aethex-update.json');
  const version=String(manifest.version||pkg.version||'').trim();if(!version)throw Object.assign(new Error('Update package has no version.'),{statusCode:400});
  if(manifest.product&&manifest.product!=='AethexFlow AI')throw Object.assign(new Error('Update manifest product mismatch.'),{statusCode:400});
  if(manifest.formatVersion&&Number(manifest.formatVersion)!==1)throw Object.assign(new Error('Unsupported update package format.'),{statusCode:400});
  return {version,manifest,pkg,fileCount:files.length,totalBytes:files.reduce((n,x)=>n+x.size,0)};
}
function parseJson(data,name){try{return JSON.parse(Buffer.from(data).toString('utf8'))}catch{throw Object.assign(new Error(`Invalid JSON in ${name}.`),{statusCode:400})}}

function apiPath(config,path){return `${config.apiBase||'https://api.github.com'}/repos/${config.repo}${path}`}
export async function githubRequest(config,path,{method='GET',body}={}){
  const response=await fetch(apiPath(config,path),{method,headers:{accept:'application/vnd.github+json',authorization:`Bearer ${config.token}`,'x-github-api-version':API_VERSION,'user-agent':'AethexFlow-Updater',...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const text=await response.text();let data={};try{data=text?JSON.parse(text):{}}catch{data={message:text}}
  if(!response.ok)throw Object.assign(new Error(`GitHub ${method} ${path} failed (${response.status}): ${data.message||'request failed'}`),{statusCode:response.status===401||response.status===403?503:502,upstreamStatus:response.status});
  return data;
}
export async function currentGitState(config,branchName=config.branch){
  const branchPath=String(branchName).split('/').map(encodeURIComponent).join('/');
  const ref=await githubRequest(config,`/git/ref/heads/${branchPath}`);const head=ref.object?.sha;if(!head)throw new Error('GitHub branch head was not returned.');
  const commit=await githubRequest(config,`/git/commits/${head}`);const treeSha=commit.tree?.sha;if(!treeSha)throw new Error('GitHub commit tree was not returned.');
  const tree=await githubRequest(config,`/git/trees/${treeSha}?recursive=1`);if(tree.truncated)throw new Error('Repository tree is too large for safe updater operation.');
  const files=new Map((tree.tree||[]).filter(x=>x.type==='blob').map(x=>[x.path,{sha:x.sha,mode:x.mode||'100644'}]));
  return {head,treeSha,files};
}
export async function ensureStagingBranch(config){
  if(config.directToProduction)return {created:false,direct:true};
  const enc=(b)=>String(b).split('/').map(encodeURIComponent).join('/');
  try{await githubRequest(config,`/git/ref/heads/${enc(config.stagingBranch)}`);return {created:false}}
  catch(e){if(e?.upstreamStatus!==404)throw e}
  const prod=await githubRequest(config,`/git/ref/heads/${enc(config.productionBranch)}`);const sha=prod.object?.sha;
  if(!sha)throw new Error('Production branch head was not returned; cannot create the staging branch.');
  await githubRequest(config,'/git/refs',{method:'POST',body:{ref:`refs/heads/${config.stagingBranch}`,sha}});
  return {created:true,from:sha};
}
export async function branchSummary(config){
  const prod=await currentGitState(config,config.productionBranch);
  if(config.directToProduction)return {productionCommit:prod.head,stagingCommit:prod.head,pending:false};
  let stage;try{stage=await currentGitState(config,config.stagingBranch)}catch(e){if(e?.upstreamStatus===404)return {productionCommit:prod.head,stagingCommit:null,pending:false};throw e}
  return {productionCommit:prod.head,stagingCommit:stage.head,pending:stage.treeSha!==prod.treeSha};
}
export async function promoteToProduction(config){
  if(config.directToProduction)throw Object.assign(new Error('Staging and production branches are the same; there is nothing to promote.'),{statusCode:409});
  const enc=(b)=>String(b).split('/').map(encodeURIComponent).join('/');
  const prod=await currentGitState(config,config.productionBranch);const stage=await currentGitState(config,config.stagingBranch);
  if(stage.treeSha===prod.treeSha)throw Object.assign(new Error('Staging has no changes compared with production.'),{statusCode:409});
  // Commit message deliberately has NO skip marker so Netlify builds exactly one production deploy.
  const commit=await githubRequest(config,'/git/commits',{method:'POST',body:{message:`AethexFlow release promoted from ${config.stagingBranch} (${stage.head.slice(0,12)})`,tree:stage.treeSha,parents:[prod.head]}});
  await githubRequest(config,`/git/refs/heads/${enc(config.productionBranch)}`,{method:'PATCH',body:{sha:commit.sha,force:false}});
  return {previousCommit:prod.head,newCommit:commit.sha,tree:stage.treeSha,stagingCommit:stage.head};
}
export async function commitSnapshot(config,files,version,onProgress=async()=>{}){
  await ensureStagingBranch(config);
  const current=await currentGitState(config);let changed=0,uploaded=0;const entries=[];
  for(let i=0;i<files.length;i++){
    const file=files[i],existing=current.files.get(file.path);let sha=file.sha;
    if(!existing||existing.sha!==sha){changed++;const blob=await githubRequest(config,'/git/blobs',{method:'POST',body:{content:file.data.toString('base64'),encoding:'base64'}});sha=blob.sha;uploaded++;}
    entries.push({path:file.path,mode:file.mode||existing?.mode||'100644',type:'blob',sha});
    if(i%20===0||i===files.length-1)await onProgress({phase:'uploading-git-objects',processed:i+1,total:files.length,changed,uploaded});
  }
  const tree=await githubRequest(config,'/git/trees',{method:'POST',body:{tree:entries}});
  const commit=await githubRequest(config,'/git/commits',{method:'POST',body:{message:`AethexFlow update ${version}${config.skipStagingBuild&&!config.directToProduction?' [skip netlify]':''}`,tree:tree.sha,parents:[current.head]}});
  const branchPath=config.branch.split('/').map(encodeURIComponent).join('/');
  await githubRequest(config,`/git/refs/heads/${branchPath}`,{method:'PATCH',body:{sha:commit.sha,force:false}});
  return {previousCommit:current.head,newCommit:commit.sha,tree:tree.sha,changedFiles:changed,uploadedBlobs:uploaded,totalFiles:files.length};
}
export async function rollbackCommit(config,targetCommit,onProgress=async()=>{}){
  const current=await currentGitState(config);if(current.head===targetCommit)throw Object.assign(new Error('That release is already at the branch head.'),{statusCode:409});
  await onProgress({phase:'reading-backup'});const target=await githubRequest(config,`/git/commits/${encodeURIComponent(targetCommit)}`);if(!target.tree?.sha)throw new Error('Rollback target tree was not returned.');
  const commit=await githubRequest(config,'/git/commits',{method:'POST',body:{message:`AethexFlow rollback to ${targetCommit.slice(0,12)}${config.skipStagingBuild&&!config.directToProduction?' [skip netlify]':''}`,tree:target.tree.sha,parents:[current.head]}});
  const branchPath=config.branch.split('/').map(encodeURIComponent).join('/');await githubRequest(config,`/git/refs/heads/${branchPath}`,{method:'PATCH',body:{sha:commit.sha,force:false}});
  return {previousCommit:current.head,newCommit:commit.sha,targetCommit,tree:target.tree.sha};
}

export async function readHistory(store){return (await store.get('history.json',{type:'json'}))||[]}
export async function appendHistory(store,entry){const rows=await readHistory(store);rows.unshift(entry);await store.setJSON('history.json',rows.slice(0,30));return rows.slice(0,30)}
export async function setJob(store,job){await store.setJSON(`jobs/${job.id}.json`,job);await store.setJSON('latest-job.json',job);return job}
export async function getJob(store,id){return id?await store.get(`jobs/${id}.json`,{type:'json'}):await store.get('latest-job.json',{type:'json'})}
export async function cleanupUpload(store,uploadId,totalChunks){for(let i=0;i<Number(totalChunks||0);i++)await store.delete(`uploads/${uploadId}/chunks/${String(i).padStart(5,'0')}`);await store.delete(`uploads/${uploadId}/meta.json`)}
