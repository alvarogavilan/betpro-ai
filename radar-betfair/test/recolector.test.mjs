import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recoger, registro, cuotas } from '../src/recolector.mjs';

const futbol = { id: '701', date: '2026-12-02T20:00Z', competitions: [{ status: { type: { state: 'post', completed: true } },
  odds: [{ provider: { name: 'DraftKings' }, details: 'MUN -120', overUnder: 2.5, homeTeamOdds: { moneyLine: -120 }, awayTeamOdds: { moneyLine: 300 }, drawOdds: { moneyLine: 260 } }],
  competitors: [{ homeAway: 'home', score: '2', team: { id: '1', displayName: 'Man Utd' }, statistics: [{ name: 'shotsOnTarget', displayValue: '6' }] },
    { homeAway: 'away', score: '1', team: { id: '2', displayName: 'Fulham' } }],
  details: [{ scoringPlay: true, clock: { value: 1250, displayValue: "21'" }, team: { id: '1' } }, { scoringPlay: true, clock: { value: 2760, displayValue: "45'+2'" }, team: { id: '2' }, penaltyKick: true },
    { scoringPlay: true, clock: { value: 4000, displayValue: "67'" }, team: { id: '1' } }, { redCard: true, clock: { displayValue: "80'" }, team: { id: '2' } }] }] };
const nba = { id: '9', date: '2026-12-02T00:30Z', competitions: [{ status: { type: { completed: true } }, odds: [{ details: 'BOS -5.5', overUnder: 228.5 }],
  competitors: [{ homeAway: 'home', score: '110', team: { displayName: 'Boston Celtics' }, linescores: [{ value: 30 }, { value: 25 }] }, { homeAway: 'away', score: '100', team: { displayName: 'Miami Heat' } }] }] };
const poly = { id: 55, title: 'Counter-Strike: Vitality vs MOUZ (BO3) - IEM', markets: [{ sportsMarketType: 'moneyline', outcomes: '["Vitality","MOUZ"]', outcomePrices: '["0.6","0.4"]', gameStartTime: '2026-12-04 18:00:00+00', closed: false }] };

test('recolector: registro de fútbol con goles por minuto, descanso, rojas y cuotas', () => {
  const r = registro(futbol, 'futbol', 'eng.1');
  assert.deepEqual(r.goles.map((g) => g.min), [21, 47, 67]); assert.deepEqual(r.descanso, [1, 1]);
  assert.equal(r.rojas.length, 1); assert.equal(r.cuotas.local, 1.833); assert.equal(r.cuotas.empate, 3.6); assert.equal(r.estadisticas.l.shotsOnTarget, 6);
  assert.equal(cuotas(null), null);
});

test('recolector: guarda por mes sin duplicar y acumula precios de esports', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bib-'));
  const f = async (url) => ({ ok: true, json: async () => (url.includes('polymarket') ? (url.includes('closed=false') && url.includes('10310') ? [poly] : [])
    : url.includes('soccer/eng.1/') && url.includes('20261202') ? { events: [futbol] } : url.includes('basketball/nba/') && url.includes('20261202') ? { events: [nba] } : { events: [] }) });
  const ahora = new Date('2026-12-03T08:00:00Z');
  const a = await recoger(dir, 2, f, ahora);
  assert.equal(a.resumen.futbol, 1); assert.equal(a.resumen.nba, 1); assert.equal(a.resumen.esports, 1);
  const b = await recoger(dir, 2, f, new Date('2026-12-03T20:00:00Z'));
  assert.equal(b.resumen.futbol, 0, 'el mismo partido no se duplica');
  const fut = fs.readFileSync(path.join(dir, 'espn_futbol', '2026-12.jsonl'), 'utf8').trim().split('\n');
  assert.equal(fut.length, 1);
  const e = JSON.parse(fs.readFileSync(path.join(dir, 'polymarket_esports', '2026-12.jsonl'), 'utf8').trim());
  assert.equal(e.precios.length, 2, 'dos fotos de precio (mañana y noche)');
  // ESPN quita las cuotas cuando el partido acaba: no deben borrarse las guardadas antes
  const sinCuotas = JSON.parse(JSON.stringify(futbol)); delete sinCuotas.competitions[0].odds;
  const f2 = async (url) => ({ ok: true, json: async () => (url.includes('polymarket') ? [] : url.includes('soccer/eng.1/') && url.includes('20261202') ? { events: [sinCuotas] } : { events: [] }) });
  await recoger(dir, 2, f2, new Date('2026-12-03T21:00:00Z'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'espn_futbol', '2026-12.jsonl'), 'utf8').trim()).cuotas.local, 1.833);
});

test('recolector: guarda la línea de apertura de ESPN cuando viene', () => {
  const c = cuotas({ provider: { name: 'DraftKings' }, details: 'BOS -5.5', overUnder: 228.5, spread: -5.5,
    moneyline: { home: { open: { odds: '-200' }, close: { odds: '-250' } }, away: { open: { odds: '+170' }, close: { odds: '+205' } } },
    pointSpread: { home: { open: { line: '-4.5', odds: '-110' } } }, total: { over: { open: { line: 'o226.5', odds: '-105' } } } });
  assert.equal(c.local, 1.4); assert.deepEqual(c.apertura, { local: 1.5, visitante: 2.7, spread: -4.5, total: 226.5, cuota_spread: 1.909, cuota_mas: 1.952 });
  assert.equal(cuotas({ details: 'x' }).apertura, undefined);
});
