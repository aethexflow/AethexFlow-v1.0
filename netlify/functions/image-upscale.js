const capabilityRegistry=require('./ai-lib/capability-registry');
const zlib=require('zlib');
const {safety}=require('./_safety-cjs');
const {json,parseBody,authorize,methodGuard}=require('./ai-lib/http');

const MAX_INPUT_EDGE=512;
const MAX_INPUT_PIXELS=512*512;
const MAX_PNG_BYTES=4_300_000;

let crcTable=null;
function table(){
  if(crcTable)return crcTable;
  crcTable=new Uint32Array(256);
  for(let n=0;n<256;n++){
    let c=n;
    for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);
    crcTable[n]=c>>>0;
  }
  return crcTable;
}
function crc32(buf){let c=0xffffffff,t=table();for(const b of buf)c=t[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function chunk(type,data){const name=Buffer.from(type,'ascii'),out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);name.copy(out,4);data.copy(out,8);out.writeUInt32BE(crc32(Buffer.concat([name,data])),8+data.length);return out;}
function encodePng(width,height,rgba){
  const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;header[10]=0;header[11]=0;header[12]=0;
  const row=width*4,raw=Buffer.alloc((row+1)*height);
  for(let y=0;y<height;y++){const off=y*(row+1);raw[off]=0;rgba.copy(raw,off+1,y*row,(y+1)*row);}
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]);
}
function clamp(v){return v<0?0:v>255?255:v|0;}
function bilinear2x(src,w,h){
  const ow=w*2,oh=h*2,out=Buffer.alloc(ow*oh*4);
  for(let y=0;y<oh;y++){
    const sy=(y+.5)/2-.5,y0=Math.max(0,Math.floor(sy)),y1=Math.min(h-1,y0+1),fy=Math.max(0,sy-y0);
    for(let x=0;x<ow;x++){
      const sx=(x+.5)/2-.5,x0=Math.max(0,Math.floor(sx)),x1=Math.min(w-1,x0+1),fx=Math.max(0,sx-x0);
      const a=(y0*w+x0)*4,b=(y0*w+x1)*4,c=(y1*w+x0)*4,d=(y1*w+x1)*4,o=(y*ow+x)*4;
      for(let ch=0;ch<4;ch++){
        const top=src[a+ch]*(1-fx)+src[b+ch]*fx,bot=src[c+ch]*(1-fx)+src[d+ch]*fx;
        out[o+ch]=clamp(Math.round(top*(1-fy)+bot*fy));
      }
    }
  }
  // Gentle five-point sharpen. Keep alpha from the resample untouched.
  const sharpened=Buffer.from(out);
  for(let y=1;y<oh-1;y++)for(let x=1;x<ow-1;x++){
    const o=(y*ow+x)*4,l=o-4,r=o+4,u=o-ow*4,d=o+ow*4;
    for(let ch=0;ch<3;ch++)sharpened[o+ch]=clamp(Math.round(out[o+ch]*1.20-(out[l+ch]+out[r+ch]+out[u+ch]+out[d+ch])*0.05));
  }
  return {pixels:sharpened,width:ow,height:oh};
}

exports.handler=async(event)=>{
  const guard=methodGuard(event,['POST']);if(guard)return guard;
  const safetyState=await safety('ai');if(!safetyState.allowed)return json(503,{ok:false,error:'Image tools are temporarily unavailable.'});
  const auth=authorize(event,['ai']);if(!auth.ok)return json(auth.statusCode,{ok:false,error:auth.message});
  try{
    let ownerRuntime={};try{ownerRuntime=await import('./_owner-runtime-config.mjs').then(m=>m.getOwnerRuntimeConfig())}catch{};if(ownerRuntime?.media?.imageUpscale===false)return json(503,{ok:false,error:'Image enhancement is disabled by the owner.'});
    await capabilityRegistry.initialize(event);
    const body=parseBody(event),width=Number(body.width),height=Number(body.height),pixels=String(body.pixels||'');
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>MAX_INPUT_EDGE||height>MAX_INPUT_EDGE||width*height>MAX_INPUT_PIXELS)return json(400,{ok:false,error:`Quality upscale accepts images up to ${MAX_INPUT_EDGE}px per edge.`});
    if(!/^[A-Za-z0-9+/]+={0,2}$/.test(pixels)||pixels.length>1_500_000)return json(400,{ok:false,error:'Invalid image pixel payload.'});
    const src=Buffer.from(pixels,'base64');if(src.length!==width*height*4)return json(400,{ok:false,error:'Image pixel payload size does not match its dimensions.'});
    if(!(await capabilityRegistry.route('image.upscale',['image:local'])).length)return json(503,{ok:false,error:'Image resize is disabled by owner policy.'});
    const started=Date.now();
    const up=bilinear2x(src,width,height),png=encodePng(up.width,up.height,up.pixels);
    if(png.length>MAX_PNG_BYTES)return json(413,{ok:false,error:'Upscaled PNG is too large for the web gateway. Try a smaller/cropped image.'});
    await capabilityRegistry.observe('image:local','image.upscale',{ok:true,latencyMs:Date.now()-started});
    return json(200,{ok:true,dataUrl:`data:image/png;base64,${png.toString('base64')}`,width:up.width,height:up.height,scale:2,engine:'AethexFlow Quality Upscale',method:'bilinear + light sharpen'});
  }catch(e){console.error('Image upscale error:',e?.message||e);return json(e.statusCode||500,{ok:false,error:e.message||'Image upscale failed.'});}
};
