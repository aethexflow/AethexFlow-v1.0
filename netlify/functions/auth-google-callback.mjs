import accountAuth from './account-auth.mjs';
import { guarded, jsonResponse } from './_http-guard.mjs';

function callbackRequestFor(req){
  const u = new URL(req.url);
  const target = new URL('/api/auth/google/callback', u.origin);
  target.searchParams.set('action', 'google-callback');
  for(const [k,v] of u.searchParams.entries()) if(k !== 'action') target.searchParams.append(k, v);
  return new Request(target.toString(), { method: 'GET', headers: req.headers });
}

async function authGoogleCallback(req){
  if(req.method !== 'GET') return jsonResponse(req, 405, { ok:false, error:'Method not allowed.' });
  return accountAuth(callbackRequestFor(req));
}

export default async function handler(req){
  return guarded(req, authGoogleCallback, { bucket:'auth-google-callback', limit:40, windowSeconds:60 });
}

export const config = { path: ['/api/auth/google/callback'] };
