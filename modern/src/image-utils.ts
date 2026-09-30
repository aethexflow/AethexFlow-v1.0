const MIME_BY_EXT:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',avif:'image/avif',heic:'image/heic',heif:'image/heif'};

export function imageFileMime(file:File):string{
  const declared=String(file.type||'').toLowerCase();
  if(declared.startsWith('image/'))return declared;
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  return MIME_BY_EXT[ext]||'';
}
export function looksLikeImageFile(file:File){return Boolean(imageFileMime(file));}

function readAsDataUrl(file:File){return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result||''));
  reader.onerror=()=>reject(new Error('The image could not be read.'));
  reader.readAsDataURL(file);
});}

async function decodeImage(file:File){
  const objectUrl=URL.createObjectURL(file),image=new Image();
  try{
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('This browser could not decode this image. Try PNG, JPEG or WebP.'));image.src=objectUrl;});
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('Image has invalid dimensions.');
    return {image,width:image.naturalWidth,height:image.naturalHeight,release:()=>URL.revokeObjectURL(objectUrl)};
  }catch(error){URL.revokeObjectURL(objectUrl);throw error;}
}

/** Prepare a browser-decoded image for bounded JSON transport; the original File is never persisted or changed. */
export async function prepareImageData(file: File, maxChars = 1_300_000): Promise<string> {
  const mime=imageFileMime(file);
  if(!mime)throw new Error('Choose an image file (PNG, JPEG, WebP, AVIF, HEIC/HEIF if your browser can decode it).');
  const direct=/^image\/(png|jpeg|webp)$/i.test(mime);
  if(direct&&file.size<Math.floor(maxChars*0.68)){
    const original=await readAsDataUrl(file);
    // Browsers sometimes report a blank/odd MIME. Normalize supported originals before transport.
    const comma=original.indexOf(',');
    const normalized=comma>0?`data:${mime};base64,${original.slice(comma+1)}`:original;
    if(normalized.length<=maxChars)return normalized;
  }
  const decoded=await decodeImage(file);
  try{
    for(const edge of [1600,1280,1024,800,640]){
      const scale=Math.min(1,edge/Math.max(decoded.width,decoded.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(decoded.width*scale));canvas.height=Math.max(1,Math.round(decoded.height*scale));
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Image conversion is not supported by this browser.');
      ctx.drawImage(decoded.image,0,0,canvas.width,canvas.height);
      const result=canvas.toDataURL('image/webp',0.82);
      if(result.length<=maxChars&&/^data:image\/(webp|png);base64,/.test(result))return result;
    }
    throw new Error('Image remains too large for chat. Use a smaller image or crop it first.');
  }finally{decoded.release();}
}

export async function imageDataToUpscalePayload(dataUrl:string,maxInputEdge=512){
  if(!/^data:image\//.test(dataUrl))throw new Error('Choose an image before upscaling.');
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('The selected image could not be decoded.'));image.src=dataUrl;});
  if(!image.naturalWidth||!image.naturalHeight)throw new Error('Image has invalid dimensions.');
  const longest=Math.max(image.naturalWidth,image.naturalHeight);
  if(longest>maxInputEdge)throw new Error(`Backend quality upscale currently supports images up to ${maxInputEdge}px on the longest edge. Use Photopea to resize/crop larger files first.`);
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('Canvas pixel access is unavailable in this browser.');
  ctx.drawImage(image,0,0);const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  let binary='';const chunk=0x8000;for(let i=0;i<rgba.length;i+=chunk)binary+=String.fromCharCode(...rgba.subarray(i,Math.min(rgba.length,i+chunk)));
  return {width:canvas.width,height:canvas.height,pixels:btoa(binary)};
}
