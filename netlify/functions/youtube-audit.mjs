import { enforceCapability } from './_safety-store.mjs';
import { json, methodGuard, parseBody, env, clampNumber, categorizeVideos, parseISODuration, isShortVideo } from './_lib.mjs';
import { extractChannelRef } from './_youtube-channel-ref.mjs';

async function yt(path, params) {
  const key = await import('./_owner-secret-vault.mjs').then(m=>m.getRuntimeSecret('YOUTUBE_API_KEY')).catch(()=>env('YOUTUBE_API_KEY'));
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  Object.entries({ ...params, key }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url,{signal:AbortSignal.timeout(10000)});
  const data = await res.json();
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || data?.error?.status || 'YouTube API error';
    throw new Error(`${reason}: ${data?.error?.message || 'Request failed.'}`);
  }
  return data;
}

async function resolveChannel(ref) {
  const params = { part: 'snippet,statistics,contentDetails' };
  if (ref.type === 'id') params.id = ref.value;
  if (ref.type === 'handle') params.forHandle = ref.value;
  if (ref.type === 'username') params.forUsername = ref.value;
  const data = await yt('channels', params);
  if (!data.items?.length) throw new Error('YouTube channel not found. Check the URL or handle.');
  return data.items[0];
}

async function fetchVideos(uploadsPlaylistId) {
  if (!uploadsPlaylistId) return [];
  const playlist = await yt('playlistItems', {
    part: 'snippet,contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: '24'
  });
  const ids = (playlist.items || []).map(i => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const data = await yt('videos', {
    part: 'snippet,statistics,contentDetails',
    id: ids.join(',')
  });
  return data.items || [];
}

function median(nums) {
  if (!nums.length) return 0;
  const a = [...nums].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function daysBetween(a, b) {
  return Math.max(0, (new Date(a) - new Date(b)) / 86400000);
}

function scoreAudit(channel, videos) {
  const subs = channel.statistics?.hiddenSubscriberCount ? null : Number(channel.statistics?.subscriberCount ?? 0);
  const viewNums = videos.map(v => Number(v.statistics?.viewCount || 0));
  const likeNums = videos.map(v => Number(v.statistics?.likeCount || 0));
  const commentNums = videos.map(v => Number(v.statistics?.commentCount || 0));
  const avgViews = viewNums.length ? viewNums.reduce((a,b)=>a+b,0)/viewNums.length : 0;
  const medianViews = median(viewNums);
  const avgEngagement = videos.length && avgViews ? ((likeNums.reduce((a,b)=>a+b,0)+commentNums.reduce((a,b)=>a+b,0)) / videos.length) / avgViews : 0;
  const titled = videos.filter(v => (v.snippet?.title || '').trim().length >= 20).length;
  const descriptions = videos.filter(v => (v.snippet?.description || '').trim().length >= 120).length;
  const tags = videos.filter(v => Array.isArray(v.snippet?.tags) && v.snippet.tags.length >= 3).length;
  const recent = videos.map(v => new Date(v.snippet?.publishedAt)).filter(d => !Number.isNaN(d.getTime())).sort((a,b)=>a-b);
  let cadence = null;
  if (recent.length >= 2) cadence = daysBetween(recent[recent.length - 1], recent[0]) / (recent.length - 1);

  const viewsScore = subs ? clampNumber((avgViews / subs) * 30, 0, 30) : (avgViews > 0 ? 15 : 0);
  const metadataScore = ((titled / Math.max(1,videos.length))*10) + ((descriptions / Math.max(1,videos.length))*8) + ((tags / Math.max(1,videos.length))*5);
  const engagementScore = clampNumber(avgEngagement * 1000, 0, 22);
  const cadenceScore = cadence == null ? 4 : cadence <= 3 ? 15 : cadence <= 7 ? 12 : cadence <= 14 ? 8 : cadence <= 30 ? 5 : 2;
  const score = videos.length ? Math.round(clampNumber(viewsScore + metadataScore + engagementScore + cadenceScore, 0, 100)) : null;
  const grade = score === null ? null : score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'E';

  const opportunities = [];
  if (titled / Math.max(1,videos.length) < 0.8) opportunities.push('Tighten titles around a clear viewer promise and topic intent.');
  if (descriptions / Math.max(1,videos.length) < 0.7) opportunities.push('Strengthen descriptions with context, keywords, links and useful chaptering where relevant.');
  if (tags / Math.max(1,videos.length) < 0.6) opportunities.push('Use focused topic entities and supporting metadata instead of broad, repetitive tags.');
  if (cadence != null && cadence > 14) opportunities.push('Increase publishing consistency or use a sustainable schedule that the audience can anticipate.');
  if (subs && avgViews / subs < 0.15) opportunities.push('Investigate topic selection, packaging and audience alignment because recent views are modest relative to subscriber base.');
  if (!videos.length) opportunities.push('No recent public video data was available. A score cannot be calculated.');
  else if (!opportunities.length) opportunities.push('No major issue detected by these heuristics; test topic and packaging changes against real results.');

  // Positive counterpart to "opportunities" — what's already working, stated
  // only when the underlying number actually supports it. Nothing here is
  // invented; each line maps to a real computed metric above.
  const strengths = [];
  if (videos.length && titled / videos.length >= 0.8) strengths.push('Most titles are detailed enough to give search and viewers real context.');
  if (videos.length && descriptions / videos.length >= 0.7) strengths.push('Descriptions are generally substantial rather than left blank.');
  if (cadence != null && cadence <= 10) strengths.push(`Upload cadence is consistent, averaging about every ${Math.round(cadence)} day(s).`);
  if (avgEngagement * 100 >= 2) strengths.push(`Recent public engagement rate is ${(avgEngagement * 100).toFixed(2)}% across the analyzed sample.`);
  if (subs && avgViews / subs >= 0.15) strengths.push('Recent videos are reaching a strong share of the subscriber base.');
  if (medianViews > 0 && avgViews > 0 && medianViews / avgViews >= 0.6) strengths.push('View counts are fairly consistent across recent uploads rather than relying on one outlier video.');
  if (!strengths.length && videos.length) strengths.push('Not enough strong public signals to establish a specific strength.');

  const categories = categorizeVideos(videos);
  const shortsCount = videos.filter(v => isShortVideo(parseISODuration(v.contentDetails?.duration))).length;

  return {
    score, grade,
    metrics: {
      subscribers: subs,
      shortsCount,
      totalChannelViews: Number(channel.statistics?.viewCount || 0),
      videoCount: Number(channel.statistics?.videoCount || 0),
      videosAnalyzed: videos.length,
      averageViews: Math.round(avgViews),
      medianViews: Math.round(medianViews),
      avgEngagementRate: Number((avgEngagement * 100).toFixed(2)),
      titleCoverage: Number(((titled/Math.max(1,videos.length))*100).toFixed(0)),
      descriptionCoverage: Number(((descriptions/Math.max(1,videos.length))*100).toFixed(0)),
      tagsCoverage: Number(((tags/Math.max(1,videos.length))*100).toFixed(0)),
      averageDaysBetweenUploads: cadence == null ? null : Number(cadence.toFixed(1)),
      primaryCategory: categories[0]?.name || null
    },
    opportunities,
    strengths,
    methodology: 'Public YouTube Data API v3 channel and up to 24 recent-video metadata/statistics. Subscriber count can be hidden. This is an AethexFlow heuristic, not an official YouTube score. Lifetime view counts mix videos of different ages; it cannot measure CTR, impressions, retention or audience demographics from public data.'
  };
}

export default async (request) => {
  const safetyState=await enforceCapability('public-tools'); if(!safetyState.allowed) return new Response(JSON.stringify({ok:false,code:'AETHEX_SAFETY_STOP',error:`AethexFlow is ${safetyState.state}. Public tool execution is disabled.`}),{status:503,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});

  const guard = methodGuard(request, ['POST']);
  if (guard) return guard;
  try {
    const body = await parseBody(request);
    const ref = extractChannelRef(body.channel);
    const channel = await resolveChannel(ref);
    const videos = await fetchVideos(channel.contentDetails?.relatedPlaylists?.uploads);
    const audit = scoreAudit(channel, videos);
    return json(200, {
      ok: true,
      channel: {
        id: channel.id,
        title: channel.snippet?.title || '',
        description: channel.snippet?.description || '',
        publishedAt: channel.snippet?.publishedAt || null,
        country: channel.snippet?.country || null,
        thumbnail: channel.snippet?.thumbnails?.high?.url || channel.snippet?.thumbnails?.default?.url || null,
        url: `https://www.youtube.com/channel/${channel.id}`
      },
      audit,
      videos: videos.map(v => ({
        id: v.id,
        title: v.snippet?.title || '',
        publishedAt: v.snippet?.publishedAt || null,
        views: Number(v.statistics?.viewCount || 0),
        likes: Number(v.statistics?.likeCount || 0),
        comments: Number(v.statistics?.commentCount || 0),
        thumbnail: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url || null,
        isShort: isShortVideo(parseISODuration(v.contentDetails?.duration)),
        url: `https://www.youtube.com/watch?v=${v.id}`
      }))
    });
  } catch (error) {
    console.error(error);
    const message = error?.message || 'Audit failed.';
    return json(/Missing Netlify environment variable|quotaExceeded|dailyLimitExceeded/i.test(message) ? 503 : /YouTube API error|Request failed|forbidden|keyInvalid/i.test(message) ? 502 : 400,
      { ok: false, error: /Missing Netlify environment variable/.test(message) ? 'YouTube API is not configured on this deployment.' : message });
  }
};

export const config = {
  path: '/.netlify/functions/youtube-audit',
  rateLimit: {
    windowLimit: 8,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
