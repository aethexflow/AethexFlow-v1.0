import { json, methodGuard } from './_lib.mjs';

export default async (request) => {
  const guard = methodGuard(request, ['GET']);
  if (guard) return guard;
  return json(200, {
    ok: true,
    service: 'Aethex Flow',
    integrations: {
      youtube: !!process.env.YOUTUBE_API_KEY,
      lemonWebhookSecret: !!process.env.LEMON_WEBHOOK_SECRET,
    },
    configuredProduct: process.env.AETHEX_SINGLE_TOOL_PRODUCT_ID || process.env.LEMON_PRODUCT_ID || '1380904',
    configuredVariant: process.env.AETHEX_SINGLE_TOOL_VARIANT_ID || process.env.LEMON_VARIANT_ID || '2157049',
    note: 'This system now verifies payment via Lemon Squeezy license keys, validated live on each request. No database/storage dependency.',
  });
};

export const config = {
  path: '/.netlify/functions/health',
  rateLimit: {
    windowLimit: 30,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
