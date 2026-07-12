import { analyzeMatchDomain, normalizeMatchInput } from '../domain/match/match-engine.js';
import { extractRealOddsDomain, oddsMovement } from '../domain/odds/odds-engine.js';
import { valueAnalyzeDomain } from '../domain/value/value-engine.js';
import { buildAlertDraft } from '../domain/alert/alert-engine.js';
import { buildFeedFromOpportunities } from '../domain/feed/feed-engine.js';
import { createPipelineContext } from './pipeline-context.js';
import { createPipelineResult } from './pipeline-result.js';
import { createRuleRegistry } from '../rules/rule-registry.js';
import { defaultRules } from '../rules/default-rules.js';
import { runRuleEngine } from '../rules/rule-engine.js';

export function executeSignalPipeline(input = {}, deps = {}) {
  const context = createPipelineContext(input, deps);
  const normalizedInput = normalizeMatchInput(input, deps.baseMatch);
  const stages = {};
  const now = () => new Date(context.timestamp);

  stages.normalization = { ok:true, data: normalizedInput };
  stages.match = { ok:true, data: analyzeMatchDomain(normalizedInput, { now, version: deps.version }) };
  const realOdds = input.liveOddsResponse ? extractRealOddsDomain(input.liveOddsResponse, input.bookieName) : null;
  stages.odds = { ok:true, data: { movement: oddsMovement(normalizedInput.openingOdd, normalizedInput.currentOdd), realOdds } };
  stages.value = { ok:true, data: valueAnalyzeDomain(normalizedInput, { now, version: deps.version, baseMatch: deps.baseMatch }) };

  const registry = deps.ruleRegistry || createRuleRegistry(deps.rules || defaultRules);
  stages.rules = { ok:true, data: runRuleEngine({ rawInput: input, normalizedInput, match: stages.match.data, odds: stages.odds.data, value: stages.value.data, duplicate: input.duplicate }, context, registry) };
  stages.alert = { ok:true, data: buildAlertDraft({ title:'Signal Pipeline draft', body: stages.match.data.conclusion, destination:'analysis', now: new Date(context.timestamp), enabled:false }) };
  stages.feed = { ok:true, data: buildFeedFromOpportunities({ opportunities: input.opportunities || [], version: deps.version, date: context.timestamp.slice(0,10), analyzed: input.analyzed, discarded: input.discarded }) };

  const publicResult = deps.publicResultSelector ? deps.publicResultSelector(stages, context) : stages;
  return createPipelineResult({ context, normalizedInput, stages, publicResult });
}

export function matchPipelineAdapter(input = {}, deps = {}) {
  return executeSignalPipeline(input, { ...deps, publicResultSelector: stages => stages.match.data }).publicResult;
}

export function valuePipelineAdapter(input = {}, deps = {}) {
  return executeSignalPipeline(input, { ...deps, publicResultSelector: stages => stages.value.data }).publicResult;
}
