const CONNECTORS_DISABLED = true;
const { safety }=require('./_safety-cjs');
const L=require('./connector-lib');
const A=require('./_connector-approval');

function safeText(v,max=200000){return String(v??'').slice(0,max)}
function oneLine(v,max=120){return String(v??'').replace(/[\r\n]+/g,' ').slice(0,max)}
function b64url(v){return Buffer.from(String(v),'utf8').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function textOrJson(r){const raw=await r.text();let d;try{d=JSON.parse(raw)}catch{d=raw}if(!r.ok)throw new Error(typeof d==='string'?d:(d.message||d.error_summary||d.error?.message||`HTTP ${r.status}`));return d}
async function authSession(event,p){const ctx=await L.readSession(event,p);if(!ctx)throw Object.assign(new Error('Connector is not connected for the active account'),{status:401});const keys=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets();const rr=await L.refresh(p,ctx.session,keys);if(rr.changed)await L.persistRefreshed(p,ctx,rr.session);return {session:rr.session,changed:rr.changed}}
// Token refresh updates the private encrypted store, not the browser cookie.
function requireConfirm(params,label){if(!params.confirm)throw Object.assign(new Error(`Confirmation required for ${label}`),{status:409})}
function textFromGmailPayload(payload){
  const out=[]; const walk=(part)=>{ if(!part)return; const body=part.body?.data; const mime=part.mimeType||''; if(body&&(mime.startsWith('text/plain')||!mime))out.push(Buffer.from(body.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8')); (part.parts||[]).forEach(walk); };
  walk(payload); return safeText(out.join('\n').trim(),200000);
}
async function google(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`};
  if(action==='list'||action==='search'){
    const qp=new URLSearchParams({pageSize:String(Math.min(100,Math.max(1,Number(params.limit)||30))),fields:'files(id,name,mimeType,modifiedTime,size,webViewLink,parents)',orderBy:'modifiedTime desc'});
    let q='trashed = false';if(action==='search'&&params.query){const x=String(params.query).replace(/\\/g,'\\\\').replace(/'/g,"\\'");q+=` and name contains '${x}'`;}qp.set('q',q);
    const d=await textOrJson(await fetch(`https://www.googleapis.com/drive/v3/files?${qp}`,{headers:H}));return {items:d.files||[]};
  }
  if(action==='read'){
    const id=encodeURIComponent(params.id||'');if(!id)throw new Error('Drive file id required');const meta=await textOrJson(await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType,modifiedTime,size,webViewLink`,{headers:H}));
    let url=`https://www.googleapis.com/drive/v3/files/${id}?alt=media`;if(meta.mimeType==='application/vnd.google-apps.document')url=`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=text%2Fplain`;else if(meta.mimeType==='application/vnd.google-apps.spreadsheet')url=`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=text%2Fcsv`;else if(meta.mimeType==='application/vnd.google-apps.presentation')url=`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=text%2Fplain`;
    const r=await fetch(url,{headers:H});if(!r.ok)throw new Error(`Drive read failed: ${r.status}`);return {item:meta,content:safeText(await r.text())};
  }
  if(action==='begin_video_upload'){
    const name=oneLine(params.name||'AethexFlow-short.mp4',220),mimeType=String(params.mimeType||'video/mp4').slice(0,120),size=Math.max(1,Number(params.size)||0);
    if(!/\.mp4$/i.test(name))throw new Error('Drive video upload requires an MP4 filename.');
    if(size>5*1024*1024*1024)throw new Error('Drive video upload is limited to 5 GB per file in this workflow.');
    const meta={name,mimeType};if(params.folderId)meta.parents=[String(params.folderId).slice(0,180)];
    const r=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',{method:'POST',headers:{...H,'content-type':'application/json; charset=UTF-8','X-Upload-Content-Type':mimeType,'X-Upload-Content-Length':String(size)},body:JSON.stringify(meta)});
    if(!r.ok){const d=await r.text();throw new Error('Drive resumable upload session failed: '+r.status+' '+d.slice(0,300));}
    const uploadUrl=r.headers.get('location');if(!uploadUrl)throw new Error('Drive did not return a resumable upload URL.');
    return {upload:{uploadUrl,name,mimeType,size}};
  }
  if(action==='upload_text'){
    requireConfirm(params,'Drive upload'); const name=oneLine(params.name||'AethexFlow note.txt');const body=safeText(params.content||'',500000);const boundary='ax'+Date.now();const multipart=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name,mimeType:'text/plain'})}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${body}\r\n--${boundary}--`;
    return {item:await textOrJson(await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',{method:'POST',headers:{...H,'content-type':`multipart/related; boundary=${boundary}`},body:multipart}))};
  }
  throw new Error('Unsupported Google Drive action');
}
async function gmail(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`};
  if(action==='list'||action==='search'){
    const qp=new URLSearchParams({maxResults:String(Math.min(50,Math.max(1,Number(params.limit)||20)))}); if(params.query)qp.set('q',String(params.query));
    const d=await textOrJson(await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${qp}`,{headers:H}));
    const items=[]; for(const m of (d.messages||[]).slice(0,Math.min(10,Number(params.previewLimit)||10))){try{const md=await textOrJson(await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,{headers:H}));const headers=Object.fromEntries((md.payload?.headers||[]).map(h=>[String(h.name).toLowerCase(),h.value]));items.push({id:m.id,threadId:m.threadId||md.threadId,snippet:md.snippet||'',subject:headers.subject||'(no subject)',from:headers.from||'',date:headers.date||''});}catch{items.push(m)}}
    return {items, nextPageToken:d.nextPageToken||null};
  }
  if(action==='read'){
    const id=String(params.id||'');if(!id)throw new Error('Gmail message id required');const d=await textOrJson(await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`,{headers:H}));const headers=Object.fromEntries((d.payload?.headers||[]).map(h=>[String(h.name).toLowerCase(),h.value]));return {item:{id:d.id,threadId:d.threadId,subject:headers.subject||'',from:headers.from||'',to:headers.to||'',date:headers.date||'',snippet:d.snippet||''},content:textFromGmailPayload(d.payload)||d.snippet||''};
  }
  if(action==='draft_email'||action==='send_email'){
    requireConfirm(params,action==='send_email'?'Gmail send':'Gmail draft'); const to=oneLine(params.to||'',320),subject=oneLine(params.subject||params.name||'AethexFlow message',180); if(!to)throw new Error('Gmail recipient required'); const msg=`To: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${safeText(params.content||'',500000)}`;
    const url=action==='send_email'?'https://gmail.googleapis.com/gmail/v1/users/me/messages/send':'https://gmail.googleapis.com/gmail/v1/users/me/drafts'; const body=action==='send_email'?{raw:b64url(msg)}:{message:{raw:b64url(msg)}};
    return {item:await textOrJson(await fetch(url,{method:'POST',headers:{...H,'content-type':'application/json'},body:JSON.stringify(body)}))};
  }
  throw new Error('Unsupported Gmail action');
}
async function dropbox(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`,'content-type':'application/json'};
  if(action==='list'){const d=await textOrJson(await fetch('https://api.dropboxapi.com/2/files/list_folder',{method:'POST',headers:H,body:JSON.stringify({path:params.path||'',limit:Math.min(100,Math.max(1,Number(params.limit)||30))})}));return {items:d.entries||[]};}
  if(action==='search'){const d=await textOrJson(await fetch('https://api.dropboxapi.com/2/files/search_v2',{method:'POST',headers:H,body:JSON.stringify({query:String(params.query||''),options:{max_results:Math.min(100,Math.max(1,Number(params.limit)||30))}})}));return {items:(d.matches||[]).map(x=>x.metadata?.metadata||x.metadata).filter(Boolean)};}
  if(action==='read'){const p=String(params.path||'');if(!p)throw new Error('Dropbox path required');const r=await fetch('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{authorization:`Bearer ${s.access_token}`,'Dropbox-API-Arg':JSON.stringify({path:p})}});if(!r.ok)throw new Error(`Dropbox read failed: ${r.status}`);return {item:JSON.parse(r.headers.get('dropbox-api-result')||'{}'),content:safeText(await r.text())};}
  if(action==='upload_text'){requireConfirm(params,'Dropbox upload');let p=String(params.path||'/AethexFlow-note.txt');if(!p.startsWith('/'))p='/'+p;const r=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{authorization:`Bearer ${s.access_token}`,'content-type':'application/octet-stream','Dropbox-API-Arg':JSON.stringify({path:p,mode:'add',autorename:true,mute:false})},body:safeText(params.content||'',500000)});return {item:await textOrJson(r)};}
  throw new Error('Unsupported Dropbox action');
}
async function github(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`,accept:'application/vnd.github+json','x-github-api-version':'2022-11-28','user-agent':'AethexFlow-AI'};
  if(action==='list'){const d=await textOrJson(await fetch(`https://api.github.com/user/repos?per_page=${Math.min(100,Math.max(1,Number(params.limit)||30))}&sort=updated`,{headers:H}));return {items:d.map(x=>({id:x.id,name:x.full_name,private:x.private,updated_at:x.updated_at,html_url:x.html_url,default_branch:x.default_branch}))};}
  if(action==='search'){const q=String(params.query||'').toLowerCase();const d=await textOrJson(await fetch(`https://api.github.com/user/repos?per_page=100&sort=updated`,{headers:H}));return {items:d.filter(x=>!q||String(x.full_name||'').toLowerCase().includes(q)).slice(0,Math.min(100,Math.max(1,Number(params.limit)||30))).map(x=>({id:x.id,name:x.full_name,private:x.private,updated_at:x.updated_at,html_url:x.html_url,default_branch:x.default_branch}))};}
  if(action==='read'){const repo=String(params.repo||''),path=String(params.path||'');if(!repo)throw new Error('GitHub repo required');const q=params.ref?`?ref=${encodeURIComponent(params.ref)}`:'';const d=await textOrJson(await fetch(`https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}${q}`,{headers:H}));if(Array.isArray(d))return {items:d.map(x=>({name:x.name,path:x.path,type:x.type,sha:x.sha,html_url:x.html_url}))};const content=d.content?Buffer.from(d.content.replace(/\n/g,''),'base64').toString('utf8'):'';return {item:{name:d.name,path:d.path,sha:d.sha,html_url:d.html_url,type:d.type},content:safeText(content)};}
  if(action==='write_file'){requireConfirm(params,'GitHub write');const repo=String(params.repo||''),path=String(params.path||'');if(!repo||!path)throw new Error('GitHub repo and path required');const body={message:oneLine(params.message||`Update ${path} via AethexFlow`),content:Buffer.from(safeText(params.content||'',500000),'utf8').toString('base64')};if(params.sha)body.sha=params.sha;if(params.branch)body.branch=params.branch;return {item:await textOrJson(await fetch(`https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,{method:'PUT',headers:{...H,'content-type':'application/json'},body:JSON.stringify(body)}))};}
  throw new Error('Unsupported GitHub action');
}
async function onedrive(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`};
  if(action==='list'){const d=await textOrJson(await fetch(`https://graph.microsoft.com/v1.0/me/drive/root/children?$top=${Math.min(200,Math.max(1,Number(params.limit)||30))}`,{headers:H}));return {items:(d.value||[]).map(x=>({id:x.id,name:x.name,size:x.size,webUrl:x.webUrl,lastModifiedDateTime:x.lastModifiedDateTime,file:x.file,folder:x.folder}))};}
  if(action==='search'){const q=encodeURIComponent(String(params.query||''));const d=await textOrJson(await fetch(`https://graph.microsoft.com/v1.0/me/drive/root/search(q='${q}')?$top=${Math.min(200,Math.max(1,Number(params.limit)||30))}`,{headers:H}));return {items:(d.value||[]).map(x=>({id:x.id,name:x.name,size:x.size,webUrl:x.webUrl,lastModifiedDateTime:x.lastModifiedDateTime,file:x.file,folder:x.folder}))};}
  if(action==='read'){const id=String(params.id||'');if(!id)throw new Error('OneDrive item id required');const r=await fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(id)}/content`,{headers:H});if(!r.ok)throw new Error(`OneDrive read failed: ${r.status}`);return {item:{id},content:safeText(await r.text())};}
  if(action==='upload_text'){requireConfirm(params,'OneDrive upload');const name=encodeURIComponent(oneLine(params.name||'AethexFlow note.txt'));const r=await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${name}:/content`,{method:'PUT',headers:{...H,'content-type':'text/plain; charset=utf-8'},body:safeText(params.content||'',500000)});return {item:await textOrJson(r)};}
  throw new Error('Unsupported OneDrive action');
}
async function notion(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`,'content-type':'application/json','notion-version':'2022-06-28'};
  if(action==='list'||action==='search'){const body={page_size:Math.min(100,Math.max(1,Number(params.limit)||30)),sort:{direction:'descending',timestamp:'last_edited_time'}};if(action==='search'&&params.query)body.query=String(params.query);const d=await textOrJson(await fetch('https://api.notion.com/v1/search',{method:'POST',headers:H,body:JSON.stringify(body)}));return {items:(d.results||[]).map(x=>({id:x.id,object:x.object,url:x.url,last_edited_time:x.last_edited_time,title:(x.properties?.title?.title||x.properties?.Name?.title||[]).map(t=>t.plain_text).join('')||x.url||'Untitled'}))};}
  if(action==='read'){const id=String(params.id||'');if(!id)throw new Error('Notion page/block id required');const page=await textOrJson(await fetch(`https://api.notion.com/v1/pages/${encodeURIComponent(id)}`,{headers:H}));const blocks=await textOrJson(await fetch(`https://api.notion.com/v1/blocks/${encodeURIComponent(id)}/children?page_size=100`,{headers:H}));const text=(blocks.results||[]).map(b=>{const rt=b[b.type]?.rich_text||[];return rt.map(x=>x.plain_text||'').join('')}).filter(Boolean).join('\n');return {item:{id:page.id,url:page.url,last_edited_time:page.last_edited_time},content:safeText(text)};}
  if(action==='create_page'){requireConfirm(params,'Notion create');if(!params.parentId)throw new Error('Notion parent page id required');const title=oneLine(params.title||'AethexFlow note'),content=safeText(params.content||'',50000);const body={parent:{page_id:params.parentId},properties:{title:{title:[{text:{content:title}}]}},children:content?[{object:'block',type:'paragraph',paragraph:{rich_text:[{type:'text',text:{content}}]}}]:[]};return {item:await textOrJson(await fetch('https://api.notion.com/v1/pages',{method:'POST',headers:H,body:JSON.stringify(body)}))};}
  throw new Error('Unsupported Notion action');
}
async function slack(action,params,s){
  const H={authorization:`Bearer ${s.access_token}`,'content-type':'application/x-www-form-urlencoded'};
  if(action==='list'){const d=await textOrJson(await fetch(`https://slack.com/api/conversations.list?limit=${Math.min(200,Math.max(1,Number(params.limit)||50))}&types=public_channel,private_channel,im,mpim`,{headers:{authorization:H.authorization}}));if(!d.ok)throw new Error(d.error||'Slack list failed');return {items:(d.channels||[]).map(x=>({id:x.id,name:x.name||x.user||x.id,is_private:x.is_private,num_members:x.num_members,updated:x.updated}))};}
  if(action==='search'){const q=encodeURIComponent(String(params.query||''));const d=await textOrJson(await fetch(`https://slack.com/api/search.messages?query=${q}&count=${Math.min(100,Math.max(1,Number(params.limit)||20))}`,{headers:{authorization:H.authorization}}));if(!d.ok)throw new Error(d.error||'Slack search failed');return {items:(d.messages?.matches||[]).map(x=>({id:x.ts,channel:x.channel?.id||x.channel_name,name:x.channel?.name||x.channel_name,text:safeText(x.text,1000),permalink:x.permalink,user:x.user_name||x.username}))};}
  if(action==='read'){const channel=String(params.channel||params.id||'');if(!channel)throw new Error('Slack channel id required');const d=await textOrJson(await fetch(`https://slack.com/api/conversations.history?channel=${encodeURIComponent(channel)}&limit=${Math.min(100,Math.max(1,Number(params.limit)||20))}`,{headers:{authorization:H.authorization}}));if(!d.ok)throw new Error(d.error||'Slack history failed');return {item:{channel},content:safeText((d.messages||[]).map(m=>`${m.user||m.username||'user'}: ${m.text||''}`).join('\n'))};}
  if(action==='post_message'){requireConfirm(params,'Slack post');const channel=String(params.channel||params.id||'');if(!channel)throw new Error('Slack channel id required');const d=await textOrJson(await fetch('https://slack.com/api/chat.postMessage',{method:'POST',headers:{authorization:H.authorization,'content-type':'application/json'},body:JSON.stringify({channel,text:safeText(params.content||params.text||'',40000)})}));if(!d.ok)throw new Error(d.error||'Slack post failed');return {item:d};}
  throw new Error('Unsupported Slack action');
}
async function discord(action,params,s){
  const userH={authorization:`Bearer ${s.access_token}`};
  if(action==='list'||action==='search'){const d=await textOrJson(await fetch('https://discord.com/api/users/@me/guilds',{headers:userH}));const q=String(params.query||'').toLowerCase();return {items:(Array.isArray(d)?d:[]).filter(x=>!q||String(x.name||'').toLowerCase().includes(q)).slice(0,Math.min(100,Math.max(1,Number(params.limit)||30))).map(x=>({id:x.id,name:x.name,owner:x.owner,permissions:x.permissions,icon:x.icon}))};}
  if(action==='read'){const id=String(params.id||'');if(!id)throw new Error('Discord guild id required');return {item:{id},content:'Discord OAuth provides identity/guild visibility. Channel message read requires a bot connector and explicit server permissions.'};}
  if(action==='post_message'){requireConfirm(params,'Discord post');const token=process.env.DISCORD_BOT_TOKEN;if(!token)throw new Error('DISCORD_BOT_TOKEN is required for Discord channel posts');const channel=String(params.channel||params.id||'');if(!channel)throw new Error('Discord channel id required');const d=await textOrJson(await fetch(`https://discord.com/api/channels/${encodeURIComponent(channel)}/messages`,{method:'POST',headers:{authorization:`Bot ${token}`,'content-type':'application/json','user-agent':'AethexFlow-AI'},body:JSON.stringify({content:safeText(params.content||params.text||'',1900)})}));return {item:d};}
  throw new Error('Unsupported Discord action');
}
const HANDLERS={'google-drive':google,gmail,dropbox,github,onedrive,notion,slack,discord};
exports.handler=async(event)=>{
const safetyState=await safety('connectors');if(!safetyState.allowed)return L.json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Connector actions are disabled.`,safety:safetyState});
  if(event.httpMethod!=='POST')return L.json(405,{error:'POST only'});
  let b={};try{b=JSON.parse(event.body||'{}')}catch{return L.json(400,{error:'Invalid JSON'})}
  const p=String(b.provider||''),action=String(b.action||'list'),params=b.params||{};if(!L.PROVIDERS.includes(p))return L.json(400,{error:'Unsupported connector'});
  if(L.PROVIDER_META[p]?.writeActions?.includes(action)){const approved=await A.consume(event,b.approvalToken,p,action,params);if(!approved)return L.json(409,{ok:false,code:'ACTION_APPROVAL_REQUIRED',error:'A valid one-use approval token is required for this connected-service write.'});params.confirm=true;}
  try{const rr=await authSession(event,p);const result=await HANDLERS[p](action,params,rr.session);return L.json(200,{ok:true,provider:p,action,...result})}catch(e){return L.json(e.status||500,{error:e.status===401?'Connector is not connected for this account.':'Connector action failed.',provider:p,action})}
};
