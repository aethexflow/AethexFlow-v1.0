import { json, methodGuard, parseBody } from './_lib.mjs';
import { resolveChannel, fetchRecentVideos, channelPublicSummary } from './_youtube-public.mjs';

async function load(input) {
  const channel = await resolveChannel(input);
  const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error(`Uploads playlist unavailable for ${channel.snippet?.title || 'one channel'}.`);
  const videos = await fetchRecentVideos(uploads, 20);
  return channelPublicSummary(channel, videos);
}

export default async (request) => {
  const guard = methodGuard(request, ['POST']);
  if (guard) return guard;
  try {
    const body = await parseBody(request);
    if (!body.channelA || !body.channelB) throw new Error('Enter both YouTube channels.');
    const [a, b] = await Promise.all([load(body.channelA), load(body.channelB)]);
    return json(200, {
      ok: true,
      a,
      b,
      note: 'Metrics compare each channel’s current public data and recent-upload sample. They do not reveal private CTR, impressions, retention, revenue or audience analytics.'
    });
  } catch (error) {
    return json(400, { ok: false, error: error?.message || 'Unable to compare these channels.' });
  }
};
