import test from 'node:test';
import assert from 'node:assert/strict';
import { readStats, liveCandidates, classifyLive, settleFromFixture, sameTeam, libraryLambda, pickFixtures, liveProbability } from '../src/live.mjs';
import { parseStandings, parseResults, buildLeague } from '../src/biblioteca.mjs';
import { ritmoMessage } from '../src/telegram.mjs';

const WIKI = `Intro
{{#invoke:Sports table|main|style=WDL
|team_order=RED, WOR, MAR, HYD
|name_RED=[[Redcar Athletic F.C.|Redcar Athletic]]
|name_WOR=[[Workington A.F.C.|Workington]]
|name_MAR=[[Marine F.C.|Marine]]
|name_HYD=[[Hyde United F.C.|Hyde United]]
|win_RED=8 |draw_RED=2 |loss_RED=3 |gf_RED=30 |ga_RED=18
|win_WOR=7 |draw_WOR=3 |loss_WOR=3 |gf_WOR=26 |ga_WOR=15
|win_MAR=5 |draw_MAR=4 |loss_MAR=4 |gf_MAR=18 |ga_MAR=17
|win_HYD=2 |draw_HYD=3 |loss_HYD=8 |gf_HYD=12 |ga_HYD=31
}}
{{#invoke:Sports results|main
|team1=RED |team2=WOR |team3=MAR |team4=HYD
|name_RED=Redcar Athletic |name_WOR=Workington |name_MAR=Marine |name_HYD=Hyde United
|match_RED_WOR=2–1 |match_RED_MAR=0–0 |match_WOR_HYD=4–1 |match_MAR_HYD=3–2 |match_HYD_RED=[[x|1–3]]
}}`;

test('biblioteca: clasificación y resultados de Wikipedia', () => {
  const t = parseStandings(WIKI);
  assert.equal(t[0].equipos.length, 4);
  assert.deepEqual([t[0].equipos[0].nombre, t[0].equipos[0].pj, t[0].equipos[0].gf], ['Redcar Athletic', 13, 30]);
  const r = parseResults(WIKI);
  assert.equal(r.length, 5);
  assert.deepEqual(r.find((m) => m.local === 'Hyde United'), { local: 'Hyde United', visitante: 'Redcar Athletic', gl: 1, gv: 3 });
  const l = buildLeague('Inglaterra - Northern Premier League', '2026–27 Northern Premier League', WIKI);
  assert.equal(l.partidos, 5);
  assert.equal(l.pct00, 20);
  const red = l.equipos.find((e) => e.nombre === 'Redcar Athletic');
  assert.deepEqual(red.casa, { pj: 2, gf: 2, gc: 1 });
  assert.equal(red.pctMas25, 67); // 2-1 sí, 0-0 no, 3-1 sí
});

const lib = { ligas: [buildLeague('Inglaterra - Northern Premier League', 'x', WIKI)] };
const fx = (id, minute, short, gh, ga, home = 'Redcar Athletic FC', away = 'Workington') => ({
  fixture: { id, status: { elapsed: minute, short } }, league: { country: 'England', name: 'Non League Premier - Northern' },
  teams: { home: { name: home }, away: { name: away } }, goals: { home: gh, away: ga } });
const stats = [
  { team: { name: 'Redcar' }, statistics: [{ type: 'Total Shots', value: 3 }, { type: 'Shots on Goal', value: 1 }, { type: 'Corner Kicks', value: 1 }] },
  { team: { name: 'Workington' }, statistics: [{ type: 'Total Shots', value: 6 }, { type: 'Shots on Goal', value: 4 }, { type: 'Corner Kicks', value: 4 }] },
];
const cfg = { minProb: 0.75, minOdds: 1.5, minRemaining1H: 8, minRemainingFT: 12, defaultLeagueGoals: 2.9 };

test('nombres de equipos parecidos se reconocen', () => {
  assert.ok(sameTeam('Redcar Athletic FC', 'Redcar Athletic'));
  assert.ok(!sameTeam('Redcar Athletic', 'Workington'));
  assert.ok(libraryLambda(lib, 'Redcar Athletic FC', 'Workington AFC').lambda > 3);
});

test('estadísticas y aviso RITMO para partido sin Betfair (caso Redcar)', () => {
  const st = readStats(stats);
  assert.deepEqual(st, { shots: 9, sot: 5, corners: 5, xg: null });
  const c = liveCandidates([fx(1, 14, '1H', 0, 0)], new Map([[1, st]]), lib, [], cfg);
  const h1 = c.find((x) => x.scope === '1H');
  assert.ok(h1.prob > 0.78, `prob ${h1.prob}`);
  assert.equal(h1.base, 'biblioteca');
  assert.equal(classifyLive(h1, cfg), 'RITMO');
  assert.match(ritmoMessage(h1), /entra si paga/);
  const ft = c.find((x) => x.scope === 'FT');
  assert.equal(classifyLive(ft, cfg), null, 'gol en el partido en el min 14 pagaría muy poco: sin aviso');
});

test('con precio de Betfair, avisa solo si la cuota paga', () => {
  const st = readStats(stats);
  const prices = [{ home: 'Redcar Athletic', away: 'Workington', scope: '1H', odds: 1.55 }];
  const c = liveCandidates([fx(1, 14, '1H', 0, 0)], new Map([[1, st]]), lib, prices, cfg).find((x) => x.scope === '1H');
  assert.equal(c.base, 'Betfair');
  assert.equal(classifyLive(c, cfg), 'AVISO');
  const low = liveCandidates([fx(1, 14, '1H', 0, 0)], new Map([[1, st]]), lib, [{ ...prices[0], odds: 1.25 }], cfg).find((x) => x.scope === '1H');
  assert.equal(classifyLive(low, cfg), null);
});

test('sin ritmo no hay aviso', () => {
  const slow = { shots: 2, sot: 0, corners: 1, xg: null };
  const c = liveCandidates([fx(2, 15, '1H', 0, 0)], new Map([[2, slow]]), lib, [], cfg);
  assert.ok(c.every((x) => classifyLive(x, cfg) === null));
  assert.equal(liveProbability({ scope: '1H', minute: 50, lamBase: 1, stats: slow }), null);
});

test('elige partidos interesantes y liquida avisos', () => {
  const pick = pickFixtures([fx(1, 3, '1H', 0, 0), fx(2, 20, '1H', 1, 0), fx(3, 12, '1H', 0, 0), fx(4, 85, '2H', 0, 0)], 5);
  assert.deepEqual(pick.map((f) => f.fixture.id), [3, 2]);
  const row = { mercado: 'Gol en la 1ª parte (más de 0.5)', goles_al_avisar: '0' };
  assert.equal(settleFromFixture(row, { fixture: { status: { short: '1H' } } }), null);
  assert.equal(settleFromFixture(row, { fixture: { status: { short: 'HT' } }, score: { halftime: { home: 1, away: 0 } } }), 'ganada');
  assert.equal(settleFromFixture(row, { fixture: { status: { short: '2H' } }, score: { halftime: { home: 0, away: 0 } } }), 'perdida');
});
