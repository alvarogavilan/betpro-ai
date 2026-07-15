const MAJOR_COMPETITION_PATTERNS = [
  /world cup/i,
  /champions league/i,
  /premier league/i,
  /la liga/i,
  /serie a/i,
  /bundesliga/i,
  /ligue 1/i,
  /europa league/i
];

const ALTERNATIVE_MARKETS = new Set([
  'total_goals_over_2_5',
  'both_teams_to_score'
]);

const MAX_SCORE_GAP = 5;
const MAX_EV_GAP = 1.5;

function competitionName(pick = {}) {
  return String(pick.competition || '').trim();
}

function isMajorCompetition(value) {
  const competition = String(value || '').trim();
  return !!competition && MAJOR_COMPETITION_PATTERNS.some(pattern => pattern.test(competition));
}

function marketName(pick = {}) {
  return typeof pick.market === 'string' ? pick.market : pick.market?.name;
}

function scoreOf(pick = {}) {
  return Number(pick.intelligence?.betProScore ?? pick.overallScore ?? 0);
}

function evOf(pick = {}) {
  return Number(pick.intelligence?.expectedValuePct ?? pick.expectedValue ?? 0);
}

function idOf(pick = {}) {
  return pick.id || pick.opportunityId;
}

function differentiationScore(pick = {}) {
  let score = 0;
  const competition = competitionName(pick);
  if (competition && !isMajorCompetition(competition)) score += 2;
  if (ALTERNATIVE_MARKETS.has(marketName(pick))) score += 2;
  return score;
}

function reorderReviewPicks(picks = []) {
  const list = Array.isArray(picks) ? [...picks] : [];
  if (list.length < 2) return list;

  const baseline = list[0];
  const eligible = list.filter(pick => {
    const scoreGap = scoreOf(baseline) - scoreOf(pick);
    const evGap = evOf(baseline) - evOf(pick);
    return scoreGap <= MAX_SCORE_GAP && evGap <= MAX_EV_GAP;
  });

  if (eligible.length < 2) return list;

  const preferred = [...eligible].sort((a, b) =>
    differentiationScore(b) - differentiationScore(a) ||
    scoreOf(b) - scoreOf(a) ||
    evOf(b) - evOf(a)
  )[0];

  if (!preferred || idOf(preferred) === idOf(baseline)) return list;
  return [preferred, ...list.filter(pick => idOf(pick) !== idOf(preferred))];
}

module.exports = {
  ALTERNATIVE_MARKETS,
  MAX_SCORE_GAP,
  MAX_EV_GAP,
  isMajorCompetition,
  differentiationScore,
  reorderReviewPicks
};