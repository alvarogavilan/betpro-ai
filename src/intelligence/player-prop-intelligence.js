const SUPPORTED_MARKETS = Object.freeze(['PLAYER_SHOTS', 'PLAYER_SHOTS_ON_TARGET']);
const MAX_QUOTE_AGE_SECONDS = 900;
const MIN_VALID_BOOKMAKERS = 3;

function text(value) {
  return String(value ?? '').trim();
}

function finite(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function overThreshold(line) {
  const parsed = finite(line);
  if (parsed === null || parsed < 0) return null;
  return Math.floor(parsed) + 1;
}

function poissonCdf(k, lambda) {
  if (k < 0) return 0;
  let term = Math.exp(-lambda);
  let sum = term;
  for (let i = 1; i <= k; i += 1) {
    term *= lambda / i;
    sum += term;
  }
  return clamp(sum, 0, 1);
}

function poissonOverProbability(line, lambda) {
  const threshold = overThreshold(line);
  if (threshold === null || lambda < 0) return null;
  return clamp(1 - poissonCdf(threshold - 1, lambda), 0, 1);
}

function rawHitRate(counts, line) {
  const threshold = overThreshold(line);
  const valid = (Array.isArray(counts) ? counts : []).map(finite).filter((value) => value !== null && value >= 0);
  if (!valid.length || threshold === null) return { hits: 0, sampleSize: valid.length, probability: null };
  const hits = valid.filter((value) => value >= threshold).length;
  return { hits, sampleSize: valid.length, probability: hits / valid.length };
}

function betaShrinkage(hits, sampleSize, priorMean = 0.5, priorStrength = 6) {
  if (!sampleSize) return null;
  const mean = clamp(finite(priorMean) ?? 0.5, 0.01, 0.99);
  const strength = Math.max(2, finite(priorStrength) ?? 6);
  const alpha = mean * strength;
  const beta = (1 - mean) * strength;
  return (hits + alpha) / (sampleSize + alpha + beta);
}

function normalizeBookmakers(input = {}) {
  const rows = Array.isArray(input.bookmakers) ? input.bookmakers : [];
  return rows.map((row) => ({
    bookmaker: text(row.bookmaker || row.name),
    market: text(row.market).toUpperCase(),
    selection: text(row.selection).toUpperCase(),
    line: finite(row.line),
    odds: finite(row.odds),
    ageSeconds: finite(row.ageSeconds),
    observedAt: text(row.observedAt) || null
  })).filter((row) => row.bookmaker && row.odds !== null && row.odds > 1);
}

function sameLine(a, b) {
  return a !== null && b !== null && Math.abs(a - b) < 1e-9;
}

function exactQuoteRows(input, market, line) {
  const selection = text(input.selection || 'OVER').toUpperCase();
  return normalizeBookmakers(input).filter((row) =>
    row.market === market && row.selection === selection && sameLine(row.line, line)
  );
}

export function evaluatePlayerShotProp(input = {}) {
  const blockers = [];
  const market = text(input.market).toUpperCase();
  const line = finite(input.line);
  const expectedMinutes = finite(input.expectedMinutes);
  const per90 = finite(input.per90);
  const roleFactor = clamp(finite(input.roleFactor) ?? 1, 0.5, 1.5);
  const opponentFactor = clamp(finite(input.opponentFactor) ?? 1, 0.5, 1.5);
  const gameStateFactor = clamp(finite(input.gameStateFactor) ?? 1, 0.5, 1.5);
  const startingProbability = finite(input.startingProbability);
  const raw = rawHitRate(input.recentCounts, line);

  if (!SUPPORTED_MARKETS.includes(market)) blockers.push('UNSUPPORTED_PLAYER_PROP_MARKET');
  if (line === null || line < 0) blockers.push('VALID_LINE_REQUIRED');
  if (raw.sampleSize < 4) blockers.push('PLAYER_SAMPLE_TOO_SMALL');
  if (expectedMinutes === null || expectedMinutes < 30 || expectedMinutes > 120) blockers.push('EXPECTED_MINUTES_REQUIRED');
  if (per90 === null || per90 < 0) blockers.push('PER90_REQUIRED');
  if (startingProbability !== null && startingProbability < 0.55) blockers.push('STARTING_ROLE_UNCERTAIN');

  const lambda = expectedMinutes !== null && per90 !== null
    ? Math.max(0, per90 * (expectedMinutes / 90) * roleFactor * opponentFactor * gameStateFactor)
    : null;
  const poissonProbability = lambda === null || line === null ? null : poissonOverProbability(line, lambda);
  const shrunkHitProbability = raw.probability === null ? null : betaShrinkage(
    raw.hits,
    raw.sampleSize,
    finite(input.priorMean) ?? 0.5,
    finite(input.priorStrength) ?? 6
  );

  let modeledProbability = null;
  if (poissonProbability !== null && shrunkHitProbability !== null) {
    const sampleWeight = clamp(raw.sampleSize / (raw.sampleSize + 12), 0.15, 0.55);
    modeledProbability = clamp(sampleWeight * shrunkHitProbability + (1 - sampleWeight) * poissonProbability, 0.01, 0.99);
  } else if (poissonProbability !== null) {
    modeledProbability = clamp(poissonProbability, 0.01, 0.99);
  }

  const quotes = exactQuoteRows(input, market, line);
  const validFreshQuotes = quotes.filter((row) => row.ageSeconds !== null && row.ageSeconds >= 0 && row.ageSeconds <= MAX_QUOTE_AGE_SECONDS);
  const bet365 = validFreshQuotes.find((row) => row.bookmaker.toLowerCase() === 'bet365') || null;
  const uniqueBooks = new Set(validFreshQuotes.map((row) => row.bookmaker.toLowerCase()));

  if (!bet365) blockers.push('BET365_EXACT_FRESH_QUOTE_REQUIRED');
  if (uniqueBooks.size < MIN_VALID_BOOKMAKERS) blockers.push('MIN_THREE_EXACT_FRESH_BOOKMAKERS_REQUIRED');
  if (quotes.some((row) => row.ageSeconds === null || row.ageSeconds < 0 || row.ageSeconds > MAX_QUOTE_AGE_SECONDS)) blockers.push('STALE_OR_UNTIMED_QUOTE_PRESENT');
  if (normalizeBookmakers(input).length && quotes.length === 0) blockers.push('EXACT_MARKET_SELECTION_LINE_IDENTITY_REQUIRED');

  if (input.historicalEvidenceComplete !== true) blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  if (input.sportingEvidenceComplete !== true) blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if (input.marketEvidenceComplete !== true) blockers.push('MARKET_EVIDENCE_REQUIRED');
  if (input.committeeApproved !== true) blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if (input.humanReviewRequired === false) blockers.push('HUMAN_REVIEW_INVARIANT_REQUIRED');

  const bet365Odds = bet365?.odds ?? null;
  const fairOdds = modeledProbability ? 1 / modeledProbability : null;
  const expectedValue = modeledProbability !== null && bet365Odds !== null
    ? modeledProbability * bet365Odds - 1
    : null;
  if (expectedValue === null || expectedValue <= 0) blockers.push('POSITIVE_VALUE_REQUIRED');

  const uniqueBlockers = [...new Set(blockers)];
  return {
    schemaVersion: 'betpro-player-prop-intelligence-v1',
    market,
    selection: text(input.selection || 'OVER').toUpperCase(),
    line,
    recent: {
      counts: Array.isArray(input.recentCounts) ? input.recentCounts : [],
      hits: raw.hits,
      sampleSize: raw.sampleSize,
      rawHitRate: raw.probability
    },
    exposure: {
      expectedMinutes,
      per90,
      startingProbability,
      roleFactor,
      opponentFactor,
      gameStateFactor,
      projectedMean: lambda
    },
    model: {
      rawHitRateIsPrediction: false,
      shrunkHitProbability,
      poissonProbability,
      modeledProbability,
      fairOdds
    },
    marketState: {
      bet365Odds,
      validFreshBookmakers: uniqueBooks.size,
      exactFreshQuotes: validFreshQuotes,
      maxQuoteAgeSeconds: MAX_QUOTE_AGE_SECONDS,
      expectedValue
    },
    recommendationEligible: uniqueBlockers.length === 0,
    blockers: uniqueBlockers,
    safety: {
      researchViewAllowedWhenBlocked: true,
      hardPickGatesUnchanged: true,
      humanReviewRequired: true,
      automaticBetting: false
    }
  };
}

export function buildPlayerPropViewModel(input = {}) {
  const evaluated = evaluatePlayerShotProp(input);
  const lines = (Array.isArray(input.lineLadder) ? input.lineLadder : []).map((row) => ({
    line: finite(row.line),
    bet365Odds: finite(row.bet365Odds),
    peerOdds: Array.isArray(row.peerOdds) ? row.peerOdds.map(finite).filter((value) => value !== null) : [],
    observedAt: text(row.observedAt) || null,
    ageSeconds: finite(row.ageSeconds)
  }));
  return {
    schemaVersion: 'betpro-player-prop-view-v1',
    player: {
      playerId: text(input.playerId) || null,
      displayName: text(input.displayName) || null,
      team: text(input.team) || null,
      position: text(input.position) || null,
      role: text(input.role) || null,
      expectedMinutes: evaluated.exposure.expectedMinutes,
      startingProbability: evaluated.exposure.startingProbability
    },
    metric: evaluated.market,
    recentBars: evaluated.recent.counts.map((value, index) => ({ value, index })),
    summary: {
      rawHitRate: evaluated.recent.rawHitRate,
      modeledProbability: evaluated.model.modeledProbability,
      fairOdds: evaluated.model.fairOdds,
      per90: evaluated.exposure.per90,
      expectedMinutes: evaluated.exposure.expectedMinutes,
      rawHitRateLabel: 'RAW_HIT_RATE_NOT_MODEL_PROBABILITY'
    },
    lines,
    recommendationEligible: evaluated.recommendationEligible,
    blockers: evaluated.blockers
  };
}

export { SUPPORTED_MARKETS, MAX_QUOTE_AGE_SECONDS, MIN_VALID_BOOKMAKERS };

export default { evaluatePlayerShotProp, buildPlayerPropViewModel };
