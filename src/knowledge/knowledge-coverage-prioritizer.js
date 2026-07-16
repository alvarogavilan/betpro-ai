const ENTITY_WEIGHTS = Object.freeze({
  COMPETITION: 100,
  TEAM: 90,
  PLAYER: 80,
  COACH: 70,
  REFEREE: 65,
  RELATIONSHIP: 60
});

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function normalize(item = {}) {
  const entityType = String(item.entityType || '').trim().toUpperCase();
  const current = number(item.current);
  const target = number(item.target);
  const gap = Math.max(0, target - current);
  const pickImpact = Math.min(1, number(item.pickImpact));
  const liveImpact = Math.min(1, number(item.liveImpact));
  const freshnessRisk = Math.min(1, number(item.freshnessRisk));
  const sourceCount = number(item.sourceCount);
  const minimumSources = Math.max(1, number(item.minimumSources) || 1);
  const sourceGap = Math.max(0, minimumSources - sourceCount);
  const sourceRisk = Math.min(1, sourceGap / minimumSources);
  const staleHours = number(item.staleHours);
  const maximumAgeHours = Math.max(1, number(item.maximumAgeHours) || 24);
  const staleRisk = Math.min(1, staleHours / maximumAgeHours);
  const baseWeight = ENTITY_WEIGHTS[entityType] || 0;
  const score = gap * baseWeight * (1 + pickImpact + liveImpact + freshnessRisk + sourceRisk + staleRisk);

  return {
    entityType,
    scope: String(item.scope || 'GLOBAL').trim().toUpperCase(),
    current,
    target,
    gap,
    pickImpact,
    liveImpact,
    freshnessRisk,
    sourceCount,
    minimumSources,
    sourceGap,
    sourceRisk,
    staleHours,
    maximumAgeHours,
    staleRisk,
    score,
    sourceRequired: true,
    provenanceRequired: true
  };
}

export function prioritizeKnowledgeCoverage(items = []) {
  return items
    .map(normalize)
    .filter((item) => item.gap > 0 && ENTITY_WEIGHTS[item.entityType])
    .sort((a, b) => b.score - a.score)
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

export function buildKnowledgeIngestionPlan(items = [], limit = 10) {
  const ranked = prioritizeKnowledgeCoverage(items).slice(0, Math.max(1, Number(limit) || 10));
  return {
    ok: ranked.length > 0,
    state: ranked.length ? 'KNOWLEDGE_INGESTION_PLAN_READY' : 'NO_KNOWLEDGE_GAPS',
    priorities: ranked,
    safety: {
      overwriteTrustedEvidence: false,
      provenanceRequired: true,
      sourceRequired: true,
      externalPublishingAllowed: false
    }
  };
}

export { ENTITY_WEIGHTS };
export default { prioritizeKnowledgeCoverage, buildKnowledgeIngestionPlan, ENTITY_WEIGHTS };
