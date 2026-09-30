import { json, methodGuard, parseBody, env, timingSafeHexEqual, categorizeVideos, parseISODuration, isShortVideo } from './_lib.mjs';
import { enforceCapability } from './_safety-store.mjs';
import { extractChannelRef } from './_youtube-channel-ref.mjs';
import { buildForecast } from './_audit-forecast.mjs';

// Validate the license key directly with Lemon Squeezy. No database needed —
// this is a pure stateless HTTP call, so no npm dependency and no build step
// required. Works with manual/drag-and-drop Netlify deploys.
async function validateLicense(licenseKey) {
  const form = new URLSearchParams({ license_key: licenseKey });
  const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `License validation failed (HTTP ${res.status}).`);
  return data;
}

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
  const playlist = await yt('playlistItems', { part: 'snippet,contentDetails', playlistId: uploadsPlaylistId, maxResults: '24' });
  const ids = (playlist.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const data = await yt('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') });
  return data.items || [];
}

function median(nums) {
  if (!nums.length) return 0;
  const a = [...nums].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

export default async (request) => {
  const safetyState = await enforceCapability('public-tools');
  if (!safetyState.allowed) return json(503, {ok: false, code: 'AETHEX_SAFETY_STOP', error: 'Paid audit is disabled by the global safety control.'});
  const guard = methodGuard(request, ['POST']);
  if (guard) return guard;
  try {
    const body = await parseBody(request);
    const channelInput = String(body.channel || '').trim();
    const licenseKey = String(body.licenseKey || '').trim();
    if (!channelInput) return json(400, { ok: false, error: 'Channel URL or @handle is required.' });
    if (channelInput.length > 300) return json(400, {ok:false,error:'Channel input is too long.'});
    if (!licenseKey) return json(402, { ok: false, error: 'License key is required. Purchase the full audit to receive a valid license key.' });
    if (licenseKey.length > 200) return json(400, { ok: false, error: 'That does not look like a valid license key.' });
    const ref = extractChannelRef(channelInput);
    // Reject invalid assumptions before calling the paid license service or YouTube.
    buildForecast([], body.forecastFactors || {});

    // Owner-only override: lets the site owner test/demo the paid tier
    // without a real Lemon Squeezy purchase. Only works if OWNER_MASTER_KEY
    // is set in Netlify env vars, and only for that exact secret — never
    // shipped to the client, never logged. Real customer license keys still
    // go through full Lemon Squeezy validation below, unaffected.
    const masterKey = process.env.OWNER_MASTER_KEY;
    const isOwnerOverride = !!masterKey && licenseKey.length === masterKey.length && timingSafeHexEqual(licenseKey, masterKey);

    if (!isOwnerOverride) {
      const licenseCheck = await validateLicense(licenseKey);
      // A newly purchased, never-activated Lemon license is legitimately 'inactive'.
      // Invalid, expired and disabled keys must still fail closed.
      if (!licenseCheck.valid || !['inactive','active'].includes(String(licenseCheck.license_key?.status || '').toLowerCase())) {
        return json(402, { ok: false, error: 'That license key is not valid or has already been used up.' });
      }
      const expectedProductId = process.env.LEMON_PRODUCT_ID || process.env.AETHEX_SINGLE_TOOL_PRODUCT_ID || '1380904';
      const expectedVariantId = process.env.LEMON_VARIANT_ID || process.env.AETHEX_SINGLE_TOOL_VARIANT_ID || '2157049';
      const toolsCreatorProductId = process.env.AETHEX_TOOLS_CREATOR_PRODUCT_ID || process.env.AETHEX_SINGLE_TOOL_PRODUCT_ID || '1380904';
      const toolsCreatorVariantId = process.env.AETHEX_TOOLS_CREATOR_VARIANT_ID || process.env.AETHEX_SINGLE_TOOL_VARIANT_ID || '2157049';
      const singleToolProductId = process.env.AETHEX_SINGLE_TOOL_PRODUCT_ID || '1380904';
      const singleToolVariantId = process.env.AETHEX_SINGLE_TOOL_VARIANT_ID || '2157049';
      const metaProduct = String(licenseCheck.meta?.product_id || '');
      const metaVariant = String(licenseCheck.meta?.variant_id || '');
      const auditMatch = metaProduct === String(expectedProductId) && metaVariant === String(expectedVariantId);
      const toolsCreatorMatch = metaProduct === String(toolsCreatorProductId) && metaVariant === String(toolsCreatorVariantId);
      const singleToolMatch = metaProduct === String(singleToolProductId) && metaVariant === String(singleToolVariantId);
      if (!auditMatch && !toolsCreatorMatch && !singleToolMatch) {
        return json(402, { ok: false, error: 'This license key is not for the configured AethexFLOW TOOL monthly product.' });
      }
    }

    const channel = await resolveChannel(ref);
    const videos = await fetchVideos(channel.contentDetails?.relatedPlaylists?.uploads);
    const forecast = buildForecast(videos, body.forecastFactors || {});

    const viewNums = videos.map((v) => Number(v.statistics?.viewCount || 0));
    const likeNums = videos.map((v) => Number(v.statistics?.likeCount || 0));
    const commentNums = videos.map((v) => Number(v.statistics?.commentCount || 0));
    const avgViews = viewNums.length ? viewNums.reduce((a, b) => a + b, 0) / viewNums.length : 0;
    const avgLikes = likeNums.length ? likeNums.reduce((a, b) => a + b, 0) / likeNums.length : 0;
    const avgComments = commentNums.length ? commentNums.reduce((a, b) => a + b, 0) / commentNums.length : 0;
    const engagementRate = avgViews > 0 ? (((avgLikes + avgComments) / avgViews) * 100).toFixed(2) : '0.00';

    const titleLengths = videos.map((v) => (v.snippet?.title || '').length);
    const avgTitleLength = titleLengths.length ? Math.round(titleLengths.reduce((a, b) => a + b, 0) / titleLengths.length) : 0;
    const titlesInIdealRange = titleLengths.filter((l) => l >= 40 && l <= 60).length;
    const titleScorePct = titleLengths.length ? Math.round((titlesInIdealRange / titleLengths.length) * 100) : 0;

    const descLengths = videos.map((v) => (v.snippet?.description || '').length);
    const avgDescLength = descLengths.length ? Math.round(descLengths.reduce((a, b) => a + b, 0) / descLengths.length) : 0;
    const videosWithThinDesc = descLengths.filter((l) => l < 250).length;

    const publishDates = videos.map((v) => new Date(v.snippet?.publishedAt).getTime()).filter((t) => !Number.isNaN(t)).sort((a, b) => b - a);
    let avgDaysBetweenUploads = null;
    if (publishDates.length >= 2) {
      const gaps = [];
      for (let i = 0; i < publishDates.length - 1; i++) gaps.push((publishDates[i] - publishDates[i + 1]) / 86400000);
      avgDaysBetweenUploads = Math.round((gaps.reduce((a, b) => a + b, 0) / gaps.length) * 10) / 10;
    }

    const topVideos = videos
      .map((v) => {
        const views = Number(v.statistics?.viewCount || 0);
        const likes = Number(v.statistics?.likeCount || 0);
        const comments = Number(v.statistics?.commentCount || 0);
        const engagement = views > 0 ? Number((((likes + comments) / views) * 100).toFixed(2)) : 0;
        const titleLength = (v.snippet?.title || '').length;
        const descriptionLength = (v.snippet?.description || '').length;
        const titleScore = titleLength >= 40 && titleLength <= 60 ? 100 : titleLength >= 30 && titleLength <= 70 ? 70 : 45;
        const descriptionScore = descriptionLength >= 250 ? 100 : descriptionLength >= 120 ? 70 : 40;
        const diagnosticScore = Math.round(titleScore * .4 + descriptionScore * .2 + Math.min(100, engagement * 20) * .4);
        return {
          title: v.snippet?.title || '',
          views,
          likes,
          comments,
          engagementRate: engagement,
          diagnosticScore,
          titleLength,
          descriptionLength,
          publishedAt: v.snippet?.publishedAt || null,
          thumbnail: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url || null,
          // Real signal from contentDetails.duration, not a guess — used by
          // the report to render Shorts thumbnails in their native 9:16
          // crop instead of squashing them into a 16:9 box.
          isShort: isShortVideo(parseISODuration(v.contentDetails?.duration)),
        };
      })
      .sort((a, b) => b.views - a.views);

    const shortsCount = topVideos.filter((v) => v.isShort).length;

    // Category mix weighted by actual views (which category is really
    // earning attention), not just upload count — computed from the same
    // categoryId field YouTube returns on every video, so nothing here is
    // guessed or hardcoded per channel.
    const categoryGroups = categorizeVideos(videos);
    const totalCategoryViews = categoryGroups.reduce((a, g) => a + g.views, 0) || 1;
    const categoryMix = categoryGroups.slice(0, 5).map((g) => ({
      name: g.name,
      count: g.count,
      pct: Math.round((g.views / totalCategoryViews) * 100),
    }));

    const consistencyLabel = avgDaysBetweenUploads == null ? 'Review' : avgDaysBetweenUploads <= 10 ? 'Good' : avgDaysBetweenUploads <= 21 ? 'Watch' : 'Needs work';
    const consistencyInsight = avgDaysBetweenUploads == null
      ? 'Not enough recent uploads were available to establish a reliable publishing interval.'
      : avgDaysBetweenUploads <= 10
        ? `The recent upload gap averages ${avgDaysBetweenUploads} days. Keep the cadence repeatable rather than chasing volume.`
        : `The recent upload gap averages ${avgDaysBetweenUploads} days. A tighter, sustainable schedule may help maintain audience expectations.`;
    const titleInsight = titleScorePct >= 70
      ? `Most recent titles fall inside or close to the 40–60 character editorial target (${titleScorePct}%). Focus next on clarity, specificity and stronger topic-first phrasing.`
      : `Only ${titleScorePct}% of recent titles fall inside the 40–60 character editorial target. Tighten packaging while preserving a clear promise.`;
    const descriptionInsight = videosWithThinDesc === 0
      ? 'Recent descriptions are not materially thin. Use the available space to strengthen context, entities and supporting links where appropriate.'
      : `${videosWithThinDesc} of ${videos.length} analyzed videos have descriptions under 250 characters. Add concise context, relevant entities and useful supporting information.`;
    const priorities = [];
    if (titleScorePct < 70) priorities.push(`Improve title packaging: only ${titleScorePct}% of recent titles sit in the 40–60 character editorial target.`);
    if (videosWithThinDesc > 0) priorities.push(`Strengthen thin descriptions on ${videosWithThinDesc} recent videos to improve contextual clarity.`);
    if (avgDaysBetweenUploads != null && avgDaysBetweenUploads > 10) priorities.push(`Tighten the publishing cadence from an average ${avgDaysBetweenUploads}-day gap to a more repeatable schedule.`);
    if (Number(engagementRate) < 2) priorities.push(`Increase viewer interaction: current average engagement is ${engagementRate}%. Build stronger prompts, hooks and comment-worthy angles.`);
    priorities.push('Use the strongest-performing topic and packaging patterns as the template for the next content batch.');
    priorities.push('Review median views after each 4–6 video batch instead of relying only on single-video spikes.');

    return json(200, {
      ok: true,
      channel: { title: channel.snippet?.title || '', thumbnail: channel.snippet?.thumbnails?.medium?.url || null },
      paid: {
        forecast,
        engagementRatePct: engagementRate,
        avgTitleLength,
        titleLengthScorePct: titleScorePct,
        avgDescriptionLength: avgDescLength,
        videosWithThinDescriptions: videosWithThinDesc,
        videosAnalyzed: videos.length,
        avgDaysBetweenUploads,
        medianViews: Math.round(median(viewNums)),
        shortsCount,
        // Send every analyzed video, not just the top-by-views slice — the
        // "latest uploads" section on the report needs the most recently
        // published videos, which are not necessarily the highest-viewed ones.
        topVideos,
        categoryMix,
        consistencyLabel,
        consistencyInsight,
        titleInsight,
        descriptionInsight,
        priorities: priorities.slice(0, 6),
      },
    });
  } catch (error) {
    const message = error?.message || 'Paid audit failed.';
    const upstream = /License validation failed|YouTube API error|Request failed|forbidden|keyInvalid/i.test(message);
    const unconfigured = /Missing Netlify environment variable|quotaExceeded|dailyLimitExceeded/i.test(message);
    const invalidInput = /channel URL|YouTube \/channel|YouTube \/user|YouTube \/@handle|valid YouTube|Channel input|handle\.|legacy \/c\//i.test(message);
    return json(error?.statusCode || (invalidInput ? 400 : unconfigured ? 503 : upstream ? 502 : 500), {ok:false,error:
      /Missing Netlify environment variable/.test(message) ? 'YouTube API is not configured on this deployment.' :
      upstream ? 'Upstream license or YouTube service is unavailable. Please retry later.' : message});
  }
};

export const config = {
  path: '/.netlify/functions/paid-audit',
  rateLimit: {
    windowLimit: 10,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
