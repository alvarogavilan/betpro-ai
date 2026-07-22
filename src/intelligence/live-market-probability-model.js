const MATCH_MINUTES = 90;
const FIRST_HALF_MINUTES = 45;
const BASELINES = Object.freeze({
  total_goals_live: 2.6,
  first_half_total_goals_live: 1.2,
  corners_live: 9.5,
  cards_live: 4.5,
  shots_live: 23
});

function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clamp(value, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number(value)));
}

function factorial(value) {
  let result = 1;
  for (let index = 2; index <= value; index += 1) result *= index;
  return result;
}

function poissonCdf(maximum, lambda) {
  if (!Number.isFinite(lambda) || lambda < 0 || maximum < 0) return 0;
  let total = 0;
  for (let count = 0; count <= maximum; count += 1) total += Math.exp(-lambda) * (lambda ** count) / factorial(count);
  return clamp(total);
}

function poissonAtLeast(required, lambda) {
  if (required <= 0) return 1;
  return clamp(1 - poissonCdf(required - 1, lambda));
}

function remainingMinutes(minute, horizonMinutes = MATCH_MINUTES) {
  const value = finite(minute);
  const horizon = finite(horizonMinutes);
  return value === null || horizon === null ? null : Math.max(0, horizon - Math.min(horizon, value));
}

function reliability(minute, signalCount = 0) {
  const value = finite(minute);
  if (value === null || value < 8 || value > 88) return 0;
  const timeEvidence = clamp((value - 8) / 42, 0.18, 0.85);
  const signalEvidence = clamp((finite(signalCount) || 0) / 6, 0.25, 1);
  return clamp(timeEvidence * signalEvidence, 0.12, 0.82);
}

function conservativeProbability(rawProbability, minute, signalCount) {
  const raw = finite(rawProbability);
  if (raw === null) return null;
  const weight = reliability(minute, signalCount);
  if (weight <= 0) return null;
  return clamp(0.5 + (clamp(raw) - 0.5) * weight, 0.03, 0.97);
}

function shrunkRemainingMean({ current, minute, baselineFinal, activityCurrent = current, activityScale = 1, horizonMinutes = MATCH_MINUTES }) {
  const elapsed = finite(minute);
  const observed = finite(activityCurrent);
  const horizon = finite(horizonMinutes);
  const remaining = remainingMinutes(elapsed, horizon);
  if (elapsed === null || observed === null || horizon === null || remaining === null || elapsed < 8 || remaining <= 0) return null;
  const observedRemaining = Math.max(0, observed * activityScale / Math.max(8, elapsed) * remaining);
  const baselineRemaining = Math.max(0, Number(baselineFinal) * remaining / horizon);
  return Math.max(0, Math.min(Number(baselineFinal) * 1.8, observedRemaining * 0.62 + baselineRemaining * 0.38));
}

function overLineProbability(candidate = {}, line) {
  const evidence = candidate.evidence || {};
  const market = candidate.market;
  const currentByMarket = {
    total_goals_live: evidence.scoreline?.total,
    first_half_total_goals_live: evidence.scoreline?.total,
    corners_live: evidence.totalCorners,
    cards_live: evidence.totalCards,
    shots_live: evidence.totalShots
  };
  const current = finite(currentByMarket[market]);
  const requestedLine = finite(line);
  const minute = finite(evidence.minute ?? candidate.minute);
  const signalCount = finite(evidence.signalCount ?? candidate.signalCount) || 0;
  if (current === null || requestedLine === null || minute === null || !BASELINES[market]) return null;
  const requiredAdditional = Math.floor(requestedLine - current) + 1;
  if (requiredAdditional <= 0) return 0.97;

  let activityCurrent = current;
  const goalsMarket = market === 'total_goals_live' || market === 'first_half_total_goals_live';
  if (goalsMarket) {
    const xg = finite(evidence.totalXg);
    const shotsOnTarget = finite(evidence.totalShotsOnTarget);
    if (xg === null && shotsOnTarget === null) return null;
    activityCurrent = Math.max(xg || 0, (shotsOnTarget || 0) * 0.18, current);
  } else if (market === 'cards_live') {
    const fouls = finite(evidence.totalFouls);
    if (fouls !== null) activityCurrent = Math.max(current, current + fouls * 0.055);
  }

  const horizonMinutes = market === 'first_half_total_goals_live' ? FIRST_HALF_MINUTES : MATCH_MINUTES;
  const lambda = shrunkRemainingMean({ current, minute, baselineFinal: BASELINES[market], activityCurrent, horizonMinutes });
  if (lambda === null) return null;
  return conservativeProbability(poissonAtLeast(requiredAdditional, lambda), minute, signalCount);
}

function dominanceShare(evidence = {}) {
  const score = finite(evidence.momentumScore ?? evidence.score);
  const signalCount = finite(evidence.signalCount);
  if (score === null || signalCount === null || score < 58 || signalCount < 2) return null;
  const logit = (score - 50) / 13 + (signalCount - 2) * 0.12;
  return clamp(1 / (1 + Math.exp(-logit)), 0.5, 0.9);
}

function goalMean(evidence = {}, side = null) {
  const minute = finite(evidence.minute);
  const remaining = remainingMinutes(minute);
  if (minute === null || remaining === null || minute < 8 || remaining <= 0) return null;
  const xg = finite(side ? evidence[`${side}Xg`] : evidence.totalXg);
  const shots = finite(side ? evidence[`${side}ShotsOnTarget`] : evidence.totalShotsOnTarget);
  if (xg === null && shots === null) return null;
  const pressure = Math.max(xg || 0, (shots || 0) * 0.18);
  const observedRemaining = pressure / Math.max(8, minute) * remaining;
  const baseline = (side ? 1.3 : 2.6) * remaining / MATCH_MINUTES;
  return Math.max(0, Math.min(side ? 3 : 5, observedRemaining * 0.65 + baseline * 0.35));
}

function directMarketProbability(candidate = {}) {
  const evidence = candidate.evidence || {};
  const minute = finite(evidence.minute ?? candidate.minute);
  const signalCount = finite(evidence.signalCount ?? candidate.signalCount) || 0;
  if (minute === null) return null;

  if (candidate.market === 'next_goal') {
    const totalLambda = goalMean(evidence);
    const share = dominanceShare(evidence);
    if (totalLambda === null || share === null) return null;
    const anyGoal = 1 - Math.exp(-totalLambda);
    return conservativeProbability(anyGoal * share, minute, signalCount);
  }

  if (candidate.market === 'team_to_score') {
    const side = candidate.selection === 'away' ? 'away' : 'home';
    const sideLambda = goalMean(evidence, side);
    if (sideLambda === null) return null;
    return conservativeProbability(1 - Math.exp(-sideLambda), minute, signalCount);
  }

  if (candidate.market === 'btts_live') {
    const homeGoals = finite(evidence.scoreline?.home) || 0;
    const awayGoals = finite(evidence.scoreline?.away) || 0;
    const homeLambda = goalMean(evidence, 'home');
    const awayLambda = goalMean(evidence, 'away');
    if (homeLambda === null || awayLambda === null) return null;
    const homeScores = homeGoals > 0 ? 1 : 1 - Math.exp(-homeLambda);
    const awayScores = awayGoals > 0 ? 1 : 1 - Math.exp(-awayLambda);
    return conservativeProbability(homeScores * awayScores, minute, signalCount);
  }

  return null;
}

function handicapProbability(candidate = {}, line) {
  const evidence = candidate.evidence || {};
  const minute = finite(evidence.minute ?? candidate.minute);
  const signalCount = finite(evidence.signalCount ?? candidate.signalCount) || 0;
  const share = dominanceShare(evidence);
  const requestedLine = finite(line);
  if (minute === null || share === null || requestedLine === null) return null;
  const dominantSide = candidate.selection === 'away' ? 'away' : 'home';
  const homeGoals = finite(evidence.scoreline?.home) || 0;
  const awayGoals = finite(evidence.scoreline?.away) || 0;
  const currentDifference = dominantSide === 'home' ? homeGoals - awayGoals : awayGoals - homeGoals;
  const linePenalty = Math.abs(requestedLine) * 0.16;
  const scoreAdjustment = currentDifference * 0.08;
  return conservativeProbability(clamp(share + scoreAdjustment - linePenalty), minute, signalCount);
}

function probabilityForExactLine(candidate = {}, line) {
  if (['total_goals_live', 'first_half_total_goals_live', 'corners_live', 'cards_live', 'shots_live'].includes(candidate.market)) return overLineProbability(candidate, line);
  if (candidate.market === 'asian_handicap_live') return handicapProbability(candidate, line);
  return null;
}

module.exports = {
  MATCH_MINUTES,
  FIRST_HALF_MINUTES,
  BASELINES,
  finite,
  clamp,
  poissonCdf,
  poissonAtLeast,
  remainingMinutes,
  reliability,
  conservativeProbability,
  shrunkRemainingMean,
  overLineProbability,
  dominanceShare,
  goalMean,
  directMarketProbability,
  handicapProbability,
  probabilityForExactLine
};
