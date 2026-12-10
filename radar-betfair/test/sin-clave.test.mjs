// Fuentes sin clave: ESPN (línea de apertura y actual de DraftKings) para NBA2 y Smarkets (1X2) para el valor en papel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { eventoOddsApi, lineasProveedor, numLinea, crearApiEspn } from '../src/espn.mjs';
import { parsearOdds, congelarAperturas, estadoVacio, yaMovido, ejecutar } from '../src/nba-avisos.mjs';
import { eventos1x2, mejorLibro, unoXdosProximos, clienteSm } from '../src/smarkets.mjs';
import { justoExchange, seleccionarValor, eventosSmarkets } from '../src/valor-pinnacle.mjs';
import { mensajePick } from '../src/picks-gratis.mjs';

const leer = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
const ESPN = leer('espn-nba-dk.json'), SM = leer('smarkets-1x2.json');

test('ESPN: números de línea («+5.5», «o211.5», «PK»)', () => {
  assert.equal(numLinea('+5.5'), 5.5); assert.equal(numLinea('o211.5'), 211.5); assert.equal(numLinea('u208.5'), 208.5);
  assert.equal(numLinea('PK'), 0); assert.equal(numLinea('EVEN'), 0); assert.equal(numLinea(''), null); assert.equal(numLinea(undefined), null);
});

test('ESPN: apertura y línea actual de DraftKings', () => {
  const o = ESPN.events[0].competitions[0].odds[0];
  assert.deepEqual(lineasProveedor(o), { casa: 'DraftKings', open: { total: 211.5, spread_home: 5.5 }, close: { total: 208.5, spread_home: 4.5 } });
  // solo hándicap del visitante y «PK» de apertura: se da la vuelta y el total queda vacío
  const o2 = ESPN.events[1].competitions[0].odds[0];
  assert.deepEqual(lineasProveedor(o2).open, { total: null, spread_home: 0 }); assert.equal(lineasProveedor(o2).close.spread_home, -7.5);
});

test('NBA sin clave: la apertura congelada es la real de DraftKings y «ya movido» compara con la de ahora', () => {
  const evs = ESPN.events.map(eventoOddsApi);
  assert.equal(evs[0].bookmakers[0].title, 'ESPN (DraftKings)');
  const [j] = parsearOdds(evs);
  assert.equal(j.total, 208.5); assert.equal(j.spread_home, 4.5); assert.equal(j.fuente_total, 'ESPN (DraftKings)');
  assert.deepEqual(j.apertura, { total: 211.5, spread_home: 5.5, casa: 'DraftKings' });
  const est = estadoVacio(); congelarAperturas(est, [j], '2026-12-10T07:20:00Z');
  const a = est.aperturas[j.id];
  assert.deepEqual([a.open_total, a.open_spread_home, a.fuente_total], [211.5, 5.5, 'DraftKings (apertura)']);
  // el total ha bajado 3 pts desde la apertura: para un UNDER ya se ha movido 3 a favor; para un OVER, −3
  assert.equal(yaMovido({ mercado: 'total', lado: 'UNDER', linea_ref: a.open_total }, j), 3);
  assert.equal(yaMovido({ mercado: 'total', lado: 'OVER', linea_ref: a.open_total }, j), -3);
  // sin apertura de la casa: se usa la primera vista, como antes
  const sinAp = parsearOdds([eventoOddsApi({ ...ESPN.events[0], competitions: [{ ...ESPN.events[0].competitions[0], odds: [{ details: 'NY -4.5', overUnder: 208.5 }] }] })])[0];
  const e2 = estadoVacio(); congelarAperturas(e2, [sinAp], 'x'); assert.equal(e2.aperturas[sinAp.id].open_total, 208.5);
});

test('NBA sin clave: el cierre sale de ESPN (línea actual) y en seco no se manda nada', async () => {
  const f = async () => ({ ok: true, json: async () => ESPN });
  const enviados = [];
  const ctx = { api: crearApiEspn(f, () => new Date('2026-12-10T23:45:00Z')), gratis: true, estado: estadoVacio(), ahora: new Date('2026-12-10T23:45:00Z'),
    enviar: async (t) => { enviados.push(t); return false; }, log: () => {} };
  const r = await ejecutar('cierre', ctx);
  assert.equal(r.fotos, 2);
  const c = ctx.estado.cierres['espn-401937107'];
  assert.deepEqual([c.total, c.spread_home, c.minutos_antes], [208.5, 4.5, 15]);
  assert.equal(enviados.length, 0, 'el cierre no manda mensajes');
  const p = await ejecutar('prueba', ctx); assert.equal(p.partidos, 2); assert.match(enviados[0], /ESPN, sin clave/);
});

test('Smarkets: mejor back/lay sin los precios de relleno (1 y 9999)', () => {
  assert.deepEqual(mejorLibro(SM.quotes.c1), { back: 0.51, lay: 0.49, vb: 120, vl: 87 });
  assert.deepEqual(mejorLibro({}), { back: null, lay: null, vb: 0, vl: 0 });
});

test('Smarkets: 1X2 del partido y precio justo del exchange (punto medio normalizado)', () => {
  const [e, ...resto] = eventos1x2(SM.events.events, SM.markets.markets, SM.contracts.contracts, SM.quotes);
  assert.equal(resto.length, 0, 'el partido sin mercado 1X2 se descarta');
  assert.equal(e.home_team, 'Stoke City'); assert.equal(e.away_team, 'Queens Park Rangers');
  const j = justoExchange(e);
  assert.ok(Math.abs(j.H + j.D + j.A - 1) < 1e-12);
  assert.ok(Math.abs(j.A - 0.2225 / (0.5 + 0.2875 + 0.2225)) < 1e-12);
  // libro sin lay o con hueco grande: no hay precio justo (no se inventa)
  assert.equal(justoExchange({ sm: { ...e.sm, D: { back: 0.3, lay: null } } }), null);
  assert.equal(justoExchange({ sm: { ...e.sm, D: { back: 0.35, lay: 0.25 } } }), null);
});

test('valor sin clave: contra Smarkets, etiquetado y SOLO EN PAPEL', async () => {
  const R = { events: SM.events, markets: SM.markets, contracts: SM.contracts, quotes: SM.quotes };
  const pedidas = [];
  const f = async (u) => { pedidas.push(u); const k = u.includes('/quotes/') ? 'quotes' : u.includes('/contracts/') ? 'contracts' : u.includes('/markets/') ? 'markets' : 'events';
    return { ok: true, json: async () => R[k] }; };
  const fx = { Div: 'E1', Date: '06/12/2026', Time: '15:00', HomeTeam: 'Stoke', AwayTeam: 'QPR', B365H: '1.85', B365D: '3.30', B365A: '5.00' };
  const AHORA = Date.parse('2026-12-05T08:00:00Z');
  const get = clienteSm(f, { hueco: 0, espera: async () => {} });
  const evs = await eventosSmarkets([fx], { ahora: AHORA, log: () => {}, get });
  assert.equal(evs['*'].length, 1);
  assert.ok(!pedidas.some((u) => u.includes('45491770')), 'no se piden mercados de partidos que no están en fixtures.csv');
  const [p, ...otros] = seleccionarValor([fx], evs, { ahora: AHORA, ref: 'Smarkets' });
  assert.equal(otros.length, 0);
  assert.equal(p.lado, 'A'); assert.equal(p.ref, 'Smarkets'); assert.equal(p.papel, true); assert.equal(p.cuotaPinnacle, undefined);
  assert.ok(p.valor >= 0.07); assert.equal(p.cuotaRef, +(1 / p.pJusta).toFixed(2));
  assert.match(mensajePick(p), /VALOR vs Smarkets/); assert.match(mensajePick(p), /solo en papel/);
  // un nombre que no encaja de verdad no se cruza (aunque se parezca a medias)
  assert.equal(seleccionarValor([{ ...fx, HomeTeam: 'Stockport' }], evs, { ahora: AHORA, ref: 'Smarkets' }).length, 0);
  // ligas fuera de la regla validada: no
  assert.equal(seleccionarValor([{ ...fx, Div: 'EC' }], evs, { ahora: AHORA, ref: 'Smarkets' }).length, 0);
});

test('Smarkets: ante un 429 se espera y se reintenta; un 403 no se insiste', async () => {
  let n = 0; const esperas = [];
  const f = async () => (++n === 1 ? { ok: false, status: 429 } : { ok: true, json: async () => ({ events: [] }) });
  const get = clienteSm(f, { hueco: 0, espera: async (ms) => { esperas.push(ms); } });
  assert.deepEqual(await get('/events/'), { events: [] }); assert.ok(esperas.includes(30000));
  let m = 0; const g = clienteSm(async () => { m++; return { ok: false, status: 403 }; }, { hueco: 0, espera: async () => {} });
  assert.equal(await g('/x/'), null); assert.equal(m, 1);
  const r = await unoXdosProximos({ get: clienteSm(async () => ({ ok: true, json: async () => ({ events: [] }) }), { hueco: 0, espera: async () => {} }), log: () => {} });
  assert.deepEqual(r, []);
});
