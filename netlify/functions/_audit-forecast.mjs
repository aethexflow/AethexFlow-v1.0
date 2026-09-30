const round = value => Math.max(0, Math.round(value));
const percentile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[Math.min(lower + 1, sorted.length - 1)] * weight;
};

const weights = {
  audienceFit: .18, momentum: .12, competition: .07, novelty: .05,
  packaging: .20, retention: .20, satisfaction: .18
};

// Scenario variables represent USER ASSUMPTIONS, never measured CTR/retention.
export function buildForecast(videos, supplied = {}, now = Date.now()) {
  const factors = {};
  for (const name of Object.keys(weights)) {
    const raw = supplied[name] ?? 1;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < .75 || raw > 1.25) {
      throw Object.assign(new Error(`${name} must be a numeric assumption between 0.75 and 1.25.`), {statusCode: 400});
    }
    factors[name] = raw;
  }
  const samples = videos.filter(v => {
    const published = Date.parse(v.snippet?.publishedAt ?? '');
    const age = (now - published) / 86400000;
    return Number.isFinite(age) && age >= 7 && age <= 35 &&
      Number.isFinite(Number(v.statistics?.viewCount)) && Number(v.statistics.viewCount) >= 0;
  }).map(v => Number(v.statistics.viewCount));

  const basis = 'Views accumulated so far by uploads aged 7–35 days; this is not a standardized seven-day view count.';
  if (samples.length < 5) return {
    available: false, sampleSize: samples.length,
    reason: 'At least five public videos aged 7–35 days are required for an illustrative scenario.', basis,
    limitation: 'No forecast can be inferred reliably from this sample.'
  };
  const adjustment = Math.max(.70, Math.min(1.30,
    Object.entries(weights).reduce((sum, [name, weight]) => sum + ((name === 'competition' ? 2 - factors[name] : factors[name]) - 1) * weight, 1)
  ));
  const values = [percentile(samples, .10), percentile(samples, .50), percentile(samples, .90)].map(v => round(v * adjustment));
  return {
    available: true, sampleSize: samples.length, factors, scenarioAdjustment: Number(adjustment.toFixed(3)),
    p10: values[0], p50: values[1], p90: values[2], basis,
    limitation: 'Illustrative next-upload scenarios based on uneven-age public lifetime views and user assumptions. Not a probability forecast or guaranteed result; private CTR, retention and impressions are unavailable.'
  };
}