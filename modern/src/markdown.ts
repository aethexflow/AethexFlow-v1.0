const esc = (v:string) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] || c));

function safeUrl(raw:string){
  const value=raw.trim();
  if(!value)return'';
  try{
    const base=typeof location!=='undefined'?location.origin:'https://aethexflow.local';
    const u=new URL(value,base);
    if(['http:','https:','mailto:'].includes(u.protocol))return u.href;
  }catch{}
  return'';
}

function inline(raw:string){
  let out=esc(raw);
  const code:string[]=[];
  out=out.replace(/`([^`\n]+)`/g,(_,v)=>{const i=code.push(`<code class="inline-code">${v}</code>`)-1;return `\u0000CODE${i}\u0000`;});
  out=out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,(_,label,url)=>{
    const href=safeUrl(String(url).replace(/&amp;/g,'&'));
    return href?`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`:`${label} (${esc(url)})`;
  });
  out=out.replace(/\*\*([^*\n][\s\S]*?)\*\*/g,'<strong>$1</strong>');
  out=out.replace(/__([^_\n][\s\S]*?)__/g,'<strong>$1</strong>');
  out=out.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g,'$1<em>$2</em>');
  out=out.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g,'$1<em>$2</em>');
  out=out.replace(/\u0000CODE(\d+)\u0000/g,(_,i)=>code[Number(i)]||'');
  return out;
}

function isTableDivider(line:string){
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}
function cells(line:string){
  return line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(x=>x.trim());
}

export function renderMarkdown(input:string){
  const raw=String(input||'').replace(/\r\n?/g,'\n');
  const fences:string[]=[];
  const text=raw.replace(/```([^\n`]*)\n([\s\S]*?)```/g,(_,lang,body)=>{
    const label=String(lang||'code').trim().slice(0,40)||'code';
    const block=`<div class="code-block"><div class="code-head"><span>${esc(label)}</span><button type="button" class="message-action code-copy" data-copy-code>Copy</button></div><pre><code>${esc(String(body).replace(/\n$/,''))}</code></pre></div>`;
    const i=fences.push(block)-1;return `\n\u0000FENCE${i}\u0000\n`;
  });
  const lines=text.split('\n');
  const out:string[]=[];
  let para:string[]=[];let list:''|'ul'|'ol'='';let listItems:string[]=[];
  const flushPara=()=>{if(para.length){out.push(`<p>${inline(para.join('\n')).replace(/\n/g,'<br>')}</p>`);para=[];}};
  const flushList=()=>{if(list){out.push(`<${list}>${listItems.map(x=>`<li>${inline(x)}</li>`).join('')}</${list}>`);list='';listItems=[];}};
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    const fence=/^\u0000FENCE(\d+)\u0000$/.exec(line.trim());
    if(fence){flushPara();flushList();out.push(fences[Number(fence[1])]||'');continue;}
    if(!line.trim()){flushPara();flushList();continue;}
    if(i+1<lines.length&&line.includes('|')&&isTableDivider(lines[i+1])){
      flushPara();flushList();
      const head=cells(line), rows:string[][]=[];i+=2;
      for(;i<lines.length&&lines[i].includes('|')&&lines[i].trim();i++)rows.push(cells(lines[i]));
      i--;
      out.push(`<div class="md-table-wrap"><table><thead><tr>${head.map(x=>`<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${head.map((_,j)=>`<td>${inline(r[j]||'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const h=/^(#{1,6})\s+(.+)$/.exec(line);
    if(h){flushPara();flushList();const n=h[1].length;out.push(`<h${n}>${inline(h[2])}</h${n}>`);continue;}
    if(/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)){flushPara();flushList();out.push('<hr>');continue;}
    const q=/^>\s?(.*)$/.exec(line);
    if(q){flushPara();flushList();const qs=[q[1]];while(i+1<lines.length&&/^>\s?/.test(lines[i+1]))qs.push(lines[++i].replace(/^>\s?/,''));out.push(`<blockquote>${inline(qs.join('\n')).replace(/\n/g,'<br>')}</blockquote>`);continue;}
    const ul=/^\s*[-*+]\s+(.+)$/.exec(line),ol=/^\s*\d+[.)]\s+(.+)$/.exec(line);
    if(ul||ol){flushPara();const want=ul?'ul':'ol';if(list&&list!==want)flushList();list=want;listItems.push((ul||ol)![1]);continue;}
    para.push(line);
  }
  flushPara();flushList();
  return `<div class="markdown-body">${out.join('')}</div>`;
}
