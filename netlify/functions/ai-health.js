const { json, methodGuard } = require('./ai-lib/http');
exports.handler = async (event) => {
  const guard = methodGuard(event, ['GET']); if (guard) return guard;
  return json(200, { ok: true, service: 'Aethex Flow AI Gateway', version: '2.0.0-phase2-ai-engine', time: new Date().toISOString() });
};
