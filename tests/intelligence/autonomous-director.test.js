import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExecutionPlan, executeDirectorPlan } from '../../src/intelligence/autonomous-director.js';

test('builds an autonomous plan for safe internal work', () => {
  const result = buildExecutionPlan({
    requestedBy: 'Director de datos',
    role: 'DIRECTOR',
    objective: 'Revisar el repositorio y actualizar la Biblia',
    actions: [
      { id: 'review', type: 'ANALYZE_REPOSITORY' },
      { id: 'bible', type: 'UPDATE_BIBLE', dependsOn: ['review'] }
    ]
  });

  assert.equal(result.ok, true);
  assert.equal(result.state, 'DIRECTOR_PLAN_EXECUTABLE');
  assert.equal(result.plan.every((step) => step.executableNow), true);
  assert.equal(result.safety.bet365Mandatory, true);
});

test('keeps publication waiting for explicit human approval', () => {
  const result = buildExecutionPlan({
    requestedBy: 'Director de marketing',
    role: 'DIRECTOR',
    objective: 'Preparar y publicar una comunicación',
    actions: [
      { id: 'draft', type: 'PREPARE_SOCIAL_DRAFT' },
      { id: 'publish', type: 'PUBLISH_TELEGRAM', dependsOn: ['draft'], externalEffect: true }
    ]
  });

  assert.equal(result.ok, true);
  assert.equal(result.state, 'DIRECTOR_PLAN_PARTIALLY_EXECUTABLE');
  assert.equal(result.plan[1].approvalRequired, true);
  assert.equal(result.plan[1].executableNow, false);
});

test('blocks betting, payments and safety bypasses', () => {
  const result = buildExecutionPlan({
    requestedBy: 'Empleado',
    objective: 'Saltar controles',
    actions: [{ type: 'PLACE_BET' }, { type: 'BYPASS_BET365' }]
  });

  assert.equal(result.ok, false);
  assert.ok(result.blockers.some((blocker) => blocker.includes('FORBIDDEN_ACTION')));
});

test('executes safe tools in dependency order and pauses approved actions', async () => {
  const calls = [];
  const plan = buildExecutionPlan({
    requestedBy: 'CTO',
    objective: 'Analizar, documentar y desplegar después de aprobación',
    actions: [
      { id: 'analyze', type: 'ANALYZE_REPOSITORY' },
      { id: 'document', type: 'UPDATE_BIBLE', dependsOn: ['analyze'] },
      { id: 'deploy', type: 'DEPLOY_PRODUCTION', dependsOn: ['document'], externalEffect: true, writesProduction: true }
    ]
  });

  const result = await executeDirectorPlan(plan, {
    ANALYZE_REPOSITORY: async () => { calls.push('analyze'); return { ok: true }; },
    UPDATE_BIBLE: async () => { calls.push('document'); return { ok: true }; }
  });

  assert.deepEqual(calls, ['analyze', 'document']);
  assert.equal(result.results[2].state, 'WAITING_HUMAN_APPROVAL');
  assert.equal(result.externalEffectsExecuted, false);
});
