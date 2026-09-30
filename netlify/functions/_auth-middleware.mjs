import { ACCOUNT_COOKIE, cookieFromHeader, sessionMatchesAccount, verifySession } from './_account-core.mjs';
import { getAccountById } from './_account-store.mjs';
import { secret as runtimeSecret } from './_runtime-secrets.mjs';

function headerValue(headers, name){
  if(!headers) return '';
  if(typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || headers.get(name.toUpperCase()) || '';
  return headers[name] || headers[name.toLowerCase()] || headers[name.toUpperCase()] || '';
}

function extractBearer(headers){
  const raw = headerValue(headers, 'authorization');
  if(!String(raw).startsWith('Bearer ')) return '';
  return String(raw).slice(7).trim();
}

function extractCookie(headers){
  return cookieFromHeader(headerValue(headers, 'cookie'), ACCOUNT_COOKIE);
}

export function getAuthToken(requestOrEvent){
  const headers = requestOrEvent?.headers;
  return extractBearer(headers) || extractCookie(headers);
}

export function verifySessionToken(token){
  const sessionSecret = runtimeSecret('ACCOUNT_SESSION_SECRET','account-session') || runtimeSecret('JWT_SECRET','account-session');
  const session = verifySession(token, sessionSecret);
  if(!session){
    const err = new Error('Unauthorized: missing, expired, or invalid account token');
    err.statusCode = 401;
    throw err;
  }
  return session;
}

export function verifyAuthHeader(requestOrEvent){
  return verifySessionToken(getAuthToken(requestOrEvent));
}

export async function requireAccount(requestOrEvent){
  const session = verifyAuthHeader(requestOrEvent);
  const account = await getAccountById(session.sub);
  if(!sessionMatchesAccount(session, account)){
    const err = new Error('Unauthorized: account session is no longer valid');
    err.statusCode = 401;
    throw err;
  }
  return { session, account };
}

export function authErrorResponse(error){
  return new Response(JSON.stringify({ok:false,error:error?.message || 'Unauthorized'}), {
    status: error?.statusCode || 401,
    headers: {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
  });
}

import { getWorkspaceContext, hasRole as teamHasRole, assertFeature as assertTeamFeature } from './_team-tools-store.mjs';

export async function verifyUserSession(req){
  const { account } = await requireAccount(req);
  return account;
}

export async function verifyTeamToolAccess(req, requiredRole='viewer'){
  const account = await verifyUserSession(req);
  assertTeamFeature('team');
  const { workspace, membership } = await getWorkspaceContext(account);
  if(!workspace || !membership || !teamHasRole(membership.role, requiredRole)){
    const err = new Error('Access Denied: Insufficient team privileges.');
    err.statusCode = 403;
    throw err;
  }
  return { user: account, account, workspace, membership };
}
