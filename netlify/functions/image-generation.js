const capabilityRegistry = require('./ai-lib/capability-registry');
const { safety } = require('./_safety-cjs');
const { json, parseBody, authorize, methodGuard } = require('./ai-lib/http');

function cleanSize(v){
  const s=String(v||'1024x1024');
  if(s==='auto') return '1024x1024';
  const m=/^(\d{3,4})x(\d{3,4})$/.exec(s);
  if(!m) return '1024x1024';
  const w=Number(m[1]), h=Number(m[2]);
  if(w%16||h%16||w<512||h<512||w>1536||h>1536||w/h>3||h/w>3) return '1024x1024';
  return s;
}
function splitSize(size){const [w,h]=String(size).split('x').map(Number);return {width:w,height:h}}
function imageError(data,status){return data?.error?.message||data?.error||data?.message||`Image provider HTTP ${status}`}
function validProvider(v){const p=String(v||'').trim().toLowerCase();return ['aethex','openai','custom'].includes(p)?p:null}
function providerOrder(runtimeMedia={},runtimeSecrets={},hasSavedOwnerConfig=false){
  const explicitImageOpenAI=hasSavedOwnerConfig&&runtimeMedia.preferredImageProvider==='openai'&&runtimeMedia.openaiExplicitOptIn===true;
  const preferred=validProvider(runtimeMedia.preferredImageProvider);
  const envPreferred=validProvider(process.env.AETHEX_IMAGE_PROVIDER);
  const explicitFallbacks=String(process.env.AETHEX_IMAGE_FALLBACKS||'').split(',').map(validProvider).filter(Boolean);
  const openaiAllowed=explicitImageOpenAI||envPreferred==='openai'||explicitFallbacks.includes('openai');
  // Deployment env is the baseline. A persisted Owner setting overrides it only after
  // the owner has actually saved runtime config; built-in defaults must not mask env.
  const requested=[...(hasSavedOwnerConfig?[preferred,envPreferred]:[envPreferred,preferred]),...explicitFallbacks].filter(p=>p&&(p!=='openai'||openaiAllowed));
  const auto=[];
  if(runtimeMedia.aethexImageBaseUrl||process.env.AETHEX_IMAGE_BASE_URL)auto.push('aethex');
  if(runtimeMedia.customImageBaseUrl||process.env.CUSTOM_IMAGE_BASE_URL)auto.push('custom');
  // Having a general chat key is not consent to use OpenAI for image requests.
  if(openaiAllowed&&(runtimeSecrets.OPENAI_API_KEY||process.env.OPENAI_API_KEY))auto.push('openai');
  return [...new Set([...requested,...auto,'aethex'])];
}

function timeoutFetch(url,options={},ms=55000){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),ms);
  return fetch(url,{...options,signal:controller.signal}).finally(()=>clearTimeout(timer));
}
function normalizeImageResult(d,meta={}){
  const dataUrl=d?.dataUrl||d?.image?.dataUrl||null;
  const base64=d?.base64||d?.b64_json||d?.image?.base64||d?.data?.[0]?.b64_json||null;
  const url=d?.url||d?.image?.url||d?.data?.[0]?.url||null;
  const mime=d?.mime||d?.image?.mime||'image/jpeg';
  return {dataUrl:dataUrl||(base64?`data:${mime};base64,${base64}`:null),url,mime,model:d?.model||meta.model||'unknown',provider:d?.provider||meta.provider||'unknown',revisedPrompt:d?.revisedPrompt||d?.revised_prompt||d?.data?.[0]?.revised_prompt||null};
}
async function callAethex({prompt,imageData,size,quality,runtimeMedia={},runtimeSecrets={}}){
  const base=String(runtimeMedia.aethexImageBaseUrl||process.env.AETHEX_IMAGE_BASE_URL||'').replace(/\/$/,'');
  if(!base) throw Object.assign(new Error('Aethex self-hosted image engine is not configured.'),{code:'PROVIDER_NOT_CONFIGURED'});
  const editing=/^data:image\/(?:png|jpe?g|webp);base64,/i.test(imageData||'');
  const {width,height}=splitSize(size);
  const model=editing?(process.env.AETHEX_IMAGE_EDIT_MODEL||'Qwen/Qwen-Image-Edit-2511'):(process.env.AETHEX_IMAGE_MODEL||'black-forest-labs/FLUX.1-schnell');
  const headers={'content-type':'application/json'};
  const aethexKey=runtimeSecrets.AETHEX_IMAGE_API_KEY||process.env.AETHEX_IMAGE_API_KEY||'';if(aethexKey) headers.authorization=`Bearer ${aethexKey}`;
  const r=await timeoutFetch(`${base}/v1/images`,{method:'POST',headers,body:JSON.stringify({prompt,mode:editing?'edit':'generate',imageData:editing?imageData:undefined,width,height,size,quality,model,generationModel:process.env.AETHEX_IMAGE_MODEL||'black-forest-labs/FLUX.1-schnell',editModel:process.env.AETHEX_IMAGE_EDIT_MODEL||'Qwen/Qwen-Image-Edit-2511'})});
  const raw=await r.text(); let d={}; try{d=JSON.parse(raw)}catch{}
  if(!r.ok) throw new Error(imageError(d,r.status));
  const out=normalizeImageResult(d,{provider:'aethex',model});
  if(!out.dataUrl&&!out.url) throw new Error('Aethex image engine returned no image.');
  return {...out,mode:editing?'edit':'generate',quality,size};
}
async function callCustom({prompt,imageData,size,quality,runtimeMedia={},runtimeSecrets={}}){
  const base=String(runtimeMedia.customImageBaseUrl||process.env.CUSTOM_IMAGE_BASE_URL||'').replace(/\/$/,'');
  if(!base) throw Object.assign(new Error('Custom image endpoint is not configured.'),{code:'PROVIDER_NOT_CONFIGURED'});
  const editing=/^data:image\/(?:png|jpe?g|webp);base64,/i.test(imageData||'');
  const headers={'content-type':'application/json'};
  const customKey=runtimeSecrets.CUSTOM_IMAGE_API_KEY||process.env.CUSTOM_IMAGE_API_KEY||runtimeSecrets.CUSTOM_AI_API_KEY||'';if(customKey) headers.authorization=`Bearer ${customKey}`;
  const model=editing?(process.env.CUSTOM_IMAGE_EDIT_MODEL||process.env.CUSTOM_IMAGE_MODEL||'custom'):(process.env.CUSTOM_IMAGE_MODEL||'custom');
  const r=await timeoutFetch(`${base}${process.env.CUSTOM_IMAGE_PATH||'/v1/images'}`,{method:'POST',headers,body:JSON.stringify({prompt,mode:editing?'edit':'generate',imageData:editing?imageData:undefined,size,quality,model})});
  const raw=await r.text(); let d={}; try{d=JSON.parse(raw)}catch{}
  if(!r.ok) throw new Error(imageError(d,r.status));
  const out=normalizeImageResult(d,{provider:'custom',model});
  if(!out.dataUrl&&!out.url) throw new Error('Custom image endpoint returned no image.');
  return {...out,mode:editing?'edit':'generate',quality,size};
}
async function callOpenAI({prompt,imageData,size,quality,runtimeSecrets={}}){
  const key=runtimeSecrets.OPENAI_API_KEY||process.env.OPENAI_API_KEY;
  if(!key) throw Object.assign(new Error('OpenAI image fallback is not configured.'),{code:'PROVIDER_NOT_CONFIGURED'});
  const editing=/^data:image\/(?:png|jpe?g|webp);base64,/i.test(imageData||'');
  const model=editing?(process.env.OPENAI_IMAGE_EDIT_MODEL||'gpt-image-2'):(process.env.OPENAI_IMAGE_MODEL||'gpt-image-2');
  let r;
  if(editing){
    const match=/^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/i.exec(imageData);
    if(!match)throw new Error('Reference image data is invalid.');
    const mime=match[1].toLowerCase(),bytes=Buffer.from(match[2],'base64');
    const ext=mime.includes('png')?'png':mime.includes('webp')?'webp':'jpg';
    const form=new FormData();
    form.set('model',model);form.set('prompt',prompt);form.set('size',size);form.set('quality',quality);form.set('output_format','jpeg');form.set('output_compression','85');
    form.append('image',new Blob([bytes],{type:mime}),`reference.${ext}`);
    r=await timeoutFetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{authorization:`Bearer ${key}`},body:form});
  }else{
    const payload={model,prompt,size,quality,output_format:'jpeg',output_compression:85,n:1};
    r=await timeoutFetch('https://api.openai.com/v1/images/generations',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify(payload)});
  }
  const raw=await r.text();let d={};try{d=JSON.parse(raw)}catch{}
  if(!r.ok)throw new Error(imageError(d,r.status));
  const out=normalizeImageResult(d,{provider:'openai',model});
  if(!out.dataUrl&&!out.url)throw new Error('OpenAI returned no image data.');
  return {...out,mode:editing?'edit':'generate',quality,size};
}
const CALLERS={aethex:callAethex,custom:callCustom,openai:callOpenAI};

exports.handler=async(event)=>{
  const safetyState=await safety('ai');
  if(!safetyState.allowed) return json(503,{ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow AI is ${safetyState.state}. Image generation is disabled.`,safety:safetyState});
  const guard=methodGuard(event,['POST']); if(guard)return guard;
  const auth=authorize(event,['ai']); if(!auth.ok)return json(auth.statusCode,{ok:false,error:auth.message});
  try{
    await capabilityRegistry.initialize(event);
    let runtimeSecrets={};try{runtimeSecrets=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecrets(['OPENAI_API_KEY','CUSTOM_AI_API_KEY','AETHEX_IMAGE_API_KEY','CUSTOM_IMAGE_API_KEY'])}catch{}
    let ownerRuntime={};try{ownerRuntime=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig()}catch{};const runtimeMedia=ownerRuntime?.media||{};if(runtimeMedia.imageGeneration===false)return json(503,{ok:false,code:'IMAGE_DISABLED',error:'Image generation is disabled by the owner.'});
    const body=parseBody(event), prompt=String(body.prompt||'').trim();
    if(!prompt)return json(400,{ok:false,error:'Image prompt required.'});
    if(prompt.length>12000)return json(413,{ok:false,error:'Image prompt is too long.'});
    const imageData=String(body.imageData||'');
    const editing=/^data:image\/(?:png|jpe?g|webp);base64,/i.test(imageData);
    if(editing&&imageData.length>4500000)return json(413,{ok:false,error:'Reference image is too large for the web edit route. Use a smaller/compressed image.'});
    const size=cleanSize(body.size), quality=['low','medium','high','xhigh','max','auto'].includes(body.quality)?body.quality:'medium';
    const errors=[];
    const capability=editing?'image.edit':'image.generate';
    const selected=await capabilityRegistry.route(capability,providerOrder(runtimeMedia,runtimeSecrets,Boolean(ownerRuntime?.updatedAt)).map(p=>'image:'+p),{...runtimeSecrets,AETHEX_IMAGE_BASE_URL:runtimeMedia.aethexImageBaseUrl||process.env.AETHEX_IMAGE_BASE_URL,CUSTOM_IMAGE_BASE_URL:runtimeMedia.customImageBaseUrl||process.env.CUSTOM_IMAGE_BASE_URL});
    for (const adapterId of selected) {
      const provider=adapterId.split(':')[1], started=Date.now();
      try{
        const out=await CALLERS[provider]({prompt,imageData,size,quality,runtimeSecrets,runtimeMedia});
        await capabilityRegistry.observe(adapterId,capability,{ok:true,latencyMs:Date.now()-started});
        return json(200,{ok:true,...out,engine:'Aethex Image Engine'});
      }catch(e){
        await capabilityRegistry.observe(adapterId,capability,{ok:false,latencyMs:Date.now()-started});
        errors.push({provider,error:String(e?.message||e)});
        if(e?.name==='AbortError') errors[errors.length-1].error='Image backend timed out.';
      }
    }
    return json(503,{ok:false,code:'IMAGE_ENGINE_UNAVAILABLE',error:'No configured image backend completed the request.',engine:'Aethex Image Engine',attempts:errors});
  }catch(e){
    console.error('Image generation error:',e?.message||e);
    return json(e?.name==='AbortError'?504:(e.statusCode||500),{ok:false,error:e?.name==='AbortError'?'Image generation timed out.':(e.message||'Image generation failed.')});
  }
};
