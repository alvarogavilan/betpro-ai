import test from 'node:test';
import assert from 'node:assert/strict';
import { friendlyManualCallbackText } from '../../src/runtime/live-candidate-manual-publish-button-ux.js';

test('minimum-odds callback is human-readable Spanish, not an internal reason code',()=>{
  const message=friendlyManualCallbackText('No publicado: minimum odds 1 40 required.');
  assert.equal(message,'No publicado · la cuota Bet365 actual está por debajo de 1.40. Candidato no válido.');
  assert.doesNotMatch(message,/minimum odds|_|required/i);
});

test('missing exact Bet365 and lost EV receive actionable explanations',()=>{
  assert.match(friendlyManualCallbackText('No publicado: exact fresh bet365 quote required.'),/misma línea/);
  assert.match(friendlyManualCallbackText('No publicado: minimum live expected value required.'),/EV/);
});

test('unrelated callback text is preserved',()=>{
  assert.equal(friendlyManualCallbackText('Revalidado · 62\' · 2-0 · Bet365 1.55 · EV 7.1%.'),"Revalidado · 62' · 2-0 · Bet365 1.55 · EV 7.1%.");
});
