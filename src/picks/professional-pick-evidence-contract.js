function number(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function text(value) {
  return String(value ?? '').trim();
}

function canonical(value) {
  return text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const MARKET_FAMILIES = new Map([
  ['match_winner', 'result'], ['1x2', 'result'], ['h2h', 'result'],
  ['double_chance', 'result_protection'], ['draw_no_bet', 'result_protection'],
  ['asian_handicap', 'handicap'], ['handicap', 'handicap'],
  ['totals', 'goals'], ['over_under', 'goals'], ['team_totals', 'team_goals'],
  ['btts', 'both_teams_score'], ['both_teams_to_score', 'both_teams_score'],
  ['corners', 'corners'], ['cards', 'cards'], ['shots', 'shots'],
  ['first_half', 'first_half'], ['second_half', 'second_half']
]);

export const PROFESSIONAL_PICK_THRESHOLDS = Object.freeze({
  stableRecentSample: 20,
  venueSamplePerTeam: 10,
  comparableOpponentSample: 8,
  minimumMarketCandidates: 8,
  minimumMarketFamilies: 4,
  minimumDiscardedAlternatives: 3,
  minimumPositiveEdge: 0.025,
  maximumPrematchOdds: 3,
  minimumThesisCharacters: 180
});

function marketFamily(market) {
  const normalized = canonical(market);
  return MARKET_FAMILIES.get(normalized) || normalized || 'unknown';
}

function sampleSize(source) {
  if (Array.isArray(source)) return source.length;
  if (source && typeof source === 'object') {
    return number(source.sampleSize ?? source.matches ?? source.count) ?? 0;
  }
  return number(source) ?? 0;
}

function hasQuantifiedProbability(candidate = {}) {
  const probability = candidate.modelProbability ?? candidate.probability;
  const implied = candidate.impliedProbability;
  const edge = candidate.edge;
  return number(probability) !== null && number(implied) !== null && number(edge) !== null;
}

function hasReason(candidate = {}) {
  return text(candidate.reason ?? candidate.rejectionReason ?? candidate.justification).length >= 30;
}

export function evaluateProfessionalPickEvidence(candidate = {}, options = {}) {
  const thresholds = { ...PROFESSIONAL_PICK_THRESHOLDS, ...options.thresholds };
  const blockers = [];
  const warnings = [];
  const historical = candidate.evidence?.historical ?? candidate.historicalEvidence ?? {};
  const markets = Array.isArray(candidate.marketCandidates) ? candidate.marketCandidates : [];
  const discarded = Array.isArray(candidate.discardedMarkets) ? candidate.discardedMarkets : [];
  const odds = number(candidate.odds);
  const edge = number(candidate.edge ?? candidate.evidence?.market?.edge);
  const thesis = text(candidate.sportsThesis ?? candidate.thesis);

  const recentHome = sampleSize(historical.homeRecent ?? historical.home?.recent);
  const recentAway = sampleSize(historical.awayRecent ?? historical.away?.recent);
  const venueHome = sampleSize(historical.homeAtHome ?? historical.home?.venue);
  const venueAway = sampleSize(historical.awayAway ?? historical.away?.venue);
  const comparable = sampleSize(historical.comparableOpponents ?? historical.similarOpponents);
  const seasonHome = sampleSize(historical.homeSeason ?? historical.home?.season);
  const seasonAway = sampleSize(historical.awaySeason ?? historical.away?.season);

  if (recentHome < thresholds.stableRecentSample) blockers.push('HOME_STABLE_SAMPLE_REQUIRED');
  if (recentAway < thresholds.stableRecentSample) blockers.push('AWAY_STABLE_SAMPLE_REQUIRED');
  if (venueHome < thresholds.venueSamplePerTeam) blockers.push('HOME_VENUE_SAMPLE_REQUIRED');
  if (venueAway < thresholds.venueSamplePerTeam) blockers.push('AWAY_VENUE_SAMPLE_REQUIRED');
  if (comparable < thresholds.comparableOpponentSample) blockers.push('COMPARABLE_OPPONENT_SAMPLE_REQUIRED');
  if (seasonHome < thresholds.stableRecentSample || seasonAway < thresholds.stableRecentSample) blockers.push('SEASON_BASELINE_REQUIRED');

  if (markets.length < thresholds.minimumMarketCandidates) blockers.push('MARKET_PORTFOLIO_TOO_SMALL');
  const families = new Set(markets.map(item => marketFamily(item.market)).filter(item => item !== 'unknown'));
  if (families.size < thresholds.minimumMarketFamilies) blockers.push('MARKET_FAMILY_DIVERSITY_REQUIRED');
  if (markets.some(item => !hasQuantifiedProbability(item))) blockers.push('ALL_MARKETS_REQUIRE_QUANTIFIED_PROBABILITY');

  const distinctDiscardedFamilies = new Set(discarded.filter(hasReason).map(item => marketFamily(item.market)));
  if (discarded.filter(hasReason).length < thresholds.minimumDiscardedAlternatives) blockers.push('EXPLICIT_ALTERNATIVE_REJECTIONS_REQUIRED');
  if (distinctDiscardedFamilies.size < 2) blockers.push('DISTINCT_DISCARDED_MARKET_FAMILIES_REQUIRED');

  if (edge === null || edge < thresholds.minimumPositiveEdge) blockers.push('MINIMUM_EDGE_NOT_MET');
  if (odds === null) blockers.push('VERIFIED_ODDS_REQUIRED');
  if (candidate.live !== true && odds !== null && odds > thresholds.maximumPrematchOdds) blockers.push('PREMATCH_ODDS_OUTSIDE_QUALITY_RANGE');
  if (candidate.bet365Verified !== true) blockers.push('BET365_VERIFICATION_REQUIRED');
  if (thesis.length < thresholds.minimumThesisCharacters) blockers.push('SPORTING_THESIS_TOO_SHALLOW');

  if (sampleSize(historical.headToHead) > 0 && sampleSize(historical.headToHead) < 3) {
    warnings.push('HEAD_TO_HEAD_SAMPLE_TOO_SMALL_FOR_MATERIAL_WEIGHT');
  }

  return {
    ok: blockers.length === 0,
    blockers,
    warnings,
    diagnostics: {
      samples: { recentHome, recentAway, venueHome, venueAway, comparable, seasonHome, seasonAway },
      marketCandidates: markets.length,
      marketFamilies: [...families],
      discardedAlternatives: discarded.filter(hasReason).length,
      discardedFamilies: [...distinctDiscardedFamilies],
      edge,
      odds,
      thesisCharacters: thesis.length
    }
  };
}

export function rankEligibleMarketCandidates(candidates = []) {
  return candidates
    .filter(candidate => hasQuantifiedProbability(candidate))
    .map(candidate => ({
      ...candidate,
      marketFamily: marketFamily(candidate.market),
      score: Number(candidate.edge) * Math.max(0, Math.min(1, Number(candidate.confidence ?? 1)))
    }))
    .filter(candidate => Number.isFinite(candidate.score) && Number(candidate.edge) > 0)
    .sort((a, b) => b.score - a.score);
}

export default {
  PROFESSIONAL_PICK_THRESHOLDS,
  evaluateProfessionalPickEvidence,
  rankEligibleMarketCandidates
};