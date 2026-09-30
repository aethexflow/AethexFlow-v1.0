import { json, methodGuard, parseBody } from './_lib.mjs';
import { resolveChannel, fetchRecentVideos, channelPublicSummary } from './_youtube-public.mjs';

export default async (request) => {
  const guard = methodGuard(request, ['POST']);
  if (guard) return guard;
  try {
    const body = await parseBody(request);
    const channel = await resolveChannel(body.channel);
    const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) throw new Error('This channel does not expose a public uploads playlist.');
    const videos = await fetchRecentVideos(uploads, 30);
    const summary = channelPublicSummary(channel, videos);
    return json(200, { ok: true, ...summary });
  } catch (error) {
    return json(400, { ok: false, error: error?.message || 'Unable to analyze this channel.' });
  }
};
