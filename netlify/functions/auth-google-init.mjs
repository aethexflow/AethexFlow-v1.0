import accountAuth from './account-auth.mjs';
import { guarded, jsonResponse } from './_http-guard.mjs';

function requestFor(req, action){
  const u = new URL(req.url);
  const target = new URL('/api/account-auth', u.origin);
  target.searchParams.set('action', action);
  return new Request(target.toString(), { method: 'GET', headers: req.headers });
}

async function authGoogleInit(req){
  if(req.method !== 'GET') return jsonResponse(req, 405, { ok:false, error:'Method not allowed.' });
  return accountAuth(requestFor(req, 'google-start'));
}

export default async function handler(req){
  return guarded(req, authGoogleInit, { bucket:'auth-google-init', limit:30, windowSeconds:60 });
}

export const config = { path: ['/api/auth/google/start'] };
