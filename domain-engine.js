import { createEngine, runEngine, rankOpportunities, normalizeOpportunity } from './engine.js';

export { createEngine, runEngine, rankOpportunities, normalizeOpportunity };

export function createDomainEngine(dependencies = {}) {
  const engine = createEngine(dependencies);
  return {
    ...engine,
    normalize: normalizeOpportunity,
    rank: rankOpportunities,
    run: (input) => runEngine(input, dependencies)
  };
}

export async function runDomainEngine(input, dependencies = {}) {
  return runEngine(input, dependencies);
}

export default { createDomainEngine, runDomainEngine, createEngine, runEngine, rankOpportunities, normalizeOpportunity };
