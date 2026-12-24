// Modelo partido a partido del pago anticipado: igual que Python, igual en la app, y la 2.ª regla en papel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { promoModelo } from '../src/promo-modelo.mjs';
import { filasFoto, filasMundo, valorPartido, valorSolo, justaPotencia, anotarFoto, evaluar, REGLA2 } from '../src/pago-anticipado.mjs';
const lee = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('da lo mismo que el estudio en Python (60 partidos)', () => {
  const m = promoModelo();
  for (const c of JSON.parse(lee('./datos-promo.json'))) {
    const p = m(1 / c.pw, 1 / (1 - c.pw - c.pl), 1 / c.pl, 1 / c.po, 1 / (1 - c.po), c.lado === 'local');
    assert.ok(Math.abs(p - c.pm) < 1e-4, `${p} ${c.pm}`);
  }
});
test('la app lleva el mismo código', () => {
  const plano = (s) => s.replace(/\s+/g, ' '), f = plano(lee('../src/promo-modelo.mjs')).split('export ')[1].trim();
  assert.ok(plano(lee('../../scripts/comite/app/plan_app.html')).includes(f));
});
test('2.ª regla: valor, cuota vieja, precio raro y registro aparte', () => {
  const fx = { B365H: '4', B365D: '4', B365A: '1.8', 'B365>2.5': '1.5', 'B365<2.5': '2.6' };
  const a = valorPartido(fx, 'H', 4.0, 5); assert.ok(a.p_promo > 0.015 && a.p_promo < 0.04); assert.equal(a.candidato2, a.ev5 >= REGLA2.ev);
  assert.ok(a.ev2 > a.ev5 && a.ql2 > a.ql5); assert.equal(a.candidato5, a.ev2 >= REGLA2.ev && a.ql2 <= REGLA2.qlMax); assert.equal(valorPartido(fx, 'H', 4.0, 30).candidato5, false);
  { const Q = {}; anotarFoto(Q, [{ div: 'E0', fecha: '2027-01-02', local: 'A', visitante: 'B', inicio: '2027-01-02T15:00:00Z', lado: 'H', b365: 4, lay: 4, ql2: -0.02, candidato5: true }]); const q = Object.values(Q)[0]; assert.ok(q.cand5.H && !q.cand2 && !q.cand.H); }
  assert.equal(valorPartido(fx, 'H', 4.0, 30).candidato2, false); assert.equal(valorPartido(fx, 'H', 3.5, 5).candidato2, false); assert.equal(valorPartido(fx, 'H', 4.6, 5).candidato2, false);
  assert.deepEqual(valorPartido({ B365H: '4' }, 'H', 4, 5), {});
  const base = { div: 'E0', fecha: '2027-01-02', local: 'A', visitante: 'B', inicio: '2027-01-02T15:00:00Z', lado: 'H', b365: 4, lay: 4, ql: -0.04, ql5: -0.05, candidato: false, candidato2: true };
  const P = {}; assert.equal(anotarFoto(P, [base]), 0); const k = Object.keys(P)[0]; assert.ok(P[k].cand2.H && !P[k].cand.H);
  const R = { [k]: { estado: 'final', marcador: [2, 2], dos_arriba: { H: "30'", A: null } } };
  assert.equal(evaluar(P, R, { minimo: 1 }).n, 0); const e = evaluar({ ...P, x: P[k] }, { ...R, x: R[k] }, { minimo: 2, campo: 'cand2', comision: 0.05 }); assert.equal(e.n, 2); assert.ok(e.roi_matched > 3.8);
});

test('la foto larga solo cuenta para la 2.ª regla', () => {
  const fx = [{ Div: 'E0', Date: '12/12/2026', Time: '15:00', HomeTeam: 'Everton', AwayTeam: 'Fulham', B365H: '2.5', B365D: '3.6', B365A: '2.9', 'B365>2.5': '1.6', 'B365<2.5': '2.3' }];
  const ev = [{ id: 'x', home_team: 'Everton', away_team: 'Fulham', commence_time: '2026-12-12T15:00:00Z', sm: { H: { back: 0.41, lay: 1 / 2.5, vl: 100 } } }];
  const o = { ahora: Date.parse('2026-12-09T15:00:00Z'), fdModificado: '2026-12-09T12:00:00Z', horas: 100 };
  assert.equal(filasFoto(fx, ev, o)[0].candidato, true); const f = filasFoto(fx, ev, { ...o, horas1: 36 })[0];
  assert.equal(f.candidato, false); assert.equal(f.candidato2, true); assert.equal(filasFoto(fx, ev, { ...o, horas: 36 }).length, 0);
});

test('3.ª regla, sin cubrir: justa, cuota mínima, dato malo y liquidación', () => {
  const j = justaPotencia([2.5, 3.5, 3.1]); assert.ok(j > 0.38 && j < 0.4); assert.equal(justaPotencia([2.5, 3.5, 2]), null); assert.equal(justaPotencia([2.5, 3.5, 0]), null);
  const fx = { B365H: '2.6', BFEH: '2.5', BFED: '3.5', BFEA: '3.1' }, a = valorSolo(fx, 'H', 0.02, 5);
  assert.equal(a.candidato3, true); assert.ok(Math.abs(a.ev3 - (2.6 * (j + 0.02) - 1)) < 1e-3); assert.ok(a.cuota_min3 <= 2.6 && a.cuota_min3 > 2.4);
  assert.equal(valorSolo(fx, 'H', 0.02, 30).candidato3, false); assert.equal(valorSolo({ ...fx, B365H: '2.4' }, 'H', 0.02, 5).candidato3, false); assert.deepEqual(valorSolo({ B365H: '2.6' }, 'H', 0.02, 5), {});
  const P = {}; anotarFoto(P, [{ div: 'E0', fecha: '2027-01-02', local: 'A', visitante: 'B', inicio: '2027-01-02T15:00:00Z', lado: 'H', b365: 2.6, lay: null, ...a }]); const k = Object.keys(P)[0]; assert.ok(P[k].cand3.H);
  const R = { [k]: { estado: 'final', marcador: [2, 2], dos_arriba: { H: "30'", A: null } } }, e = evaluar({ ...P, x: P[k] }, { ...R, x: { ...R[k], dos_arriba: { H: null, A: null } } }, { minimo: 2, campo: 'cand3' });
  assert.equal(e.n, 2); assert.equal(e.roi_back, 0.3);
});

test('sin más/menos: igual que Python (40 partidos)', () => {
  const m = promoModelo();
  for (const c of JSON.parse(lee('./datos-promo-1x2.json'))) { const p = m(1 / c.pw, 1 / (1 - c.pw - c.pl), 1 / c.pl, 0, 0, c.lado === 'local'); assert.ok(Math.abs(p - c.pm) < 1e-4, `${p} ${c.pm}`); }
});
test('otras ligas: van a cand4 y no tocan las otras reglas', () => {
  const fx = [{ Country: 'Japan', League: 'J1 League', Date: '19/12/2026', Time: '04:00', Home: 'Chiba', Away: 'Osaka', B365H: '2.7', B365D: '3.4', B365A: '2.6', BFEH: '2.62', BFED: '3.55', BFEA: '2.8' }, { Country: 'Russia', Date: '19/12/2026', Time: '04:00', Home: 'a', Away: 'b', B365H: '2' }];
  const f = filasMundo(fx, { ahora: Date.parse('2026-12-18T04:00:00Z'), fdModificado: '2026-12-18T00:00:00Z' }); assert.equal(f.length, 2); assert.equal(f[0].candidato4, true); assert.equal(f[0].candidato, false); assert.ok(!f[0].candidato2 && !('candidato3' in f[0]));
  const P = {}; assert.equal(anotarFoto(P, f), 0); const p = Object.values(P)[0]; assert.ok(p.cand4.H && !p.cand3 && !p.cand4.A);
});
