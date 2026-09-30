export default async(_req,ctx)=>ctx.next();
export const config={path:['/api/image','/.netlify/functions/image-generation'],rateLimit:{windowLimit:5,windowSize:60,aggregateBy:['ip','domain']}};
