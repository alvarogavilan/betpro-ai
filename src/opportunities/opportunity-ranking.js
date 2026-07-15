const { normalizeOpportunity } = require('./opportunity-normalizer');
const { reorderReviewPicks } = require('./editorial-differentiation-policy');

const RADAR_ORDER = Object.freeze({ OPPORTUNITY: 0, ANALYZE: 1, WATCH: 2, IGNORED: 3 });

function compareOpportunities(a, b) {
  return (Number(a.blocked) - Number(b.blocked)) ||
    ((RADAR_ORDER[a.radarState] ?? 99) - (RADAR_ORDER[b.radarState] ?? 99)) ||
    (b.overallScore - a.overallScore) ||
    (b.confidence - a.confidence) ||
    (a.risk - b.risk) ||
    (b.dataQuality - a.dataQuality) ||
    String(a.opportunityId).localeCompare(String(b.opportunityId));
}

function rankOpportunities(inputs) {
  const source = Array.isArray(inputs) ? inputs : [];
  const ranked = source
    .map((item, index) => normalizeOpportunity(item, index))
    .sort(compareOpportunities);

  const competitionById = new Map(source.map((item, index) => {
    const normalized = normalizeOpportunity(item, index);
    return [normalized.opportunityId, item?.competition || item?.league || null];
  }));
  const hasCompetitionMetadata = [...competitionById.values()].some(Boolean);
  if (!hasCompetitionMetadata) return ranked;

  const enriched = ranked.map(item => ({ ...item, competition: competitionById.get(item.opportunityId) || null }));
  const reordered = reorderReviewPicks(enriched);
  return reordered.map(({ competition, ...item }) => item);
}

module.exports = { RADAR_ORDER, compareOpportunities, rankOpportunities };