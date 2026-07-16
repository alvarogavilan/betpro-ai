const METRICS = Object.freeze([
  'impressions',
  'engagements',
  'linkClicks',
  'followersGained',
  'telegramJoins',
  'videoViews',
  'videoCompletions'
]);

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function rate(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : 0;
}

export function recordMarketingOutcome(input = {}) {
  const blockers = [];
  const campaignId = String(input.campaignId || '').trim();
  const publishedAt = String(input.publishedAt || '').trim();
  const channel = String(input.channel || '').trim().toUpperCase();

  if (!campaignId) blockers.push('CAMPAIGN_ID_REQUIRED');
  if (!publishedAt || Number.isNaN(new Date(publishedAt).getTime())) blockers.push('VALID_PUBLISHED_AT_REQUIRED');
  if (!['X', 'TELEGRAM_FREE'].includes(channel)) blockers.push('SUPPORTED_CHANNEL_REQUIRED');

  const metrics = Object.fromEntries(METRICS.map((key) => [key, number(input.metrics?.[key])]));
  const engagementRate = rate(metrics.engagements, metrics.impressions);
  const clickThroughRate = rate(metrics.linkClicks, metrics.impressions);
  const followerConversionRate = rate(metrics.followersGained, metrics.impressions);
  const telegramConversionRate = rate(metrics.telegramJoins, metrics.linkClicks || metrics.impressions);
  const videoCompletionRate = rate(metrics.videoCompletions, metrics.videoViews);

  return {
    ok: blockers.length === 0,
    state: blockers.length ? 'BLOCKED' : 'MARKETING_OUTCOME_RECORDED',
    blockers,
    memory: blockers.length ? null : {
      campaignId,
      channel,
      publishedAt: new Date(publishedAt).toISOString(),
      format: String(input.format || 'TEXT').toUpperCase(),
      topic: String(input.topic || 'GENERAL').toUpperCase(),
      hook: String(input.hook || '').trim(),
      callToAction: String(input.callToAction || '').trim(),
      hashtags: Array.isArray(input.hashtags) ? input.hashtags.map(String).filter(Boolean) : [],
      metrics,
      derived: {
        engagementRate,
        clickThroughRate,
        followerConversionRate,
        telegramConversionRate,
        videoCompletionRate
      },
      learnings: Array.isArray(input.learnings) ? input.learnings.map(String).filter(Boolean) : [],
      source: 'FIRST_PARTY_ACCOUNT_OBSERVATION'
    }
  };
}

export function rankMarketingOutcomes(records = [], objective = 'ENGAGEMENT') {
  const valid = records.filter((record) => record?.campaignId && record?.derived);
  const score = (record) => {
    if (objective === 'TELEGRAM_GROWTH') return record.derived.telegramConversionRate;
    if (objective === 'FOLLOWER_GROWTH') return record.derived.followerConversionRate;
    if (objective === 'TRAFFIC') return record.derived.clickThroughRate;
    if (objective === 'VIDEO_RETENTION') return record.derived.videoCompletionRate;
    return record.derived.engagementRate;
  };

  return [...valid]
    .sort((a, b) => score(b) - score(a))
    .map((record, index) => ({ rank: index + 1, campaignId: record.campaignId, score: score(record), record }));
}

export { METRICS };
export default { recordMarketingOutcome, rankMarketingOutcomes, METRICS };
