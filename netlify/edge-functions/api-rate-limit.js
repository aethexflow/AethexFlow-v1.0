export default async(_req,ctx)=>ctx.next();
export const config={
  path:['/api/ai','/.netlify/functions/ai','/api/ai/plan','/.netlify/functions/ai-plan','/api/research','/.netlify/functions/research','/api/tools/run','/.netlify/functions/tool-runner','/api/tools/creator','/.netlify/functions/tool-creator','/api/audit','/.netlify/functions/youtube-audit'],
  rateLimit:{windowLimit:30,windowSize:60,aggregateBy:['ip','domain']}
};
