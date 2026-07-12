const { createOrchestrationContext, normalizeInput, sanitize, cloneJson } = require('./orchestration-context');
const { createStageTrace } = require('./trace-builder');
const { getStageRunner, stripAdapterMeta } = require('./module-adapters');
const { applySafetyGuard, FORCED_SAFETY } = require('./safety-guard');
const { createResult, unique } = require('./orchestration-result');
const { toSafeError } = require('./orchestration-errors');

const STAGES = [
  ['PIPELINE', 'pipeline', 'pipeline'],
  ['RULES', 'ruleEngine', 'rules'],
  ['RADAR', 'radarEngine', 'radar'],
  ['RANKING', 'rankingEngine', 'ranking'],
  ['DECISION', 'decisionEngine', 'decision'],
  ['REPORT', 'reportBuilder', 'report']
];

function eventIdFrom(normalized) {
  return normalized.event && (normalized.event.id || normalized.event.eventId) || normalized.match && (normalized.match.id || normalized.match.eventId) || null;
}

async function runTraced(ctx, stage, input, fn) {
  const startedAt = ctx.clock.now();
  try {
    const raw = await fn(input, { orchestrationId: ctx.orchestrationId, startedAt: ctx.startedAt, clock: ctx.clock, idFactory: ctx.idFactory });
    const completedAt = ctx.clock.now();
    const { output, meta } = stripAdapterMeta(raw);
    const status = meta.status || 'SUCCESS';
    const warnings = meta.warnings || [];
    const reasonCodes = meta.reasonCodes || [];
    ctx.warnings.push(...warnings);
    ctx.reasonCodes.push(...reasonCodes);
    ctx.trace.push(createStageTrace(stage, status, startedAt, completedAt, input, output, { warnings, reasonCodes }));
    return { output, status };
  } catch (error) {
    const completedAt = ctx.clock.now();
    const safeError = toSafeError(error, `${stage}_FAILED`);
    ctx.errors.push(safeError);
    ctx.reasonCodes.push(safeError.reasonCode);
    ctx.trace.push(createStageTrace(stage, stage === 'RULES' || stage === 'SAFETY' ? 'BLOCKED' : 'FAILED', startedAt, completedAt, input, null, { errors: [safeError], reasonCodes: [safeError.reasonCode] }));
    throw error;
  }
}

async function orchestrateIntelligence(input, dependencies) {
  const ctx = createOrchestrationContext(input, dependencies || {});
  const slots = { safety: { ...FORCED_SAFETY }, metadata: {} };
  let currentStage = 'NORMALIZE';
  let status = 'COMPLETED';
  let previous;
  try {
    const normalizedResult = await runTraced(ctx, 'NORMALIZE', ctx.input, normalizeInput);
    previous = normalizedResult.output;
    ctx.normalizedInput = cloneJson(previous);
    slots.metadata = previous.metadata || {};
    slots.eventId = eventIdFrom(previous);
  } catch (error) {
    return createResult({ ...slots, orchestrationId: ctx.orchestrationId, startedAt: ctx.startedAt, completedAt: ctx.clock.now(), status: 'FAILED', currentStage, trace: ctx.trace, warnings: ctx.warnings, errors: ctx.errors, reasonCodes: ctx.reasonCodes });
  }

  for (const [stage, depName, field] of STAGES) {
    currentStage = stage;
    const { runner } = getStageRunner(ctx.dependencies, depName, stage, field);
    try {
      const result = await runTraced(ctx, stage, previous, runner);
      previous = result.output;
      slots[field] = cloneJson(previous[field] !== undefined ? previous[field] : previous);
      if (result.status === 'ADAPTED' || result.status === 'SKIPPED') status = 'PARTIAL';
    } catch (error) {
      if (stage === 'RULES') status = 'BLOCKED';
      else status = 'PARTIAL';
      break;
    }
  }

  currentStage = 'SAFETY';
  try {
    const safetyInput = sanitize({ originalInput: ctx.input, normalizedInput: ctx.normalizedInput, ...slots, lastOutput: previous });
    const safe = await runTraced(ctx, 'SAFETY', safetyInput, applySafetyGuard);
    slots.safety = safe.output.safety;
    if (safe.output.report) slots.report = safe.output.report;
  } catch (error) {
    status = 'BLOCKED';
    if (slots.report && slots.report.decision) slots.report.decision.action = 'NO_ACTION';
  }

  const completedAt = ctx.clock.now();
  return createResult({ ...slots, orchestrationId: ctx.orchestrationId, startedAt: ctx.startedAt, completedAt, status, currentStage, trace: ctx.trace, warnings: ctx.warnings, errors: ctx.errors, reasonCodes: unique(ctx.reasonCodes), metadata: slots.metadata });
}

module.exports = { orchestrateIntelligence, STAGES };
