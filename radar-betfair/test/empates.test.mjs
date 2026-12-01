import test from 'node:test';
import assert from 'node:assert/strict';
import { valorEmpate, apuestaValida, mensajeEmpate, balance } from '../src/empates.mjs';
const bk = (id, H, D, A) => ({ id, bets: [{ id: 1, name: 'Match Winner', values: [{ value: 'Home', odd: String(H) }, { value: 'Draw', odd: String(D) }, { value: 'Away', odd: String(A) }] }] });
test('valor del empate: Bet365 frente a Pinnacle sin margen', () => {
  const v = valorEmpate([bk(8, 2.4, 3.6, 2.9), bk(4, 2.45, 3.3, 3.05)]);
  assert.equal(v.refNombre, 'Pinnacle'); assert.ok(v.valor > 0.03 && v.valor < 0.10); assert.ok(apuestaValida(v));
  assert.ok(!apuestaValida(valorEmpate([bk(8, 2.4, 3.1, 2.9), bk(4, 2.45, 3.3, 3.05)])));
  assert.equal(valorEmpate([bk(4, 2.45, 3.3, 3.05)]), null);                  // sin Bet365
  assert.equal(valorEmpate([bk(8, 2.4, 3.6, 2.9), bk(3, 2.5, 3.4, 3.1)]).refNombre, 'Betfair');
  assert.ok(!apuestaValida(valorEmpate([bk(8, 1.2, 6.0, 12), bk(4, 1.2, 5.0, 12)])));   // cuota fuera de 2.0-4.5
  const txt = mensajeEmpate({ ko: '2026-12-02T19:00:00Z', liga: 'Argentina - Liga Profesional', local: 'A', visit: 'B' }, v);
  assert.match(txt, /EMPATE CON VALOR/); assert.match(txt, /prueba/);
  assert.deepEqual(balance([{ res: true, b365D: 3.5 }, { res: false, b365D: 3.2 }, { res: null, b365D: 3 }]), { n: 2, aciertos: 1, beneficio: 30 });
});
test('1X2 con valor: elige la mejor de las tres y exige 2 % en local/visitante', async () => {
  const { valor1x2, mensaje1x2 } = await import('../src/empates.mjs');
  const v = valor1x2([bk(8, 2.40, 3.30, 3.40), bk(4, 2.15, 3.45, 3.60)]);
  assert.equal(v.k, 'H'); assert.ok(v.valor >= 0.04);
  assert.ok(valor1x2([bk(8, 2.10, 3.30, 3.40), bk(4, 2.15, 3.45, 3.60)]).ninguna);
  assert.ok(valor1x2([bk(8, 2.00, 3.30, 4.20), bk(4, 2.15, 3.45, 3.60)]).ninguna);          // visitante con valor: no se usa
  // sin Pinnacle ni Betfair: media de 4 casas; empate necesita ≥ 2 %
  const media = [bk(8, 2.4, 3.7, 2.9), bk(11, 2.45, 3.3, 3.0), bk(16, 2.5, 3.25, 2.95), bk(6, 2.4, 3.35, 3.05), bk(1, 2.5, 3.3, 2.9)];
  const vm = valor1x2(media); assert.equal(vm.k, 'D'); assert.match(vm.refNombre, /media de 4 casas/);
  assert.equal(valor1x2(media.slice(0, 4)), null);                                           // con 3 casas no basta
  assert.match(mensaje1x2({ ko: '2026-12-02T19:00:00Z', liga: 'L', local: 'A', visit: 'B' }, v), /GANA LOCAL CON VALOR/);
});
