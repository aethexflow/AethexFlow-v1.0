import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';

export function json(statusCode, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

// A 204 response must never carry a body (the Fetch spec forbids it, and
// Node's Response constructor throws "Invalid response status code 204" if
// you try). The previous version passed json(204, {}) here, which crashed
// every OPTIONS preflight request with an unhandled 500. Fixed by returning
// a true empty-body Response for 204s.
export function noContent(extraHeaders = {}) {
  return new Response(null, { status: 204, headers: extraHeaders });
}

export function methodGuard(request, methods = ['POST']) {
  if (request.method === 'OPTIONS') return noContent();
  if (!methods.includes(request.method)) return json(405, { error: 'Method not allowed.' });
  return null;
}

export async function parseBody(request) {
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error('Invalid JSON body.');
  }
}

export function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing Netlify environment variable: ${name}`);
  return value;
}

export function safeId() {
  return randomUUID();
}

export function hmacHex(secret, rawBody) {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function timingSafeHexEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function clampNumber(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

// Parses YouTube's ISO 8601 video duration (e.g. "PT1M45S", "PT38S") into
// total seconds. Returns 0 for anything unparseable rather than throwing,
// since a bad/missing duration should never break the audit.
export function parseISODuration(iso) {
  if (!iso) return 0;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  const [, h, m, s] = match;
  return (Number(h) || 0) * 3600 + (Number(m) || 0) * 60 + (Number(s) || 0);
}

// YouTube's own cutoff for Shorts eligibility is 3 minutes (raised from 60s
// in 2024). Used purely to pick the right thumbnail aspect ratio in the
// report — not part of the scoring logic.
export function isShortVideo(durationSeconds) {
  return durationSeconds > 0 && durationSeconds <= 180;
}

// Standard fixed YouTube video category IDs (these never change — they are
// a public, documented enum, not something fetched per-channel).
export const YT_CATEGORY_MAP = {
  1: 'Film & Animation', 2: 'Autos & Vehicles', 10: 'Music', 15: 'Pets & Animals',
  17: 'Sports', 18: 'Short Movies', 19: 'Travel & Events', 20: 'Gaming',
  21: 'Videoblogging', 22: 'People & Blogs', 23: 'Comedy', 24: 'Entertainment',
  25: 'News & Politics', 26: 'Howto & Style', 27: 'Education',
  28: 'Science & Technology', 29: 'Nonprofits & Activism',
};
export function categoryName(id) {
  return YT_CATEGORY_MAP[String(id)] || 'Other';
}

// Groups a list of YouTube video resources by category and returns each
// group's video count and total views — used to find a channel's primary
// content category and, for the paid tier, which category actually earns
// the most views (not just the most uploads).
export function categorizeVideos(videos) {
  const groups = new Map();
  for (const v of videos) {
    const id = v.snippet?.categoryId;
    const name = categoryName(id);
    const views = Number(v.statistics?.viewCount || 0);
    const g = groups.get(name) || { name, count: 0, views: 0 };
    g.count += 1;
    g.views += views;
    groups.set(name, g);
  }
  return [...groups.values()].sort((a, b) => b.views - a.views);
}
