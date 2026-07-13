import { findSimilarFootballMemories } from './football-memory-engine.js';

const MODEL = 'memory-committee-engine-v1';

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, number(value, min)));
}

function normalizedText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function deduplicateMemories(memories = []) {
  const seen = new Set();
  const unique = [];
  for (const memory of Array.isArray(memories) ? memories : []) {
    if (!memory || typeof memory !== 'object') continue;
    const key = memory.memoryId || memory.fixtureId;
    if (!key || seen.has(String(key))) continue;
    seen.add(String(key));
    unique.push(memory);
  }
  return unique;
}

export function evaluateMemoryCommitteeEvidence(input = {}) {
  const query = input.query || {};
  const memories = deduplicateMemories(input.memories);
  const minimumSample = Math.max(1, Math.floor(number(input.minimumSample, 5)));
  const minimumSimilarity = clamp(input.minimumSimilarity ?? 70);
  const minimumWinRate = clamp(input.minimumWinRate ?? 55);
  const minimumDataQuality = clamp(input.minimumDataQuality ?? 60);
  const sportsThesis = normalizedText(input.sportsThesis);

  const search = findSimilarFootballMemories(query, memories, {
    minimumScore: minimumSimilarity,
    minimumSample,
    limit: input.limit ?? 20
  });

  const blockers = [
    ...(query.bet365Verified === true ? [] : ['BET365_MARKET_REQUIRED']),
    ...(sportsThesis.length >= 20 ? [] : ['SPORTS_THESIS_REQUIRED']),
    ...(number(input.dataQualityScore, 0) >= minimumDataQuality ? [] : ['DATA_QUALITY_TOO_LOW']),
    ...(search.insufficientSample ? ['HISTORICAL_SAMPLE_INSUFFICIENT'] : []),
    ...(search.winRate !== null && search.winRate >= minimumWinRate ? [] : ['HISTORICAL_EDGE_NOT_CONFIRMED'])
  ];

  const historicalConfidence = search.sampleSize > 0 && search.winRate !== null
    ? Math.round(clamp(search.winRate) * 0.6 + clamp(search.matches[0]?.similarity?.score ?? 0) * 0.4)
    : 0;

  const vetoed = blockers.length > 0;

  return {
    model: MODEL,
    queryId: query.fixtureId || null,
    sportsThesis,
    historicalEvidence: search,
    historicalConfidence,
    thresholds: {
      minimumSample,
      minimumSimilarity,
      minimumWinRate,
      minimumDataQuality,
      minimumSportsThesisLength: 20
    },
    votes: {
      historicalAnalyst: vetoed ? 'REJECT' : 'APPROVE',
      devilAdvocate: vetoed ? 'VETO' : 'NO_VETO'
    },
    blockers,
    vetoed,
    readyForHumanReview: !vetoed,
    humanReviewRequired: true,
    safety: {
      telegram: false,
      x: false,
      betting: false,
      payments: false
    }
  };
}

export const MEMORY_COMMITTEE_ENGINE = Object.freeze({ MODEL });
