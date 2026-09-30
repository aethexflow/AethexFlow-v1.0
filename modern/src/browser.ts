/** URL validation and history for the internal Chromium viewport.
 * A hosted web page cannot itself embed unrestricted third-party sites: navigation
 * must happen in an authenticated, account-isolated browser runtime. */
export function normalizeUrl(raw: string): string {
  const value = raw.trim();
  if (!value) throw new Error('Enter a website address or search term.');
  if (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:\/\//i.test(value))
    throw new Error('Only public HTTP and HTTPS websites can be opened.');
  if (/^https?:\/\//i.test(value) || /^(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(value) || /^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(value)) {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
      throw new Error('Use an HTTP(S) address without embedded credentials.');
    return url.href;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(value)}`;
}
