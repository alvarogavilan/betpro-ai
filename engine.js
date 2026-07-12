import opportunityRanking from './src/opportunities/opportunity-ranking.js';
import opportunityNormalizer from './src/opportunities/opportunity-normalizer.js';
import lifecycleEngine from './src/lifecycle/lifecycle-engine.js';
import intelligenceOrchestrator from './src/orchestration/intelligence-orchestrator.js';

const { rankOpportunities, compareOpportunities, RADAR_ORDER } = opportunityRanking;
const { normalizeOpportunity, normalizeRadarState, normalizeRuleStatus, RADAR_STATES } = opportunityNormalizer;
const { createLifecycleEngine } = lifecycleEngine;
const { orchestrateIntelligence } = intelligenceOrchestrator;

export {
  RADAR_ORDER,
  RADAR_STATES,
  compareOpportunities,
  createLifecycleEngine,
  normalizeOpportunity,
  normalizeRadarState,
  normalizeRuleStatus,
  orchestrateIntelligence,
  rankOpportunities
};

export function createEngine(dependencies = {}) {
  return {
    dependencies,
    rankOpportunities,
    normalizeOpportunity,
    orchestrate: (input) => orchestrateIntelligence(input, dependencies),
    lifecycle: createLifecycleEngine(dependencies.lifecycle || dependencies)
  };
}

export async function runEngine(input, dependencies = {}) {
  return orchestrateIntelligence(input, dependencies);
}

export default { createEngine, runEngine, rankOpportunities, normalizeOpportunity, orchestrateIntelligence, createLifecycleEngine };
