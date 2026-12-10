// Pago anticipado de Bet365 (2 goles de ventaja) + lay en Smarkets: registro en papel (sin red).
import test from 'node:test';
import assert from 'node:assert/strict';
import { matched, pnl, filasFoto, anotarFoto, dosArriba, golesEspn, eventoEspn, evaluar, textoEvaluacion, ventanaActual, siguienteVentana,
  candidatosHoy, lineaResumen } from '../src/pago-anticipado.mjs';
import { textoResumen } from '../src/resumen.mjs';

test('2UP: pérdida cualificante y P/L con el lay ajustado (2 % de comisión)', () => {
  const m = matched(2.0, 2.04);
  assert.equal(m.lay_stake, 0.9901); assert.equal(m.ql, -0.0297);              // 2·0,98/2,02 − 1
  assert.ok(Math.abs(matched(2.1, 2.1).ql - (2.1 * 0.98 / 2.08 - 1)) < 1e-4);
  assert.equal(matched(1, 2), null);
  const c = { b365: 2.1, lay: 2.1 }, ql = matched(2.1, 2.1).ql;
  // gana o pierde sin promo: la misma pérdida cualificante; promo y no gana: cobran las dos patas
  assert.ok(Math.abs(pnl(c, { gana: true, dos_arriba: true }).matched - ql) < 1e-3);
  assert.ok(Math.abs(pnl(c, { gana: false, dos_arriba: false }).matched - ql) < 1e-3);
  assert.ok(Math.abs(pnl(c, { gana: false, dos_arriba: true }).matched - (ql + 2.1)) < 1e-3);
  assert.deepEqual([pnl(c, { gana: false, dos_arriba: true }).back, pnl(c, { gana: false, dos_arriba: false }).back], [1.1, -1]);
});

const FX = [
  { Div: 'E0', Date: '12/12/2026', Time: '15:00', HomeTeam: 'Man United', AwayTeam: 'Everton', B365H: '1.80', B365A: '4.5', MaxH: '1.85', AvgH: '1.78' },
  { Div: 'E0', Date: '12/12/2026', Time: '15:00', HomeTeam: 'Man City', AwayTeam: 'Fulham', B365H: '1.30', B365A: '9' },
  { Div: 'EC', Date: '12/12/2026', Time: '15:00', HomeTeam: 'Yeovil', AwayTeam: 'Woking', B365H: '2', B365A: '3' },   // liga fuera
];
const EVS = [
  { id: 'sm-1', home_team: 'Manchester United', away_team: 'Everton', commence_time: '2026-12-12T15:00:00Z', sm: { H: { back: 0.56, lay: 0.556, vl: 300 }, A: { back: 0.22, lay: 0.21, vl: 40 } } },
  { id: 'sm-2', home_team: 'Manchester City', away_team: 'Fulham Women', commence_time: '2026-12-12T15:00:00Z', sm: { H: { back: 0.77, lay: 0.76, vl: 10 } } },
];

test('2UP: foto con cruce estricto, candidatos con QL ≥ −2 % y primer candidato por lado', () => {
  const filas = filasFoto(FX, EVS, { ahora: Date.parse('2026-12-10T07:00:00Z'), horas: 72, fdModificado: '2026-12-08T12:20:19.000Z' });
  assert.equal(filas.length, 4);   // la National League no se sigue
  const h = filas.find((f) => f.local === 'Man United' && f.lado === 'H');
  assert.equal(h.sm_evento, 'sm-1'); assert.equal(h.lay, 1.8); assert.equal(h.vl, 300); assert.equal(h.fd_edad_h, 42.66);
  assert.equal(h.ql, matched(1.8, 1.8).ql); assert.equal(h.candidato, true);       // 1,8·0,98/1,78 − 1 = −0,9 %
  assert.equal(filas.find((f) => f.local === 'Man United' && f.lado === 'A').candidato, false);   // 4,5 contra lay 4,76: −7 %
  const city = filas.find((f) => f.local === 'Man City');
  assert.equal(city.sm_evento, undefined); assert.equal(city.sin_smarkets, 'no encontrado');   // «Fulham Women» no encaja
  const P = {}; assert.equal(anotarFoto(P, filas), filas.filter((f) => f.candidato).length);
  const k = 'E0|2026-12-12|Man United|Everton';
  const primero = P[k].cand.H;
  anotarFoto(P, filas.map((f) => ({ ...f, t: 'después', ql: 0 })));
  assert.equal(P[k].cand.H, primero, 'se queda la primera foto que cumplió');
});

test('2UP: goles de ESPN → ¿fue 2 arriba?', () => {
  const det = [{ scoringPlay: true, team: { id: '1' }, clock: { value: 600, displayValue: "10'" } }, { scoringPlay: true, team: { id: '1' }, clock: { value: 1800, displayValue: "30'" } },
    { scoringPlay: true, team: { id: '2' }, clock: { value: 3000, displayValue: "50'" } }, { redCard: true, team: { id: '2' } },
    { scoringPlay: true, team: { id: '2' }, clock: { value: 4000, displayValue: "67'" } }, { scoringPlay: true, team: { id: '2' }, clock: { value: 5000, displayValue: "84'" } }];
  const g = golesEspn(det, '1');
  assert.deepEqual(g.map((x) => x.lado), ['l', 'l', 'v', 'v', 'v']);
  assert.deepEqual(dosArriba(g), { H: "30'", A: null });   // el local fue 2-0 y perdió 2-3: salta la promo
  assert.deepEqual(dosArriba(golesEspn(det.slice(0, 1), '1')), { H: null, A: null });
});

test('2UP: evento de ESPN solo si los dos nombres encajan sin dudas', () => {
  const ev = (id, h, a) => ({ id, competitions: [{ competitors: [{ homeAway: 'home', team: { displayName: h } }, { homeAway: 'away', team: { displayName: a } }] }] });
  assert.equal(eventoEspn([ev('1', 'Manchester City', 'Fulham'), ev('2', 'Manchester United', 'Everton')], 'Man United', 'Everton').id, '2');
  assert.equal(eventoEspn([ev('1', 'Manchester City', 'Fulham')], 'Man United', 'Fulham'), null);
});

test('2UP: el evaluador solo da n hasta 150 y luego ROI con z', () => {
  const P = {}, R = {};
  for (let i = 0; i < 160; i++) {
    const k = `E0|d${i}|a|b`; P[k] = { inicio: '2026-01-01T15:00:00Z', cand: { H: { b365: 2, lay: 2.02, ql: matched(2, 2.02).ql } } };
    R[k] = { estado: 'final', marcador: i % 2 ? [2, 0] : [2, 2], dos_arriba: { H: i % 4 === 0 ? "60'" : (i % 2 ? "70'" : null), A: null } };
  }
  const poco = evaluar(Object.fromEntries(Object.entries(P).slice(0, 100)), R);
  assert.deepEqual(Object.keys(poco).sort(), ['minimo', 'n', 'pendientes']); assert.equal(poco.n, 100);
  assert.match(textoEvaluacion(poco), /100 candidatos liquidados/);
  const e = evaluar(P, R);
  assert.equal(e.n, 160); assert.equal(e.dispara_no_gana, 0.25); assert.ok(e.roi_matched > 0.4 && e.z_matched > 2);
  assert.match(textoEvaluacion(e), /ROI/);
});

test('2UP: ventanas de foto (mañana y 1 h antes) y siguiente ventana', () => {
  assert.equal(ventanaActual(Date.parse('2026-12-10T07:00:00Z')).nombre, 'manana');
  assert.equal(ventanaActual(Date.parse('2026-12-10T19:00:00Z')).nombre, 'previa');     // jueves
  assert.equal(ventanaActual(Date.parse('2026-12-12T14:30:00Z')).nombre, 'previa');     // sábado
  assert.equal(ventanaActual(Date.parse('2026-12-10T12:00:00Z')), null);
  const s = siguienteVentana(Date.parse('2026-12-10T07:00:00Z'), { '2026-12-10/manana': 'x' });
  assert.deepEqual([s.dia, s.nombre], ['2026-12-10', 'previa']);
});

test('2UP: línea del resumen solo con candidatos de hoy, aparte del total y del libro', () => {
  const ahora = new Date('2026-12-12T08:00:00Z');
  const hoy = { candidatos: [{ inicio: '2026-12-12T15:00:00Z', equipo: 'Everton', local: 'Man United', visitante: 'Everton', b365: 4.5, lay: 4.6, ql: -0.0198 },
    { inicio: '2026-12-13T15:00:00Z', equipo: 'Otro', local: 'A', visitante: 'B', b365: 2, lay: 2, ql: -0.01 }] };
  const c = candidatosHoy(hoy, ahora); assert.equal(c.length, 1);
  assert.match(lineaResumen(c), /^📝 en papel \(2 goles de ventaja Bet365 \+ lay\): 1 hoy — Everton .*B365 4,50 · lay 4,60 · QL -2,0 %/);
  assert.equal(lineaResumen([]), '');
  const base = textoResumen({ fecha: 'sáb 12/12' }), con = textoResumen({ fecha: 'sáb 12/12', papel2up: c });
  assert.ok(!base.includes('📝 en papel')); assert.ok(con.includes('📝 en papel (2 goles de ventaja Bet365 + lay)'));
  assert.ok(con.includes('no hay apuestas antes del partido'), 'no cuenta como apuesta del día');
});
