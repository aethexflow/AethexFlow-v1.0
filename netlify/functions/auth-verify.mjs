import { publicAccount } from './_account-core.mjs';
import { authErrorResponse, requireAccount } from './_auth-middleware.mjs';
import { guarded, withCors } from './_http-guard.mjs';

async function verify(req){
  try{
    const { account } = await requireAccount(req);
    return new Response(JSON.stringify({ok:true, authenticated:true, account: publicAccount(account)}), {
      status:200,
      headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
    });
  }catch(error){
    return withCors(req, authErrorResponse(error));
  }
}

export default async function handler(req){
  return guarded(req, verify, { bucket:'auth-verify', limit:120, windowSeconds:60 });
}

export const config = { path: ['/api/auth/verify'] };
