import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const { safety }=require('./_safety-cjs.js');
const { authorize }=require('./ai-lib/http.js');
const { BASE_SYSTEM }=require('./ai-lib/providers.js');
const { shouldSearch }=require('./ai-lib/search.js');
const { planAIRequest }=require('./ai-lib/orchestrator.js');
const { secretPresent }=require('./ai-lib/honesty.js');
const { retrieveKnowledge }=require('./knowledge-lib.js');

const suspiciousSecret=/(-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk|AIza|ghp|github_pat|xox[baprs])-[-A-Za-z0-9_]{12,}\b|\bpassword\s*[:=]\s*\S{6,})/i;
function json(status,body){return Response.json(body,{status,headers:{'cache-control':'no-store'}})}
function eventLike(req){return {httpMethod:req.method,headers:Object.fromEntries(req.headers.entries())}}
function textAttachmentContext(attachments=[]){const items=attachments.filter(a=>!/^image\//.test(a.type||'')&&typeof a.text==='string').slice(0,5);return items.length?'\n\nAttached text files:\n'+items.map(a=>`--- ${a.name||'file'} ---\n${a.text.slice(0,30000)}`).join('\n'):''}
function fileParts(attachments=[]){const out=[];for(const a of attachments.slice(0,5)){if(/^image\//.test(a.type||'')&&/^data:image\//.test(a.data||'')){out.push({type:'input_image',image_url:a.data,detail:'auto'});continue}if(typeof a.data==='string'&&/^data:[^;]+;base64,/.test(a.data)&&a.name){const item={type:'input_file',filename:String(a.name).slice(0,180),file_data:a.data};if(/pdf/i.test(a.type||'')||/\.pdf$/i.test(a.name||''))item.detail='auto';out.push(item)}}return out}
function emit(controller,encoder,obj){controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`))}

export default async function(req){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed'});
  const safetyState=await safety('ai');if(!safetyState.allowed)return json(503,{ok:false,error:`AethexFlow AI is ${safetyState.state}.`});
  const auth=authorize(eventLike(req),['ai']);if(!auth.ok)return json(auth.statusCode,{ok:false,error:auth.message});
  let body;try{body=await req.json()}catch{return json(400,{ok:false,error:'Invalid JSON body.'})}
  const prompt=String(body?.prompt||'').trim(),attachments=Array.isArray(body?.attachments)?body.attachments.slice(0,5):[];
  if(!prompt&&!attachments.length)return json(400,{ok:false,error:'Prompt or attachment required.'});
  if(prompt.length>20000)return json(413,{ok:false,error:'Prompt is too large.'});
  if(suspiciousSecret.test(prompt)||secretPresent(prompt)||attachments.some(a=>secretPresent(a?.text)||secretPresent(a?.data)))return json(409,{ok:false,error:'Sensitive-looking content is blocked from cloud routing.'});
  const requestedProvider=body?.provider||'aethex-auto';
  // The streaming implementation below is OpenAI-specific; auto must not
  // bypass owner routing and forward content to OpenAI implicitly.
  if(requestedProvider!=='openai')return json(409,{ok:false,code:'STREAM_FALLBACK',error:'AethexFlow Auto uses its owner-configured AI gateway.'});
  let ownerRuntime={};try{ownerRuntime=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig()}catch{}
  if(ownerRuntime?.ai?.streaming===false)return json(409,{ok:false,code:'STREAM_FALLBACK',error:'Streaming is disabled by the owner; using the standard AI gateway.'});
  const clientProfile=body?.clientProfile&&typeof body.clientProfile==='object'?body.clientProfile:{};
  const clientStyle=['concise','balanced','detailed'].includes(clientProfile.responseStyle)?clientProfile.responseStyle:'balanced';
  const clientLanguage=['auto','ur','en'].includes(clientProfile.language)?clientProfile.language:'auto';
  const clientPreferenceContext=`User preference: response style ${clientStyle}; language ${clientLanguage}.`;
  let webMode=['on','off','auto'].includes(body?.webMode)?body.webMode:(ownerRuntime?.ai?.webMode||'auto');if(safetyState.state==='SAFE_MODE')webMode='off';
  const plan=planAIRequest({prompt,messages:body?.messages,requestedProvider,webMode,toolContext:body?.toolContext,attachments,authMode:auth.mode,betaEnabled:Boolean(body?.betaEnabled),effortOverride:ownerRuntime?.ai?.defaultEffort||'balanced'});
  if(shouldSearch(prompt,plan.effectiveWebMode))return json(409,{ok:false,code:'STREAM_FALLBACK',error:'Current-information requests use the grounded research gateway.'});
  let apiKey='';try{apiKey=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecret('OPENAI_API_KEY')}catch{}apiKey=apiKey||globalThis.Netlify?.env?.get?.('OPENAI_API_KEY')||process.env.OPENAI_API_KEY||'';if(!apiKey)return json(409,{ok:false,code:'STREAM_FALLBACK',error:'Streaming provider is not configured.'});
  const learned=await retrieveKnowledge(prompt,{limit:plan.effort==='high'?6:4,maxChars:plan.effort==='high'?12000:8000,visibility:'public-ai'});
  const learnedMedia=Array.isArray(learned.mediaAttachments)?learned.mediaAttachments:[];
  const effectiveAttachments=[...attachments,...learnedMedia].slice(0,7);
  let finalPrompt=String(plan.prompt||'')+textAttachmentContext(effectiveAttachments);
  const routeContext=[plan.routeContext,learned.context].filter(Boolean).join('\n\n');if(routeContext)finalPrompt+=`\n\nAethex route context: ${routeContext.slice(0,18000)}`;
  const input=[...plan.messages.map(m=>({role:m.role,content:m.content})),{role:'user',content:[{type:'input_text',text:finalPrompt},...fileParts(effectiveAttachments)]}];
  const model=ownerRuntime?.ai?.models?.openai||Netlify.env.get('OPENAI_MODEL')||'gpt-5.6-sol';const payload={model,instructions:[BASE_SYSTEM,plan.systemContext,clientPreferenceContext].filter(Boolean).join('\n\n'),input,stream:true,store:false};
  if(/^gpt-(?:5\.6|6)/i.test(model))payload.reasoning={effort:plan.effort==='high'?'high':plan.effort==='medium'?'medium':'low'};
  const upstream=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{authorization:`Bearer ${apiKey}`,'content-type':'application/json'},body:JSON.stringify(payload),signal:req.signal});
  if(!upstream.ok||!upstream.body){return json(409,{ok:false,code:'STREAM_FALLBACK',error:'Streaming provider unavailable; using standard route.'})}
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  const bodyStream=new ReadableStream({
    async start(controller){
      let buffer='';
      try{
        const reader=upstream.body.getReader();
        while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let cut;while((cut=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,cut);buffer=buffer.slice(cut+2);for(const line of block.split(/\r?\n/)){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(!raw||raw==='[DONE]')continue;let evt;try{evt=JSON.parse(raw)}catch{continue}if(evt.type==='response.output_text.delta'&&typeof evt.delta==='string')emit(controller,encoder,{type:'delta',delta:evt.delta});else if(evt.type==='response.failed'||evt.type==='error')emit(controller,encoder,{type:'error',error:evt?.error?.message||'Streaming provider failed.'});else if(evt.type==='response.completed')emit(controller,encoder,{type:'done'})}}}
        emit(controller,encoder,{type:'done'});controller.close();
      }catch(err){if(req.signal.aborted){controller.close();return}emit(controller,encoder,{type:'error',error:String(err?.message||'Streaming response failed.').slice(0,300)});controller.close()}
    },
    cancel(){try{req.signal?.throwIfAborted?.()}catch{}}
  });
  return new Response(bodyStream,{status:200,headers:{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-store, no-transform','x-content-type-options':'nosniff'}});
}

export const config={path:'/api/ai-stream',rateLimit:{windowLimit:24,windowSize:60,aggregateBy:['ip','domain']}};
