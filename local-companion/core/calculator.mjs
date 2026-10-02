const MAX_EXPR=180;
function tokenize(raw){
  let s=String(raw||'').trim().slice(0,MAX_EXPR);
  if(!s)throw new Error('Expression required.');
  const pct=s.match(/^(.+?)\s*%\s+(?:of|ka|of the)\s+(.+)$/i);
  if(pct)s=`(${pct[1]})/100*(${pct[2]})`;
  const out=[];let i=0;
  while(i<s.length){
    if(/\s/.test(s[i])){i++;continue}
    const n=s.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
    if(n){out.push({t:'n',v:Number(n[0])});i+=n[0].length;continue}
    const ch=s[i];
    if('+-*/^()'.includes(ch)){out.push({t:ch,v:ch});i++;continue}
    throw new Error('Only numbers, + - * / ^, parentheses and “% of” are supported.');
  }
  if(out.length>120)throw new Error('Expression is too complex.');
  return out;
}
export function calculate(raw){
  const a=tokenize(raw);let i=0;
  const peek=()=>a[i],take=t=>{const x=a[i];if(!x||x.t!==t)throw new Error('Invalid expression.');i++;return x};
  function primary(){
    if(peek()?.t==='n')return take('n').v;
    if(peek()?.t==='('){take('(');const v=expr();take(')');return v}
    throw new Error('Invalid expression.');
  }
  function unary(){if(peek()?.t==='+'){take('+');return unary()}if(peek()?.t==='-'){take('-');return -unary()}return primary()}
  function power(){let v=unary();if(peek()?.t==='^'){take('^');v=Math.pow(v,power())}return v}
  function term(){let v=power();while(peek()&&['*','/'].includes(peek().t)){const op=peek().t;take(op);const r=power();if(op==='/'&&r===0)throw new Error('Division by zero.');v=op==='*'?v*r:v/r}return v}
  function expr(){let v=term();while(peek()&&['+','-'].includes(peek().t)){const op=peek().t;take(op);const r=term();v=op==='+'?v+r:v-r}return v}
  const value=expr();if(i!==a.length||!Number.isFinite(value))throw new Error('Invalid or non-finite result.');
  return {expression:String(raw||'').trim(),value:Number(value.toPrecision(12))};
}
