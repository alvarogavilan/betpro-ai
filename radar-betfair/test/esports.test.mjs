import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/esports.mjs';

const base = E.cargarBase();
const ev = (id, a, b, pa, start, closed = false) => ({ id, title: `Counter-Strike: ${a} vs ${b} (BO3) - Torneo`, markets: [{ sportsMarketType: 'moneyline',
  outcomes: JSON.stringify([a, b]), outcomePrices: JSON.stringify([String(pa), String(1 - pa)]), gameStartTime: start, closed, umaResolutionStatus: closed ? 'resolved' : null }] });

test('esports: nombres de equipos y lectura de Polymarket', () => {
  const R = base.equipos.cs2;
  assert.equal(E.buscar(R, 'Vitality'), 'team vitality');
  assert.equal(E.buscar(R, 'FURIA Esports'), 'furia');
  assert.equal(E.buscar(R, 'Equipo inventado xyz'), null);
  const p = E.partido(ev(1, 'Vitality', 'MOUZ', 0.45, '2026-12-03 18:00:00+00'), 'cs2');
  assert.equal(p.bo, 3); assert.equal(p.inicio, Date.parse('2026-12-03T18:00:00Z')); assert.equal(p.ganador, null);
  assert.equal(E.partido(ev(2, 'A', 'B', 1, '2026-12-01 18:00:00+00', true), 'cs2').ganador, 0);
  assert.equal(E.partido({ id: 3, title: 'Will X happen?', markets: [{ outcomes: '["Yes","No"]', outcomePrices: '["0.5","0.5"]' }] }, 'cs2'), null);
});

test('esports: el Elo se actualiza con los resultados y fija la forma', () => {
  const est = {}, r0 = base.equipos.cs2['team vitality'][0];
  E.aprender(est, base, [E.partido(ev(9, 'Vitality', 'MOUZ', 1, '2026-11-30 18:00:00+00', true), 'cs2')]);
  assert.ok(est.elo.cs2['team vitality'][0] > r0);
  assert.equal(est.forma['cs2|team vitality'], 'G');
  E.aprender(est, base, [E.partido(ev(9, 'Vitality', 'MOUZ', 1, '2026-11-30 18:00:00+00', true), 'cs2')]);
  assert.equal(est.forma['cs2|team vitality'], 'G', 'no cuenta dos veces el mismo partido');
});

test('esports: pick solo con diferencia entre 5 y 25 puntos y ratings recientes', () => {
  const ahora = Date.parse('2026-12-03T08:00:00Z');
  const ps = [ev(1, 'Vitality', 'MOUZ', 0.55, '2026-12-03 18:00:00+00'), ev(2, 'Vitality', 'MOUZ', 0.67, '2026-12-03 19:00:00+00'),
    ev(3, 'Vitality', 'MOUZ', 0.30, '2026-12-03 20:00:00+00'), ev(4, 'Vitality', 'MOUZ', 0.55, '2026-12-06 20:00:00+00')].map((e) => E.partido(e, 'cs2'));
  const picks = E.seleccionar(ps, base, {}, ahora);
  assert.deepEqual(picks.map((p) => p.id), ['1']);
  const p = picks[0];
  assert.equal(p.equipo, 'Vitality'); assert.ok(p.cuotaMinima > 1 && p.cuotaMinima < 1 / p.pMercado);
  assert.ok(p.analisis.some((x) => x.startsWith('Elo: Vitality')));
  assert.deepEqual(E.seleccionar(ps, base, {}, Date.parse('2027-06-01T08:00:00Z')), [], 'sin partidos recientes no hay pick');
});
