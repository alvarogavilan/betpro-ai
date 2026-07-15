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

function isMajorCompetition(value) {
  const competition = String(value || '').trim();
  return MAJOR_COMPETITION_PATTERNS.some(pattern => pattern.test(competition));
}

function differentiationScore(pick = {}) {
  let score = 0;
  if (!isMajorCompetition(pick.competition)) score += 2;
  if (ALTERNATIVE_MARKETS.has(pick.market?.name)) score += 2;
  return score;
}

function reorderReviewPicks(picks = []) {
  const list = Array.isArray(picks) ? [...picks] : [];
  if (list.length < 2) return list;

  const baseline = list[0];
  const eligible = list.filter(pick => {
    const scoreGap = Number(baseline.intelligence?.betProScore || 0) - Number(pick.intelligence?.betProScore || 0);
    const evGap = Number(baseline.intelligence?.expectedValuePct || 0) - Number(pick.intelligence?.expectedValuePct || 0);
    return scoreGap <= MAX_SCORE_GAP && evGap <= MAX_EV_GAP;
  });

  if (eligible.length < 2) return list;

  const preferred = [...eligible].sort((a, b) =>
    differentiationScore(b) - differentiationScore(a) ||
    Number(b.intelligence?.betProScore || 0) - Number(a.intelligence?.betProScore || 0) ||
    Number(b.intelligence?.expectedValuePct || 0) - Number(a.intelligence?.expectedValuePct || 0)
  )[0];

  if (!preferred || preferred.id === baseline.id) return list;
  return [preferred, ...list.filter(pick => pick.id !== preferred.id)];
}

module.exports = {
  ALTERNATIVE_MARKETS,
  MAX_SCORE_GAP,
  MAX_EV_GAP,
  isMajorCompetition,
  differentiationScore,
  reorderReviewPicks
};