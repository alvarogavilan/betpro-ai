import { createEngine, runEngine, rankOpportunities, normalizeOpportunity, calculateClv, calculateKelly, analyzeClvKelly } from './engine.js';

export { createEngine, runEngine, rankOpportunities, normalizeOpportunity, calculateClv, calculateKelly, analyzeClvKelly };

export function createDomainEngine(dependencies = {}) {
  const engine = createEngine(dependencies);
  return {
    ...engine,
    normalize: normalizeOpportunity,
    calculateClv,
    calculateKelly,
    analyzeClvKelly,
    rank: rankOpportunities,
    run: (input) => runEngine(input, dependencies)
  };
}

export async function runDomainEngine(input, dependencies = {}) {
  return runEngine(input, dependencies);
}

export default { createDomainEngine, runDomainEngine, createEngine, runEngine, rankOpportunities, normalizeOpportunity, calculateClv, calculateKelly, analyzeClvKelly };
