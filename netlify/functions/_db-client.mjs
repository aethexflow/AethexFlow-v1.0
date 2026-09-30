import crypto from 'node:crypto';
import { normalizeEmail } from './_account-core.mjs';
import { getAccountByEmail, getAccountById, putAccount, updateAccount } from './_account-store.mjs';

export async function getUserByEmail(email){
  const normalized = normalizeEmail(email);
  return normalized ? getAccountByEmail(normalized) : null;
}

export async function getUserById(id){
  return id ? getAccountById(id) : null;
}

export async function upsertGoogleUser({ email, googleId, name, avatar }){
  const normalized = normalizeEmail(email);
  const sub = String(googleId || '').trim();
  if(!normalized || !sub) throw Object.assign(new Error('Verified Google email and stable Google subject are required.'), {statusCode:400});
  const now = new Date().toISOString();
  let account = await getAccountByEmail(normalized);
  if(!account){
    account = { id: crypto.randomUUID(), email: normalized, emailVerified:true, googleSub: sub, displayName:String(name||'').slice(0,120), avatarUrl:String(avatar||'').slice(0,500), plan:'free', authProviders:['google'], createdAt:now, updatedAt:now };
    const created = await putAccount(account, {onlyIfNew:true});
    if(!created) account = await getAccountByEmail(normalized);
  }
  if(!account) throw new Error('User persistence failed.');
  if(account.googleSub && account.googleSub !== sub) throw Object.assign(new Error('This email is linked to a different Google identity.'), {statusCode:409});
  account.googleSub = sub;
  account.emailVerified = true;
  account.displayName = account.displayName || String(name||'').slice(0,120);
  account.avatarUrl = account.avatarUrl || String(avatar||'').slice(0,500);
  account.authProviders = [...new Set([...(Array.isArray(account.authProviders)?account.authProviders:[]), 'google'])];
  return updateAccount(account);
}

export const storageDriver = 'netlify-blobs-account-store';
