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
  const ranked = (Array.isArray(inputs) ? inputs : [])
    .map((item, index) => normalizeOpportunity(item, index))
    .sort(compareOpportunities);
  return reorderReviewPicks(ranked);
}

module.exports = { RADAR_ORDER, compareOpportunities, rankOpportunities };