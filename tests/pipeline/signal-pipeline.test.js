import test from 'node:test';
import assert from 'node:assert/strict';
import { executeSignalPipeline, matchPipelineAdapter, valuePipelineAdapter } from '../../src/pipeline/signal-pipeline.js';
import { createPipelineContext } from '../../src/pipeline/pipeline-context.js';
import { analyzeMatchDomain } from '../../src/domain/match/match-engine.js';
import { valueAnalyzeDomain } from '../../src/domain/value/value-engine.js';

const fixed = () => new Date('2026-07-12T10:00:00.000Z');
const deps = { now: fixed, version:'test', requestId:'req-1', source:'unit-test' };

test('Pipeline Context controlado no incluye secretos y fuerza safety flags', () => {
  const ctx = createPipelineContext({ eventId:'E1', market:'BTTS', metadata:{ duplicate:false }, token:'secret' }, { ...deps, safetyFlags:{ realBettingEnabled:true, autoPublishEnabled:true, automaticPaymentsEnabled:true, telegramRealSendEnabled:true, humanApprovalRequired:false } });
  assert.equal(ctx.requestId, 'req-1');
  assert.equal(ctx.eventId, 'E1');
  assert.equal(ctx.market, 'BTTS');
  assert.equal(ctx.safetyFlags.realBettingEnabled, false);
  assert.equal(ctx.safetyFlags.autoPublishEnabled, false);
  assert.equal(ctx.safetyFlags.automaticPaymentsEnabled, false);
  assert.equal(ctx.safetyFlags.humanApprovalRequired, true);
  assert.equal(ctx.safetyFlags.telegramRealSendEnabled, false);
  assert.equal('token' in ctx, false);
});

test('Signal Pipeline ejecuta el flujo completo en orden y sin efectos externos', () => {
  const out = executeSignalPipeline({ match:'Betis vs Sevilla', openingOdd:2.4, currentOdd:2.1, liquidity:80, bookmakerCount:9, dataQuality:82, formHome:78, formAway:62, xgHome:1.9, xgAway:1.1 }, deps);
  assert.deepEqual(Object.keys(out.stages), ['normalization','match','odds','value','rules','alert','feed']);
  assert.equal(out.stages.alert.data.telegramRealSend, false);
  assert.equal(out.stages.rules.data.safety.realBettingEnabled, false);
  assert.equal(out.stages.rules.data.safety.autoPublishEnabled, false);
  assert.equal(out.stages.rules.data.safety.automaticPaymentsEnabled, false);
});

test('Compatibilidad Match: adaptador pipeline conserva payload público anterior', () => {
  const input = { match:'Real Madrid vs Barcelona', openingOdd:2.10, currentOdd:1.92, liquidity:72, bookmakerCount:8 };
  assert.deepEqual(matchPipelineAdapter(input, deps), analyzeMatchDomain(input, deps));
});

test('Compatibilidad Value: adaptador pipeline conserva payload público anterior', () => {
  const input = { match:'Arsenal vs Chelsea', currentOdd:1.79, openingOdd:1.86, dataQuality:83, liquidity:81, bookmakerCount:10, formHome:74, formAway:68, xgHome:1.67, xgAway:1.33 };
  assert.deepEqual(valuePipelineAdapter(input, deps), valueAnalyzeDomain(input, deps));
});

test('Pipeline cubre datos incompletos, cuota inválida y mercado cerrado', () => {
  const incomplete = executeSignalPipeline({}, deps);
  assert.equal(incomplete.stages.normalization.data.match, 'Real Madrid vs Barcelona');
  const invalidOdd = executeSignalPipeline({ currentOdd:0 }, deps);
  assert.ok(invalidOdd.stages.rules.data.riskFlags.includes('invalid_odd'));
  const marketClosed = executeSignalPipeline({ liveOddsResponse:{ response:[{ status:{ stopped:true, blocked:false }, odds:[{ name:'Match Goals', values:[{ value:'Over', odd:'1.5' }] }] }] } }, deps);
  assert.ok(marketClosed.stages.rules.data.riskFlags.includes('market_closed'));
});

test('Pipeline cubre edge insuficiente, confianza insuficiente, riesgo y duplicado', () => {
  const weak = executeSignalPipeline({ currentOdd:2, dataQuality:20, liquidity:0, formHome:50, formAway:50, xgHome:1, xgAway:1, duplicate:true }, deps);
  assert.ok(weak.stages.rules.data.riskFlags.includes('low_edge'));
  assert.ok(weak.stages.rules.data.riskFlags.includes('low_confidence'));
  assert.ok(weak.stages.rules.data.riskFlags.includes('high_risk'));
  assert.ok(weak.stages.rules.data.riskFlags.includes('duplicate'));
});
