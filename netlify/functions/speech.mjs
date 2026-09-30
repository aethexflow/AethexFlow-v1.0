import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const capabilityRegistry=require('./ai-lib/capability-registry.js');
const { authorize }=require('./ai-lib/http.js');
const { secretPresent }=require('./ai-lib/honesty.js');

function json(status,body){return Response.json(body,{status,headers:{'cache-control':'no-store'}})}
function eventLike(req){return {httpMethod:req.method,headers:Object.fromEntries(req.headers.entries())}}

export default async function(req){
  if(req.method!=='POST')return json(405,{ok:false,error:'Method not allowed'});
  const auth=authorize(eventLike(req),['ai']);if(!auth.ok)return json(auth.statusCode,{ok:false,error:auth.message});
  let ownerRuntime={};try{ownerRuntime=await (await import('./_owner-runtime-config.mjs')).getOwnerRuntimeConfig()}catch{};if(ownerRuntime?.voice?.enabled===false)return json(503,{ok:false,error:'Natural voice is disabled by the owner.'});
  let apiKey='';try{apiKey=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecret('OPENAI_API_KEY')}catch{};apiKey=apiKey||globalThis.Netlify?.env?.get?.('OPENAI_API_KEY')||process.env.OPENAI_API_KEY||'';if(!apiKey)return json(503,{ok:false,error:'Natural voice is not configured. Add OpenAI in Owner → API Connections.'});
  let body;try{body=await req.json()}catch{return json(400,{ok:false,error:'Invalid JSON body.'})}
  const text=String(body?.text||'').trim();if(!text)return json(400,{ok:false,error:'Text is required.'});
  if(text.length>4000)return json(413,{ok:false,error:'Read-aloud text is too long for one request.'});
  if(secretPresent(text))return json(409,{ok:false,error:'Sensitive-looking content is blocked from cloud voice synthesis.'});
  const voices=['alloy','ash','ballad','coral','echo','fable','nova','onyx','sage','shimmer','verse','marin','cedar'];
  const voice=voices.includes(body?.voice)?body.voice:'marin';
  const speed=Math.min(1.5,Math.max(.7,Number(body?.speed)||1));
  const style=['balanced','warm','clear','calm','energetic'].includes(body?.style)?body.style:'balanced';
  const lang=body?.language==='ur'?'Urdu or natural Roman Urdu as written':body?.language==='en'?'English':'the language used in the text';
  const styleInstructions={balanced:'Speak naturally and conversationally with a polished, human cadence. Keep pauses and emphasis subtle.',warm:'Warm, human and reassuring, without sounding theatrical.',clear:'Crisp, professional and easy to follow. Prioritize articulation.',calm:'Calm, measured and composed with gentle pacing.',energetic:'Energetic and engaging while remaining professional.'};
  const instructions=`Speak in ${lang}. ${styleInstructions[style]} Preserve names, numbers and punctuation accurately. Do not add words not present in the text.`;
  try{if(!(await capabilityRegistry.route('audio.tts',['speech:openai'],{OPENAI_API_KEY:apiKey})).length)return json(503,{ok:false,error:'Natural voice is disabled or temporarily unavailable.'});}catch{return json(503,{ok:false,error:'Provider registry is unavailable.'});}
  const started=Date.now();
  const upstream=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{authorization:`Bearer ${apiKey}`,'content-type':'application/json'},body:JSON.stringify({model:ownerRuntime?.voice?.ttsModel||Netlify.env.get('AETHEX_TTS_MODEL')||'gpt-4o-mini-tts',voice,input:text,instructions,speed,response_format:'mp3'})});
  await capabilityRegistry.observe('speech:openai','audio.tts',{ok:upstream.ok,latencyMs:Date.now()-started});
  if(!upstream.ok){let msg='Natural voice provider failed.';try{const d=await upstream.json();msg=d?.error?.message||msg}catch{};return json(upstream.status>=400&&upstream.status<500?upstream.status:502,{ok:false,error:String(msg).slice(0,400)})}
  return new Response(upstream.body,{status:200,headers:{'content-type':upstream.headers.get('content-type')||'audio/mpeg','cache-control':'no-store','x-aethex-ai-voice':'true'}});
}

export const config={path:'/api/speech',rateLimit:{windowLimit:20,windowSize:60,aggregateBy:['ip','domain']}};
