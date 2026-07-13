const MODEL = 'football-memory-engine-v1';

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function nullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, number(value, min)));
}

function list(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function normalizedDifference(a, b, scale = 1) {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  return clamp(100 - (Math.abs(number(a) - number(b)) / Math.max(1, scale)) * 100);
}

function same(a, b) {
  return a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
}

function averageAvailable(values = []) {
  const available = values.filter(value => value !== null && value !== undefined);
  return available.length > 0 ? Math.round(available.reduce((sum, value) => sum + value, 0) / available.length) : null;
}

function requiredStateMissing(state = {}) {
  return !state.competitionId || !state.market || state.minute === null || state.minute === undefined ||
    state.scoreHome === null || state.scoreHome === undefined || state.scoreAway === null || state.scoreAway === undefined ||
    state.shotsOnTargetHome === null || state.shotsOnTargetHome === undefined ||
    state.shotsOnTargetAway === null || state.shotsOnTargetAway === undefined ||
    state.xgHome === null || state.xgHome === undefined || state.xgAway === null || state.xgAway === undefined ||
    state.odds === null || state.odds === undefined;
}

export function buildFootballMemoryRecord(input = {}) {
  return {
    model: MODEL,
    memoryId: input.memoryId || input.fixtureId || null,
    fixtureId: input.fixtureId || null,
    competitionId: input.competitionId || null,
    season: input.season || null,
    kickoffAt: input.kickoffAt || null,
    homeTeamId: input.homeTeamId || null,
    awayTeamId: input.awayTeamId || null,
    market: input.market || null,
    selection: input.selection || null,
    minute: nullableNumber(input.minute),
    scoreHome: nullableNumber(input.scoreHome),
    scoreAway: nullableNumber(input.scoreAway),
    shotsHome: nullableNumber(input.shotsHome),
    shotsAway: nullableNumber(input.shotsAway),
    shotsOnTargetHome: nullableNumber(input.shotsOnTargetHome),
    shotsOnTargetAway: nullableNumber(input.shotsOnTargetAway),
    xgHome: nullableNumber(input.xgHome),
    xgAway: nullableNumber(input.xgAway),
    odds: nullableNumber(input.odds),
    outcome: input.outcome || null,
    closingOdds: nullableNumber(input.closingOdds),
    bet365Verified: input.bet365Verified === true,
    dataQualityScore: clamp(input.dataQualityScore),
    createdAt: input.createdAt || new Date().toISOString()
  };
}

export function footballSimilarityScore(query = {}, memory = {}) {
  const blockers = [];
  if (query.bet365Verified !== true) blockers.push('BET365_QUERY_REQUIRED');
  if (memory.bet365Verified !== true) blockers.push('BET365_MEMORY_REQUIRED');
  if (requiredStateMissing(query)) blockers.push('QUERY_STATE_INCOMPLETE');
  if (requiredStateMissing(memory)) blockers.push('MEMORY_STATE_INCOMPLETE');
  if (blockers.length > 0) return { model: MODEL, score: 0, blockers, parts: {} };

  const parts = {
    competition: same(query.competitionId, memory.competitionId) ? 100 : 35,
    market: same(query.market, memory.market) ? 100 : 0,
    minute: normalizedDifference(query.minute, memory.minute, 30),
    scoreState: averageAvailable([
      normalizedDifference(query.scoreHome, memory.scoreHome, 3),
      normalizedDifference(query.scoreAway, memory.scoreAway, 3)
    ]),
    shots: averageAvailable([
      normalizedDifference(query.shotsHome, memory.shotsHome, 15),
      normalizedDifference(query.shotsAway, memory.shotsAway, 15)
    ]),
    shotsOnTarget: averageAvailable([
      normalizedDifference(query.shotsOnTargetHome, memory.shotsOnTargetHome, 8),
      normalizedDifference(query.shotsOnTargetAway, memory.shotsOnTargetAway, 8)
    ]),
    xg: averageAvailable([
      normalizedDifference(query.xgHome, memory.xgHome, 2.5),
      normalizedDifference(query.xgAway, memory.xgAway, 2.5)
    ]),
    odds: normalizedDifference(query.odds, memory.odds, 2),
    dataQuality: clamp(memory.dataQualityScore)
  };

  const score = Math.round(
    parts.competition * 0.1 + parts.market * 0.15 + parts.minute * 0.1 +
    parts.scoreState * 0.1 + (parts.shots ?? 0) * 0.1 + parts.shotsOnTarget * 0.15 +
    parts.xg * 0.15 + parts.odds * 0.05 + parts.dataQuality * 0.1
  );

  return { model: MODEL, score, blockers: [], parts };
}

export function findSimilarFootballMemories(query = {}, memories = [], options = {}) {
  const minimumScore = clamp(options.minimumScore ?? 65);
  const limit = Math.max(1, Math.floor(number(options.limit, 20)));
  const ranked = list(memories)
    .map(memory => ({ memory, similarity: footballSimilarityScore(query, memory) }))
    .filter(item => item.similarity.blockers.length === 0 && item.similarity.score >= minimumScore)
    .sort((a, b) => b.similarity.score - a.similarity.score)
    .slice(0, limit);

  const resolved = ranked.filter(item => ['won', 'lost', 'void'].includes(item.memory.outcome));
  const wins = resolved.filter(item => item.memory.outcome === 'won').length;
  const losses = resolved.filter(item => item.memory.outcome === 'lost').length;
  const sampleSize = resolved.length;
  const queryBlockers = footballSimilarityScore(query, { ...query, bet365Verified: true }).blockers
    .filter(blocker => blocker.startsWith('BET365_QUERY') || blocker.startsWith('QUERY_'));

  return {
    model: MODEL,
    queryId: query.fixtureId || null,
    matches: ranked,
    sampleSize,
    winRate: sampleSize > 0 ? Math.round((wins / sampleSize) * 10000) / 100 : null,
    losses,
    insufficientSample: sampleSize < Math.max(1, Math.floor(number(options.minimumSample, 5))),
    blockers: queryBlockers,
    humanReviewRequired: true,
    safety: { telegram: false, x: false, betting: false, payments: false }
  };
}

export const FOOTBALL_MEMORY_ENGINE = Object.freeze({ MODEL });
