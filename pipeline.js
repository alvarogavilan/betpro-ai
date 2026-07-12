import intelligenceOrchestrator from './src/orchestration/intelligence-orchestrator.js';

const { orchestrateIntelligence, STAGES } = intelligenceOrchestrator;

export { STAGES, orchestrateIntelligence };

export function createPipeline(dependencies = {}) {
  return {
    stages: STAGES,
    run: (input) => orchestrateIntelligence(input, dependencies)
  };
}

export async function runPipeline(input, dependencies = {}) {
  return orchestrateIntelligence(input, dependencies);
}

export default { STAGES, createPipeline, runPipeline, orchestrateIntelligence };
