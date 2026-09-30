// Accept only a channel identifier, handle, or an actual YouTube channel URL.
// In particular, never treat an arbitrary website's /channel/ path as a YouTube ID.
export function extractChannelRef(input) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new Error('Enter a YouTube channel URL or @handle.');
  if (raw.length > 300) throw new Error('Channel input is too long.');

  const validId = id => /^UC[A-Za-z0-9_-]{22}$/.test(id);
  const validHandle = handle => /^[\p{L}\p{N}._-]{3,30}$/u.test(handle);
  if (validId(raw)) return {type: 'id', value: raw};
  if (raw.startsWith('@')) {
    const handle = raw.slice(1);
    if (!validHandle(handle)) throw new Error('Enter a valid YouTube @handle.');
    return {type: 'handle', value: handle};
  }

  let url;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); }
  catch { throw new Error('Enter a valid YouTube channel URL or @handle.'); }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname.toLowerCase()) ||
      !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) {
    throw new Error('Only a YouTube channel URL or @handle is supported.');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length !== 2 && !(parts.length === 1 && parts[0]?.startsWith('@'))) {
    throw new Error('Use a YouTube /channel/, /user/, or /@handle URL.');
  }
  if (parts[0] === 'channel' && validId(parts[1])) return {type: 'id', value: parts[1]};
  if (parts[0] === 'user' && /^[A-Za-z0-9_-]{1,80}$/.test(parts[1])) return {type: 'username', value: parts[1]};
  if (parts[0]?.startsWith('@') && validHandle(parts[0].slice(1))) return {type: 'handle', value: parts[0].slice(1)};
  throw new Error('Use a valid YouTube /channel/, /user/, or /@handle URL. Legacy /c/ links need a newer URL.');
}