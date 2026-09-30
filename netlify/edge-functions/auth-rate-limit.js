export default async(_req,ctx)=>ctx.next();
export const config={
  path:['/api/license','/.netlify/functions/ai-license','/vqxmtprnkswzfdhy/auth','/api/account-auth','/api/account-google/callback','/.netlify/functions/account-auth','/api/owner/control','/.netlify/functions/owner-control'],
  rateLimit:{windowLimit:10,windowSize:60,aggregateBy:['ip','domain']}
};
