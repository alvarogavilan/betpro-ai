const text = (value) => String(value ?? '').trim();
const number = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const METRICS = [
  'impressions',
  'profileVisits',
  'followersGained',
  'reposts',
  'replies',
  'telegramClicks'
];

export function normalizeGrowthSnapshot(input = {}) {
  return {
    postId: text(input.postId),
    format: text(input.format) || 'unknown',
    eventType: text(input.eventType) || 'unknown',
    measuredAt: text(input.measuredAt) || new Date().toISOString(),
    impressions: number(input.impressions),
    profileVisits: number(input.profileVisits),
    followersGained: number(input.followersGained),
    reposts: number(input.reposts),
    replies: number(input.replies),
    telegramClicks: number(input.telegramClicks)
  };
}

export function calculateGrowthDelta(previous = {}, current = {}) {
  const before = normalizeGrowthSnapshot(previous);
  const after = normalizeGrowthSnapshot(current);
  const delta = {};
  for (const metric of METRICS) delta[metric] = Math.max(0, after[metric] - before[metric]);
  return {
    postId: after.postId || before.postId,
    format: after.format !== 'unknown' ? after.format : before.format,
    eventType: after.eventType !== 'unknown' ? after.eventType : before.eventType,
    measuredAt: after.measuredAt,
    ...delta
  };
}

export function scoreGrowthResult(input = {}) {
  const metrics = normalizeGrowthSnapshot(input);
  const impressions = Math.max(1, metrics.impressions);
  const profileVisitRate = metrics.profileVisits / impressions;
  const followerConversionRate = metrics.followersGained / impressions;
  const engagementRate = (metrics.reposts + metrics.replies) / impressions;
  const telegramCtr = metrics.telegramClicks / impressions;
  const score = (
    followerConversionRate * 45 +
    telegramCtr * 30 +
    profileVisitRate * 15 +
    engagementRate * 10
  ) * 100;
  return {
    ...metrics,
    profileVisitRate,
    followerConversionRate,
    engagementRate,
    telegramCtr,
    score: Number(score.toFixed(4))
  };
}

export function rankGrowthFormats(results = [], options = {}) {
  const minimumImpressions = Math.max(1, number(options.minimumImpressions) || 100);
  const groups = new Map();
  for (const raw of Array.isArray(results) ? results : []) {
    const result = scoreGrowthResult(raw);
    if (!result.postId || result.impressions < minimumImpressions) continue;
    const key = `${result.format}::${result.eventType}`;
    const group = groups.get(key) || {
      format: result.format,
      eventType: result.eventType,
      posts: 0,
      impressions: 0,
      profileVisits: 0,
      followersGained: 0,
      reposts: 0,
      replies: 0,
      telegramClicks: 0
    };
    group.posts += 1;
    for (const metric of METRICS) group[metric] += result[metric];
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => ({ ...scoreGrowthResult(group), posts: group.posts }))
    .sort((left, right) => right.score - left.score || right.followersGained - left.followersGained || right.impressions - left.impressions)
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

export function recommendGrowthFormat(results = [], options = {}) {
  const ranking = rankGrowthFormats(results, options);
  if (!ranking.length) {
    return {
      ok: false,
      blocker: 'X_GROWTH_EVIDENCE_INSUFFICIENT',
      recommendation: null,
      ranking: []
    };
  }
  const winner = ranking[0];
  return {
    ok: true,
    recommendation: {
      format: winner.format,
      eventType: winner.eventType,
      evidencePosts: winner.posts,
      impressions: winner.impressions,
      followersGained: winner.followersGained,
      telegramClicks: winner.telegramClicks,
      score: winner.score
    },
    ranking
  };
}

export default {
  normalizeGrowthSnapshot,
  calculateGrowthDelta,
  scoreGrowthResult,
  rankGrowthFormats,
  recommendGrowthFormat
};
