import accountAuth from './account-auth.mjs';
import { guarded, jsonResponse } from './_http-guard.mjs';

async function logout(req){
  if(!['GET','POST'].includes(req.method)) return jsonResponse(req, 405, { ok:false, error:'Method not allowed.' });
  const u = new URL(req.url);
  const target = new URL('/api/account-auth', u.origin);
  target.searchParams.set('action', 'logout');
  return accountAuth(new Request(target.toString(), { method:'GET', headers:req.headers }));
}

export default async function handler(req){
  return guarded(req, logout, { bucket:'auth-logout', limit:60, windowSeconds:60 });
}

export const config = { path: ['/api/auth/logout'] };
