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
