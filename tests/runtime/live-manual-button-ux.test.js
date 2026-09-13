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

// 2026-09-13 (real CEO report: "el pick ya no cumple el standard cuando pulso botón cualquiera de
// ellos" -- every button runs the same buildInstantCurrent revalidation first, so a real block
// reason like a missing Bet365 event match or missing model probability used to collapse into one
// opaque generic message with no way to tell what actually failed).
test('previously-unmapped Bet365 event-matching and eligibility reasons get distinct, actionable Spanish text',()=>{
  assert.match(friendlyManualCallbackText('No publicado: bet365 fixture identity required.'),/localizar el evento/);
  assert.match(friendlyManualCallbackText('No publicado: bet365 live event not found.'),/catálogo LIVE/);
  assert.match(friendlyManualCallbackText('No publicado: bet365 event id recovery failed.'),/REVALIDAR/);
  assert.match(friendlyManualCallbackText('No publicado: bet365 provider not configured.'),/proveedor de cuotas/);
  assert.match(friendlyManualCallbackText('No publicado: model probability required.'),/probabilidad del modelo/);
  assert.match(friendlyManualCallbackText('No publicado: instant revalidated candidate not eligible.'),/ya no cumple los mínimos/);
});

test('a Bet365 revalidation HTTP error other than 429 still names the real status code',()=>{
  assert.match(friendlyManualCallbackText('No publicado: bet365 revalidation http 503.'),/503/);
});

test('any remaining unmapped reason still surfaces the real reason text instead of a fully opaque message',()=>{
  const message=friendlyManualCallbackText('No publicado: some brand new future block reason.');
  assert.match(message,/some brand new future block reason/);
});
