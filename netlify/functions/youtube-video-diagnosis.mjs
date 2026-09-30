import { json, methodGuard, parseBody } from './_lib.mjs';
import {
  extractVideoId, fetchVideo, resolveChannel, fetchRecentVideos, normalizeVideo,
  publicEngagementRate, median, percentileRank
} from './_youtube-public.mjs';

function roundRatio(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return null;
  return Number((a / b).toFixed(2));
}

export default async (request) => {
  const guard = methodGuard(request, ['POST']);
  if (guard) return guard;
  try {
    const body = await parseBody(request);
    const videoId = extractVideoId(body.video);
    const rawVideo = await fetchVideo(videoId);
    const current = normalizeVideo(rawVideo);
    const channel = await resolveChannel({ type: 'id', value: rawVideo.snippet?.channelId });
    const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
    const recentRaw = uploads ? await fetchRecentVideos(uploads, 30) : [];
    const recent = recentRaw.map(normalizeVideo);
    const comparables = recent.filter(v => v.id !== videoId && v.views >= 0);
    const viewValues = comparables.map(v => v.views);
    const engagementValues = comparables.map(v => v.engagementRate).filter(Number.isFinite);
    const velocityValues = comparables.map(v => v.lifetimeViewsPerDay).filter(Number.isFinite);

    const medViews = median(viewValues);
    const medEng = median(engagementValues);
    const medVelocity = median(velocityValues);
    const viewPct = percentileRank(current.views, viewValues);
    const engPct = percentileRank(current.engagementRate, engagementValues);
    const velPct = percentileRank(current.lifetimeViewsPerDay, velocityValues);

    let verdict = 'Mixed / typical public signals';
    let verdictTone = 'neutral';
    if ((current.ageDays || 0) < 1) {
      verdict = 'Too early for a stable public-data verdict';
      verdictTone = 'caution';
    } else if ((velPct ?? 50) >= 80 && (engPct ?? 50) >= 50) {
      verdict = 'Strong public performance vs recent uploads';
      verdictTone = 'strong';
    } else if ((velPct ?? 50) >= 65) {
      verdict = 'Above recent public baseline';
      verdictTone = 'strong';
    } else if ((velPct ?? 50) <= 25 && (engPct ?? 50) >= 60) {
      verdict = 'Lower view velocity, comparatively strong viewer interaction';
      verdictTone = 'caution';
    } else if ((velPct ?? 50) <= 25 && (engPct ?? 50) <= 35) {
      verdict = 'Below recent public baseline on both view velocity and interaction';
      verdictTone = 'weak';
    }

    const limitations = [
      'Public data cannot reveal impressions, CTR, audience retention, watch time, traffic-source impressions or revenue.',
      'Lifetime views/day is a current public-data rate, not a reconstruction of how every older video performed at the same age.',
      'A low public-data result identifies what is observable; it does not prove why YouTube distributed the video the way it did.'
    ];
    if ((current.ageDays || 0) < 7) limitations.unshift('This video is less than 7 days old, so its public view rate can change quickly.');

    return json(200, {
      ok: true,
      video: current,
      channel: {
        id: channel.id,
        title: channel.snippet?.title || '',
        thumbnail: channel.snippet?.thumbnails?.default?.url || null,
        subscribers: channel.statistics?.hiddenSubscriberCount ? null : Number(channel.statistics?.subscriberCount || 0)
      },
      comparison: {
        sampleSize: comparables.length,
        recentMedianViews: Math.round(medViews),
        recentMedianPublicEngagementRate: Number(medEng.toFixed(3)),
        recentMedianLifetimeViewsPerDay: Number(medVelocity.toFixed(2)),
        viewMultiple: roundRatio(current.views, medViews),
        engagementMultiple: roundRatio(Number(publicEngagementRate(rawVideo)), medEng),
        lifetimeVelocityMultiple: roundRatio(current.lifetimeViewsPerDay, medVelocity),
        viewsPercentile: viewPct,
        engagementPercentile: engPct,
        lifetimeVelocityPercentile: velPct,
        verdict,
        verdictTone
      },
      comparables: comparables.slice(0, 12),
      methodology: {
        source: 'YouTube Data API v3 public video/channel statistics and metadata',
        formulas: {
          publicEngagementRate: '(likes + comments) / views × 100',
          lifetimeViewsPerDay: 'current public views / days since publication',
          percentiles: 'current value ranked against the channel’s recent public-upload sample'
        },
        limitations
      }
    });
  } catch (error) {
    return json(400, { ok: false, error: error?.message || 'Unable to diagnose this video.' });
  }
};
