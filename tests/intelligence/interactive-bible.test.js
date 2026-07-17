import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBibleIndex, queryBible, validateBibleMutation } from '../../src/intelligence/interactive-bible.js';

test('answers Bible questions with ranked citations', () => {
  const index = buildBibleIndex([
    {
      id: 'picks',
      title: 'Flujo obligatorio de picks',
      body: 'Bet365 es obligatoria. Después se exige evidencia histórica, deportiva y de mercado, comité y revisión humana.',
      tags: ['picks', 'bet365', 'comité'],
      references: ['docs/governance/PERMANENT_MULTILANE_CHARTER.md']
    },
    {
      id: 'marketing',
      title: 'Marketing',
      body: 'X y Telegram publican únicamente contenido aprobado.',
      tags: ['marketing']
    }
  ]);

  const result = queryBible(index, '¿Cuál es el flujo de Bet365 y comité?');
  assert.equal(result.ok, true);
  assert.equal(result.state, 'BIBLE_ANSWER_READY');
  assert.equal(result.citations[0].id, 'picks');
  assert.ok(result.citations[0].matched.includes('bet365'));
  assert.ok(result.answer.includes('Bet365 es obligatoria'));
});

test('returns a grounded no-match response instead of inventing an answer', () => {
  const result = queryBible(buildBibleIndex([]), '¿Cuál es el presupuesto anual?');
  assert.equal(result.ok, true);
  assert.equal(result.state, 'BIBLE_NO_MATCH');
  assert.deepEqual(result.citations, []);
});

test('requires an approver and immutable change reference before updating the Bible', () => {
  const blocked = validateBibleMutation({ section: { title: 'Cambio', body: 'Contenido' } });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.blockers.includes('BIBLE_APPROVER_REQUIRED'));
  assert.ok(blocked.blockers.includes('BIBLE_CHANGE_REFERENCE_REQUIRED'));

  const allowed = validateBibleMutation({
    section: { title: 'Cambio', body: 'Contenido' },
    approvedBy: 'CEO',
    changeReference: 'PR-241'
  });
  assert.equal(allowed.ok, true);
});
