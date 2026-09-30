import { env, parseISODuration } from './_lib.mjs';

export function extractChannelRef(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Enter a YouTube channel URL or @handle.');
  if (raw.length > 300) throw new Error('That input is too long.');
  if (/^UC[\w-]{20,}$/i.test(raw)) return { type: 'id', value: raw };
  if (raw.startsWith('@')) return { type: 'handle', value: raw.slice(1) };
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'channel' && parts[1]) return { type: 'id', value: parts[1] };
    if (parts[0]?.startsWith('@')) return { type: 'handle', value: parts[0].slice(1) };
    if (parts[0] === 'user' && parts[1]) return { type: 'username', value: parts[1] };
  } catch (_) {}
  throw new Error('Use a YouTube @handle or a full /channel/ URL.');
}

export function extractVideoId(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Enter a YouTube video URL or video ID.');
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    if (url.hostname === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id || '')) return id;
    }
    const v = url.searchParams.get('v');
    if (/^[A-Za-z0-9_-]{11}$/.test(v || '')) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    for (const marker of ['shorts', 'embed', 'live']) {
      const i = parts.indexOf(marker);
      if (i >= 0 && /^[A-Za-z0-9_-]{11}$/.test(parts[i + 1] || '')) return parts[i + 1];
    }
  } catch (_) {}
  throw new Error('Use a valid YouTube watch, Shorts, live, youtu.be URL, or 11-character video ID.');
}

export async function yt(path, params) {
  const key = await import('./_owner-secret-vault.mjs').then(m=>m.getRuntimeSecret('YOUTUBE_API_KEY')).catch(()=>env('YOUTUBE_API_KEY'));
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  Object.entries({ ...params, key }).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  });
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || data?.error?.status || 'YouTube API error';
    throw new Error(`${reason}: ${data?.error?.message || 'Request failed.'}`);
  }
  return data;
}

export async function resolveChannel(input) {
  const ref = typeof input === 'string' ? extractChannelRef(input) : input;
  const params = { part: 'snippet,statistics,contentDetails' };
  if (ref.type === 'id') params.id = ref.value;
  if (ref.type === 'handle') params.forHandle = ref.value;
  if (ref.type === 'username') params.forUsername = ref.value;
  const data = await yt('channels', params);
  if (!data.items?.length) throw new Error('YouTube channel not found. Check the URL or handle.');
  return data.items[0];
}

export async function fetchVideo(videoId) {
  const data = await yt('videos', { part: 'snippet,statistics,contentDetails,status', id: videoId });
  if (!data.items?.length) throw new Error('Video not found or not publicly available.');
  return data.items[0];
}

export async function fetchRecentVideos(uploadsPlaylistId, maxResults = 30) {
  const capped = Math.max(5, Math.min(50, Number(maxResults) || 30));
  const playlist = await yt('playlistItems', {
    part: 'snippet,contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: String(capped)
  });
  const ids = (playlist.items || []).map(i => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const data = await yt('videos', {
    part: 'snippet,statistics,contentDetails,status',
    id: ids.join(',')
  });
  const byId = new Map((data.items || []).map(v => [v.id, v]));
  return ids.map(id => byId.get(id)).filter(Boolean);
}

export function median(nums) {
  const a = nums.map(Number).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return 0;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

export function quantile(nums, q) {
  const a = nums.map(Number).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return 0;
  const pos = (a.length - 1) * Math.max(0, Math.min(1, q));
  const base = Math.floor(pos);
  const rest = pos - base;
  return a[base + 1] !== undefined ? a[base] + rest * (a[base + 1] - a[base]) : a[base];
}

export function percentileRank(value, nums) {
  const a = nums.map(Number).filter(Number.isFinite);
  if (!a.length || !Number.isFinite(Number(value))) return null;
  const v = Number(value);
  const below = a.filter(x => x < v).length;
  const equal = a.filter(x => x === v).length;
  return Math.round(((below + equal * 0.5) / a.length) * 100);
}

export function ageDays(publishedAt) {
  const t = new Date(publishedAt || '').getTime();
  if (!Number.isFinite(t)) return null;
  const d = (Date.now() - t) / 86400000;
  return Math.max(1 / 24, d);
}

export function publicEngagementRate(v) {
  const views = Number(v.statistics?.viewCount || 0);
  if (!views) return null;
  const likes = Number(v.statistics?.likeCount || 0);
  const comments = Number(v.statistics?.commentCount || 0);
  return ((likes + comments) / views) * 100;
}

export function normalizeVideo(v) {
  const views = Number(v.statistics?.viewCount || 0);
  const likes = Number(v.statistics?.likeCount || 0);
  const comments = Number(v.statistics?.commentCount || 0);
  const days = ageDays(v.snippet?.publishedAt);
  const engagementRate = publicEngagementRate(v);
  return {
    id: v.id,
    title: v.snippet?.title || '',
    publishedAt: v.snippet?.publishedAt || null,
    thumbnail: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url || null,
    channelId: v.snippet?.channelId || null,
    channelTitle: v.snippet?.channelTitle || '',
    categoryId: v.snippet?.categoryId || null,
    durationSeconds: parseISODuration(v.contentDetails?.duration),
    views,
    likes,
    comments,
    engagementRate: engagementRate == null ? null : Number(engagementRate.toFixed(3)),
    likeRate: views ? Number(((likes / views) * 100).toFixed(3)) : null,
    commentRate: views ? Number(((comments / views) * 100).toFixed(3)) : null,
    ageDays: days == null ? null : Number(days.toFixed(2)),
    lifetimeViewsPerDay: days && views ? Number((views / days).toFixed(2)) : 0,
    url: `https://www.youtube.com/watch?v=${v.id}`
  };
}

export function channelPublicSummary(channel, videos) {
  const list = (videos || []).map(normalizeVideo).filter(v => v.views >= 0);
  const views = list.map(v => v.views);
  const engagement = list.map(v => v.engagementRate).filter(Number.isFinite);
  const velocity = list.map(v => v.lifetimeViewsPerDay).filter(Number.isFinite);
  const dates = list.map(v => new Date(v.publishedAt).getTime()).filter(Number.isFinite).sort((a, b) => b - a);
  const gaps = [];
  for (let i = 0; i < dates.length - 1; i++) gaps.push((dates[i] - dates[i + 1]) / 86400000);
  const totalRecentViews = views.reduce((a, b) => a + b, 0);
  const top3Views = [...views].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  const sumLikes = list.reduce((a, v) => a + v.likes, 0);
  const sumComments = list.reduce((a, v) => a + v.comments, 0);
  const weightedEngagementRate = totalRecentViews ? ((sumLikes + sumComments) / totalRecentViews) * 100 : 0;
  return {
    channel: {
      id: channel.id,
      title: channel.snippet?.title || '',
      handleUrl: `https://www.youtube.com/channel/${channel.id}`,
      description: channel.snippet?.description || '',
      publishedAt: channel.snippet?.publishedAt || null,
      country: channel.snippet?.country || null,
      thumbnail: channel.snippet?.thumbnails?.high?.url || channel.snippet?.thumbnails?.default?.url || null,
      subscribers: channel.statistics?.hiddenSubscriberCount ? null : Number(channel.statistics?.subscriberCount || 0),
      subscriberCountIsPublic: !channel.statistics?.hiddenSubscriberCount,
      totalViews: Number(channel.statistics?.viewCount || 0),
      videoCount: Number(channel.statistics?.videoCount || 0)
    },
    sampleSize: list.length,
    metrics: {
      averageViews: list.length ? Math.round(totalRecentViews / list.length) : 0,
      medianViews: Math.round(median(views)),
      p25Views: Math.round(quantile(views, 0.25)),
      p75Views: Math.round(quantile(views, 0.75)),
      weightedPublicEngagementRate: Number(weightedEngagementRate.toFixed(3)),
      medianPublicEngagementRate: Number(median(engagement).toFixed(3)),
      medianLifetimeViewsPerDay: Number(median(velocity).toFixed(2)),
      averageUploadGapDays: gaps.length ? Number((gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)) : null,
      top3RecentViewSharePct: totalRecentViews ? Number(((top3Views / totalRecentViews) * 100).toFixed(1)) : null
    },
    videos: list,
    methodology: {
      source: 'YouTube Data API v3 public channel/video statistics and metadata',
      engagementFormula: '(public likes + public comments) / public views × 100',
      velocityFormula: 'current public views / days since publication',
      caveat: 'Lifetime views/day is a transparent public-data rate, not a reconstruction of first-day or first-week velocity. Private impressions, CTR, watch time and retention are not available here and are never guessed.'
    }
  };
}
