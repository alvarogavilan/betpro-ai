import test from 'node:test';
import assert from 'node:assert/strict';
import { lambdaFromOverUnder25, goalProbability, estimateClock } from '../src/model.mjs';
import { backAllArb, layAllArb, findArbitrage } from '../src/arbitrage.mjs';
import { captureLambdas, groupGoalMarkets, goalCandidates, classifyGoal, settle } from '../src/scan.mjs';
import { parseCsv } from '../src/ledger.mjs';
import { golesMessage, arbitrageMessage } from '../src/telegram.mjs';

const run = (id, price, size = 500, lay) => ({ selectionId: id, status: 'ACTIVE',
  ex: { availableToBack: price ? [{ price, size }] : [], availableToLay: lay ? [{ price: lay, size }] : [] } });

test('goles esperados desde Más/Menos 2.5', () => {
  const l = lambdaFromOverUnder25(1.9, 1.9);
  assert.ok(l > 2.6 && l < 2.75, `lambda ${l}`); // 50 % de Más de 2.5 ≈ 2,67 goles
  assert.equal(lambdaFromOverUnder25(null, 2), null);
});

test('probabilidad de gol: 1ª parte y partido', () => {
  const h1 = goalProbability({ lambdaPre: 3.0, scope: '1H', half: 1, minute: 10.5 });
  // 3 goles/partido, 36,5 min de 1ª parte: ~65 % (ejemplo Bregenz-Salzburg)
  assert.ok(h1.prob > 0.62 && h1.prob < 0.68, `p ${h1.prob}`);
  const ft = goalProbability({ lambdaPre: 2.7, scope: 'FT', half: 2, minute: 80 });
  assert.ok(ft.prob < 0.5);
  assert.equal(goalProbability({ lambdaPre: 2.7, scope: '1H', half: 2, minute: 60 }), null);
});

test('reloj estimado', () => {
  const k = 0;
  assert.equal(estimateClock(k, 20 * 60000, true).half, 1);
  assert.equal(estimateClock(k, 52 * 60000, false).half, 'HT');
  const c = estimateClock(k, 90 * 60000, false);
  assert.equal(c.half, 2); assert.ok(Math.abs(c.minute - 73) < 1);
});

test('arbitraje a favor de todos', () => {
  const a = backAllArb([run(1, 2.2), run(2, 3.9), run(3, 4.6)], 100, 0.05); // 1/2.2+1/3.9+1/4.6 = 0.928
  assert.ok(a.profit > 5 && a.profit < 8, `beneficio ${a.profit}`);
  assert.equal(backAllArb([run(1, 1.9), run(2, 1.9)], 100, 0.05), null);
});

test('arbitraje en contra de todos', () => {
  const a = layAllArb([run(1, null, 500, 1.8), run(2, null, 500, 1.9)], 100, 0.05); // 1/1.8+1/1.9 = 1.082
  assert.ok(a && a.profit > 0);
  assert.equal(findArbitrage({ status: 'SUSPENDED', runners: [] }, 100, 0.05, 0.005), null);
});

test('flujo de goles: prepartido -> directo -> aviso -> liquidación', () => {
  const state = { lambdas: {}, sent: {} };
  const kickoff = Date.parse('2026-11-28T15:00:00Z');
  const ev = { id: 'E1', name: 'Bregenz v Austria Salzburg' };
  const runners = [{ selectionId: 11, runnerName: 'Under 2.5 Goals' }, { selectionId: 12, runnerName: 'Over 2.5 Goals' }];
  const pre = [{ marketId: 'M25', marketType: 'OVER_UNDER_25', marketName: 'Over/Under 2.5 Goals', event: ev, competition: { name: 'Austria 2' }, marketStartTime: '2026-11-28T15:00:00Z', runners }];
  captureLambdas(pre, [{ marketId: 'M25', status: 'OPEN', inplay: false, runners: [run(11, 2.3), run(12, 1.68)] }], state, kickoff - 600000);
  assert.ok(state.lambdas.E1.lambda > 3);

  const ou = (id, code, name) => ({ marketId: id, marketType: code, marketName: name, event: ev, competition: { name: 'Austria 2' },
    marketStartTime: '2026-11-28T15:00:00Z', runners: [{ selectionId: 21, runnerName: 'Under 0.5 Goals' }, { selectionId: 22, runnerName: 'Over 0.5 Goals' }] });
  const cat = [ou('M05', 'OVER_UNDER_05', 'Over/Under 0.5 Goals'), ou('H05', 'FIRST_HALF_GOALS_05', 'First Half Goals 0.5')];
  const books = [
    { marketId: 'M05', status: 'OPEN', inplay: true, runners: [run(21, 4), run(22, 1.55)] },
    { marketId: 'H05', status: 'OPEN', inplay: true, runners: [run(21, 2.5), run(22, 1.6)] },
  ];
  const cands = goalCandidates(groupGoalMarkets(cat), books, state, kickoff + 20 * 60000, { minRemaining1H: 8, minRemainingFT: 12 });
  assert.equal(cands.length, 2);
  const ft = cands.find((c) => c.scope === 'FT');
  assert.ok(ft.prob > 0.85, `prob ${ft.prob}`);
  assert.equal(classifyGoal(ft, { minOdds: 1.5, maxOdds: 1.9, minProb: 0.75, shadowProb: 0.62, stake: 50 }), 'AVISO');
  assert.match(golesMessage({ ...ft, importe: 50 }, 'https://x/'), /LIVE GOLES/);

  const rows = [{ market_id: 'M05', selection_id: '22', importe: '50', cuota: '1.55', resultado: 'pendiente' }];
  settle(rows, [{ marketId: 'M05', status: 'CLOSED', runners: [{ selectionId: 22, status: 'WINNER' }] }], 0.05);
  assert.equal(rows[0].resultado, 'ganada');
  assert.equal(rows[0].beneficio, (50 * 0.55 * 0.95).toFixed(2));
});

test('mensaje de arbitraje distinto del de goles', () => {
  const m = arbitrageMessage({ type: 'A FAVOR DE TODOS', partido: 'A v B', liga: 'L', mercado: 'Match Odds', enDirecto: false,
    marketId: '1.2', profit: 3, pct: 0.03, legs: [{ nombre: 'A', price: 2.2, stake: 40 }] }, 'https://x/');
  assert.match(m, /ARBITRAJE/); assert.match(m, /no es un aviso de goles/); assert.doesNotMatch(m, /LIVE GOLES/);
});

test('CSV con comas y comillas', () => {
  const rows = parseCsv('a,b\n"x, y","di ""hola"""\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'di "hola"' }]);
});
