// Actual Chromium headless bridge smoke. Requires Chromium on host. No external websites accessed.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:47800',bridgeOrigin='http://127.0.0.1:47321';
let server,bridge,token='',log='';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(url){for(let i=0;i<85;i++){try{const r=await fetch(url);if(r.ok)return}catch{}await sleep(150)}throw new Error('Timed out '+url)}
async function call(path,session,body){const response=await fetch(bridgeOrigin+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json','x-aethex-session':session},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()}}
try{
 server=spawn(process.execPath,['server.mjs'],{cwd:process.cwd(),stdio:'ignore'});await ready(origin+'/api/status');
 bridge=spawn(process.execPath,['local-bridge/bridge.mjs'],{cwd:process.cwd(),env:{...process.env,AETHEX_HEADLESS:'1',AETHEX_BRIDGE_QA:'1'},stdio:['ignore','pipe','pipe']});
 bridge.stdout.on('data',b=>{log+=b.toString();const found=log.match(/Pairing token: ([A-Za-z0-9_-]{24})/);if(found)token=found[1]});bridge.stderr.on('data',b=>{log+=b.toString()});await ready(bridgeOrigin+'/health');for(let i=0;i<30&&!token;i++)await sleep(100);assert.ok(token,'Expected one-time pairing token: '+log.slice(0,300));
 const pair=await fetch(bridgeOrigin+'/pair',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({token})});assert.equal(pair.status,200);const {session}=await pair.json();
 const selected=await call('/browser/profile/select',session,{accountId:'c348df01-2c71-48db-9884-009878001234'});assert.equal(selected.status,200,selected.data.error);
 let r=await call('/browser/launch',session,{url:origin+'/'});assert.equal(r.status,200,r.data.error);
 for(let i=0;i<25;i++){r=await call('/browser/snapshot',session);if(/AethexFlow AI Mini/.test(r.data.title||''))break;await sleep(160)}
 assert.equal(r.status,200,r.data.error);
 if(/AethexFlow AI Mini/.test(r.data.title||''))console.log('PASS local Chromium displayed real Mini UI');
 else if(r.data.url==='chrome-error://chromewebdata/'&&/organization.*(block|allow)|blocked/i.test(r.data.text||'')){
   console.log('ENVIRONMENT BLOCK: managed Chromium policy denies loopback site; live UI visual check not completed. API UI served by Node and separately integration-tested.');
   r=await call('/browser/navigate',session,{url:'about:blank'});assert.equal(r.status,200,r.data.error);
 }else throw new Error('Unexpected Mini UI navigation failure: '+JSON.stringify({url:r.data.url,title:r.data.title,text:String(r.data.text).slice(0,160)}));
 r=await call('/__qa/load-html',session,{html:'<!doctype html><title>Aethex Fixture</title><h1>Fixture heading</h1><button id="demo" onclick="this.innerText=\'Clicked in fixture\'">Publish</button>'});assert.equal(r.status,200,r.data.error);r=await call('/browser/snapshot',session);assert.equal(r.status,200,r.data.error);assert.match(r.data.text,/Fixture heading/);const target=r.data.elements.find(e=>e.text==='Publish');assert.ok(target,'click target from live DOM');console.log('PASS real Chromium DOM snapshot');
 let refused=await call('/browser/action',session,{type:'click',targetId:target.id});assert.equal(refused.status,409);assert.equal(refused.data.code,'CONFIRMATION_REQUIRED');console.log('PASS unapproved high-impact click blocked');
 r=await call('/browser/action',session,{type:'click',targetId:target.id,confirmed:true});assert.equal(r.status,200,r.data.error);r=await call('/browser/snapshot',session);assert.match(r.data.text,/Clicked in fixture/);console.log('PASS explicitly approved fixture click and DOM readback');
 console.log('BROWSER SMOKE PASS');
}catch(e){console.error('BROWSER SMOKE FAILED:',e.stack||e);console.error(log.slice(-1000));process.exitCode=1}finally{try{bridge?.kill('SIGINT')}catch{}try{server?.kill('SIGTERM')}catch{}await sleep(400)}
