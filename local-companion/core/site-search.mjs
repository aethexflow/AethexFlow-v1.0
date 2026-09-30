import {publicQuery} from './privacy.mjs';
// Explicit public-site search shortcuts; no arbitrary commands or backend access.
const locations = {
  youtube: ['https://www.youtube.com/results?search_query=', /\b(youtube|you tube)\b|یوٹیوب|يوتيوب/i],
  github: ['https://github.com/search?q=', /\bgithub\b|گٹ ہب/i],
  wikipedia: ['https://en.wikipedia.org/w/index.php?search=', /\bwikipedia\b|ویکیپیڈیا/i],
  maps: ['https://www.google.com/maps/search/?api=1&query=', /\b(?:google\s*)?maps\b|نقشے|نقشہ/i],
};
export function siteSearch(raw) {
  const s=String(raw||'').normalize('NFKC').trim();
  // Only interpret explicit searches scoped to named sites; opening them without a search stays navigation.
  if(!/\b(search|find|dhoond|dhund|dhondo|dhoondo)\b|سرچ|تلاش|ڈھونڈ|ابحث/i.test(s)) return null;
  for (const [site,[prefix,siteRe]] of Object.entries(locations)) {
    if(!siteRe.test(s))continue;
    let q=s.replace(siteRe,' ').replace(/\b(?:please|open|visit|go\s+to|on|in|at|and|then|for|pe|par|per|mein|karo|kar\s+do|search|find|dhoond|dhund|dhondo|dhoondo|khol|kholo|ko)\b|(?:پر|پہ|میں|کو|کھولو|سرچ|کرو|تلاش|ڈھونڈو|ابحث|عن)/gi,' ').replace(/\s+/g,' ').trim();
    if(!q||q.length>150)return null;
    const check=publicQuery(q);if(!check.ok)return{kind:'blocked',message:check.reason};
    return {kind:'command',type:'navigate',args:{url:prefix+encodeURIComponent(q),query:q,site},note:'site-search-recipe'};
  }
  return null;
}
