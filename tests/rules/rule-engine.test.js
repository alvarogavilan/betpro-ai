import test from 'node:test';
import assert from 'node:assert/strict';
import { createRuleRegistry } from '../../src/rules/rule-registry.js';
import { runRuleEngine } from '../../src/rules/rule-engine.js';
import { defaultRules } from '../../src/rules/default-rules.js';
import { rulePassed } from '../../src/rules/rule-result.js';

const baseInput = {
  normalizedInput:{ currentOdd:1.92, dataQuality:83 },
  match:{ confidence:72, risk:'Medio', metrics:{ currentOdd:1.92, dataQuality:83 }, expectedEdge:4 },
  value:{ odd:1.92, currentOdd:1.92, dataQuality:83, expectedEdgePct:4, confidence:72, risk:'Medio' },
  odds:{ realOdds:{ stopped:false, blocked:false } },
};
const ctx = { metadata:{}, safetyFlags:{} };

test('Rule Engine ejecuta reglas por priority e id como desempate estable', () => {
  const registry = createRuleRegistry([
    { id:'b-rule', name:'B', priority:5, evaluate:()=>rulePassed({ tags:['b'] }) },
    { id:'a-rule', name:'A', priority:5, evaluate:()=>rulePassed({ tags:['a'] }) },
    { id:'first', name:'First', priority:1, evaluate:()=>rulePassed({ tags:['first'] }) },
  ]);
  const out = runRuleEngine(baseInput, ctx, registry);
  assert.deepEqual(out.results.map(r=>r.id), ['first','a-rule','b-rule']);
});

test('Default rules pasan con evento válido y mantienen bloqueos de seguridad', () => {
  const out = runRuleEngine(baseInput, ctx, createRuleRegistry(defaultRules));
  assert.equal(out.passed, true);
  assert.equal(out.safety.realBettingEnabled, false);
  assert.equal(out.safety.autoPublishEnabled, false);
  assert.equal(out.safety.automaticPaymentsEnabled, false);
  assert.equal(out.safety.humanApprovalRequired, true);
  assert.equal(out.safety.telegramRealSendEnabled, false);
});

test('Default rules detectan cuota inválida', () => {
  const out = runRuleEngine({ ...baseInput, value:{ ...baseInput.value, odd:0, currentOdd:0 } }, ctx, createRuleRegistry(defaultRules));
  assert.equal(out.passed, false);
  assert.ok(out.riskFlags.includes('invalid_odd'));
});

test('Default rules detectan mercado cerrado', () => {
  const out = runRuleEngine({ ...baseInput, odds:{ realOdds:{ stopped:true, blocked:false } } }, ctx, createRuleRegistry(defaultRules));
  assert.equal(out.passed, false);
  assert.ok(out.riskFlags.includes('market_closed'));
});

test('Default rules detectan edge insuficiente, confianza insuficiente y riesgo excesivo', () => {
  const lowEdge = runRuleEngine({ ...baseInput, value:{ ...baseInput.value, expectedEdgePct:1 } }, ctx, createRuleRegistry(defaultRules));
  assert.ok(lowEdge.riskFlags.includes('low_edge'));
  const lowConfidence = runRuleEngine({ ...baseInput, value:{ ...baseInput.value, confidence:40 } }, ctx, createRuleRegistry(defaultRules));
  assert.ok(lowConfidence.riskFlags.includes('low_confidence'));
  const highRisk = runRuleEngine({ ...baseInput, value:{ ...baseInput.value, risk:'Alto' } }, ctx, createRuleRegistry(defaultRules));
  assert.ok(highRisk.riskFlags.includes('high_risk'));
});

test('Default rules detectan datos incompletos/calidad baja y duplicado', () => {
  const lowQuality = runRuleEngine({ ...baseInput, value:{ ...baseInput.value, dataQuality:20 } }, ctx, createRuleRegistry(defaultRules));
  assert.ok(lowQuality.riskFlags.includes('low_data_quality'));
  const duplicate = runRuleEngine(baseInput, { metadata:{ duplicate:true } }, createRuleRegistry(defaultRules));
  assert.ok(duplicate.riskFlags.includes('duplicate'));
});

test('Reglas deshabilitadas se saltan y error de regla queda controlado', () => {
  const registry = createRuleRegistry([
    { id:'disabled', name:'Disabled', priority:1, enabled:false, evaluate:()=>{ throw new Error('no debería ejecutarse'); } },
    { id:'throws', name:'Throws', priority:2, evaluate:()=>{ throw new Error('boom'); } },
  ]);
  const out = runRuleEngine(baseInput, ctx, registry);
  assert.equal(out.results[0].skipped, true);
  assert.equal(out.results[1].passed, false);
  assert.equal(out.errors.length, 1);
  assert.ok(out.riskFlags.includes('rule_error'));
});
