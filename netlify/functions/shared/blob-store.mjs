// Site-scoped Netlify Blobs helper for runtime data.
// Runtime data such as owner config, vault secrets, training, inbox, connectors,
// probes and update jobs must persist across deploys. Do not use deploy-scoped
// stores for these; deploy-scoped stores require deployID and can disappear with
// deploy lifecycle/rollback behavior.
export function netlifyEnv(name){
  try { return String(globalThis.Netlify?.env?.get?.(name) || process.env[name] || ''); }
  catch { return String(process.env[name] || ''); }
}

export function blobOptions(extra={}){
  const siteID = netlifyEnv('NETLIFY_SITE_ID') || netlifyEnv('SITE_ID');
  const token = netlifyEnv('NETLIFY_BLOBS_TOKEN') || netlifyEnv('NETLIFY_AUTH_TOKEN') || netlifyEnv('NETLIFY_API_TOKEN');
  const opts = { ...extra };
  if (siteID) opts.siteID = siteID;
  if (token) opts.token = token;
  return opts;
}

export async function openSiteStore(name, { consistency='strong' } = {}){
  const { getStore } = await import('@netlify/blobs');
  return getStore(name, blobOptions({ consistency }));
}
