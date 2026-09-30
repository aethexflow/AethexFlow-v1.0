import { json, noContent, hmacHex, timingSafeHexEqual } from './_lib.mjs';

// This webhook is now optional/informational only — payment verification
// for unlocking content happens live via license key validation
// (see paid-audit.js). This still verifies the signature and logs the
// event so you have a record of orders/refunds in your Netlify function logs.

export default async (request) => {
  if (request.method === 'OPTIONS') return noContent();
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed.' });

  try {
    let secret='';try{secret=await (await import('./_owner-secret-vault.mjs')).getRuntimeSecret('LEMONSQUEEZY_WEBHOOK_SECRET')}catch{};secret=secret||process.env.LEMON_WEBHOOK_SECRET;
    if (!secret) return json(500, { error: 'Webhook secret is not configured.' });
    const rawBody = await request.text();
    const received = request.headers.get('x-signature') || '';
    const expected = hmacHex(secret, rawBody);
    if (!timingSafeHexEqual(expected, received)) return json(401, { error: 'Invalid webhook signature.' });

    const payload = JSON.parse(rawBody);
    const eventName = payload?.meta?.event_name;
    console.log('Lemon Squeezy webhook received:', eventName, 'order:', payload?.data?.id, 'status:', payload?.data?.attributes?.status);

    return json(200, { ok: true, logged: eventName || 'unknown_event' });
  } catch (error) {
    console.error(error);
    return json(500, { ok: false, error: 'Webhook processing failed.' });
  }
};

export const config = {
  path: '/.netlify/functions/lemon-webhook',
  rateLimit: {
    windowLimit: 60,
    windowSize: 60,
    aggregateBy: ['domain'],
  },
};
