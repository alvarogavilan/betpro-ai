import intelligenceOrchestrator from './src/orchestration/intelligence-orchestrator.js';
import clvKellyEngine from './src/opportunities/clv-kelly-engine.js';

const { orchestrateIntelligence, STAGES } = intelligenceOrchestrator;
const { analyzeClvKelly } = clvKellyEngine;

export { STAGES, orchestrateIntelligence, analyzeClvKelly };

export function createPipeline(dependencies = {}) {
  return {
    stages: STAGES,
    analyzeClvKelly,
    run: (input) => orchestrateIntelligence(input, dependencies)
  };
}

export async function runPipeline(input, dependencies = {}) {
  return orchestrateIntelligence(input, dependencies);
}

export default { STAGES, createPipeline, runPipeline, orchestrateIntelligence, analyzeClvKelly };
