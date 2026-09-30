import{state,scopedSessionKey}from'./store.js';import type{Attachment}from'./types.js';

async function jfetch(url:string,init:RequestInit={},timeoutMs=20000){
  const controller=new AbortController();
  const external=init.signal as AbortSignal|undefined;
  let timedOut=false;
  const relay=()=>controller.abort(external?.reason);
  if(external){if(external.aborted)controller.abort(external.reason);else external.addEventListener('abort',relay,{once:true});}
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},Math.max(3000,timeoutMs));
  try{
    const r=await fetch(url,{credentials:'same-origin',...init,signal:controller.signal});
    const text=await r.text();let d:any={};try{d=text?JSON.parse(text):{}}catch{d={text}}
    if(!r.ok){const e:any=new Error(d.error||d.message||`Request failed (${r.status})`);e.status=r.status;e.code=d.code;e.payload=d;throw e}
    return d;
  }catch(e){
    if((e as Error).name==='AbortError'&&timedOut)throw new Error('Request timed out. The server took too long; try again.');
    throw e;
  }finally{
    clearTimeout(timer);if(external)external.removeEventListener('abort',relay);
  }
}

function aiBody(prompt:string,messages:{role:string,content:string}[],attachments:Attachment[],toolContext=''){
  // Public chat always goes through AethexFlow's server-side gateway. Legacy
  // saved per-browser provider values must not override the Owner's route.
  return {prompt,messages,attachments,toolContext,provider:'aethex-auto',webMode:state.settings.webMode,learnFromWeb:state.settings.learnFromWeb,betaEnabled:state.settings.experimental,clientProfile:{privacyMode:state.settings.privacyMode,responseStyle:state.settings.responseStyle,language:state.settings.language,verifyAnswers:true}};
}

export async function aethexAsk(prompt:string,messages:{role:string,content:string}[],attachments:Attachment[]=[],signal?:AbortSignal,toolContext=''){
  state.settings.aiMode='aethex'; state.settings.serverProvider='auto'; state.settings.customEndpoint='';
  const d=await jfetch('/api/ai',{method:'POST',headers:{'content-type':'application/json'},signal,body:JSON.stringify(aiBody(prompt,messages,attachments,toolContext))},70000);
  return String(d.text||d.answer||d.content||'').trim()||'No response returned.';
}

export async function aethexAskStream(prompt:string,messages:{role:string,content:string}[],attachments:Attachment[]=[],signal?:AbortSignal,_onDelta?:(delta:string)=>void,toolContext=''){
  // Auto requests must use AethexFlow's owner-configured gateway. The existing
  // streaming endpoint is OpenAI-only, so do not silently change the backend.
  return aethexAsk(prompt,messages,attachments,signal,toolContext);
}

async function customAsk(prompt:string,messages:{role:string,content:string}[],signal?:AbortSignal){
  const endpoint=state.settings.customEndpoint.trim(),key=sessionStorage.getItem(scopedSessionKey('aethex.custom.key'))||'';
  if(!endpoint)throw new Error('Add your OpenAI-compatible endpoint in Settings → Advanced AI.');
  const url=endpoint.endsWith('/chat/completions')?endpoint:endpoint.replace(/\/$/,'')+'/chat/completions',model=sessionStorage.getItem(scopedSessionKey('aethex.custom.model'))||'default';
  const d=await jfetch(url,{method:'POST',headers:{'content-type':'application/json',...(key?{authorization:`Bearer ${key}`}:{})},signal,body:JSON.stringify({model,messages:[...messages,{role:'user',content:prompt}],stream:false})},70000);
  return String(d.choices?.[0]?.message?.content||d.output_text||d.text||'').trim()||'No response returned.';
}

export async function naturalSpeech(text:string,voice='marin',language='auto',speed=1,style='balanced',signal?:AbortSignal){
  const cleaned=String(text||'').trim().slice(0,4000);if(!cleaned)throw new Error('Nothing to read aloud.');
  const safeSpeed=Math.min(1.5,Math.max(.7,Number(speed)||1));
  const response=await fetch('/api/speech',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},signal,body:JSON.stringify({text:cleaned,voice,language,speed:safeSpeed,style})});
  if(!response.ok){let d:any={};try{d=await response.json()}catch{};throw new Error(d.error||`Natural voice failed (${response.status})`)}
  const type=response.headers.get('content-type')||'';if(!type.startsWith('audio/'))throw new Error('Natural voice returned an invalid audio response.');
  return response.blob();
}

export async function createLiveVoiceSession(sdp:string,clientId:string,language='auto',voice='marin',context='',history:{role:string;content:string}[]=[]){
  return jfetch('/api/live-session',{method:'POST',headers:{'content-type':'application/json','x-aethex-voice-client':clientId},body:JSON.stringify({sdp,language,voice,context:String(context||'').slice(0,14000),history:history.slice(-12)})},30000);
}

export const api={
  get:(u:string)=>jfetch(u),
  post:(u:string,b:any,timeoutMs=20000)=>jfetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)},timeoutMs),
  patch:(u:string,b:any)=>jfetch(u,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(b)}),
  del:(u:string)=>jfetch(u,{method:'DELETE'})
};
