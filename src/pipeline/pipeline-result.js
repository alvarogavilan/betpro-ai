export function createPipelineResult({ context, normalizedInput, stages, publicResult, errors = [] }) {
  return Object.freeze({ ok: errors.length === 0, context, normalizedInput, stages, publicResult, errors });
}
