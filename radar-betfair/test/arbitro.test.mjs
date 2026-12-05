import test from 'node:test';
import assert from 'node:assert/strict';
process.env.ARBITRO = '1'; // el árbitro está apagado por defecto; aquí se prueba su lógica
import { juicio, ESTRELLA } from '../src/arbitro.mjs';
import { elegirMejores } from '../src/resumen.mjs';
test('árbitro: más valor del especialista → más valor corregido; cuota inválida → null', () => {
  const a = juicio('GRATIS_EMPATE', 0.02, 3.5), b = juicio('GRATIS_EMPATE', 0.15, 3.5);
  assert.ok(b.valor > a.valor && b.p > 0 && b.p < 1); assert.equal(juicio('NBA2_K2', 0.1, 1), null);
  assert.equal(b.estrella, b.valor >= ESTRELLA);
});
test('elegirMejores: quita lo que el árbitro ve sin valor y pone las ⭐ primero', () => {
  const emp = [{ valor: 0.02, cuota: 3.3, cuotaMinima: 3.2 }, { valor: 0.2, cuota: 4, cuotaMinima: 3.8 }];
  const r = elegirMejores([], emp, 99, 400);
  assert.ok(r.empates.length >= 1 && r.empates[0].estrella);
  for (const p of r.empates) assert.ok(p.arbitro.valor >= 0);
});
test('importe: ⭐⭐ del árbitro a ×4; sin estrella, igual', async () => {
  const { stakeValor, factorArbitro } = await import('../src/plan.mjs');
  const e = { ARBITRO: '1' };
  assert.equal(factorArbitro('GRATIS_EMPATE', 0.2, 4, e), 4); assert.equal(factorArbitro('ESPORTS', -0.1, 1.5, e), 1);
  assert.ok(stakeValor('GRATIS_EMPATE', 0.2, 4, 400, null) > 0);
});
test('apagado por defecto: sin ARBITRO=1 no cambia importes', async () => {
  const { factorArbitro } = await import('../src/plan.mjs');
  assert.equal(factorArbitro('GRATIS_EMPATE', 0.2, 4, {}), 1);
});
