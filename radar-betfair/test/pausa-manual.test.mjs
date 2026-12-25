import test from 'node:test';
import assert from 'node:assert/strict';
process.env.QUITAR_PAUSA_MANUAL = '0'; // las demás pruebas corren sin la pausa manual (package.json)
import { enPausa, factorSalud, pausaManual } from '../src/plan.mjs';
import { saludEspecialistas } from '../src/vigilante.mjs';

test('NBA en pausa manual: papel, importe 0', () => {
  assert.ok(pausaManual('NBA2_K2'));
  assert.equal(enPausa('NBA2_K2'), true);
  assert.equal(factorSalud('NBA2_K2'), 0);
  assert.equal(enPausa('GRATIS_EMPATE'), true);   // 25/12: nada en prueba en Telegram
  assert.equal(enPausa('NFL_VIENTO'), false);
  assert.equal(enPausa('P1T_2GOLES'), false);
  const s = saludEspecialistas([]);
  assert.equal(s.NBA2_K2.decision, 'pausar');
  assert.equal(s.NBA2_K2.factor, 0);
  assert.equal(s.P1T_2GOLES.decision, 'normal');
});

test('QUITAR_PAUSA_MANUAL=1 la desactiva', () => {
  assert.equal(pausaManual('NBA2_K2', { QUITAR_PAUSA_MANUAL: '1' }), null);
});
