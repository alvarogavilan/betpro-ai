import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as N from '../src/nba-avisos.mjs';

const fx = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
const MODELO = N.cargarModelo(), SEMILLA = N.cargarSemilla();
const ID = (n) => `e1a0c0000000000000000000000000${n}`;

// API simulada: devuelve fixtures y apunta cada llamada (para contar créditos)
function apiFalsa({ restantes = 300, odds = 'nba-odds.json' } = {}) {
  const llamadas = [];
  const api = async (ruta, params) => {
    llamadas.push({ ruta, params });
    const cuesta = ruta === '/v4/sports' ? 0 : 2; restantes -= cuesta;
    const data = ruta === '/v4/sports' ? fx('nba-sports.json') : ruta.endsWith('/odds') ? fx(typeof odds === 'function' ? odds() : odds) : fx('nba-scores.json');
    return { ok: true, status: 200, data, restantes, usados: 500 - restantes, ultimo: cuesta };
  };
  return { api, llamadas };
}
function contexto(opc = {}, ahora = '2026-11-23T07:20:00Z') {
  const { api, llamadas } = apiFalsa(opc), enviados = [], logs = [];
  const ctx = { api, estado: N.estadoVacio(), modelo: MODELO, semilla: SEMILLA, ahora: new Date(ahora),
    enviar: async (t) => { enviados.push(t); return true; }, log: (t) => logs.push(t) };
  return { ctx, llamadas, enviados, logs };
}

test('autotest: features y predicciones idénticas a Python (60 partidos de referencia)', () => {
  const ref = JSON.parse(fs.readFileSync(new URL('../src/datos/nba/referencia_autotest.json', import.meta.url), 'utf8'));
  const r = N.autotest(MODELO, SEMILLA, ref);
  assert.equal(r.n, 60);
  assert.ok(r.maxF < 1e-6, `feature ${r.peor} difiere ${r.maxF}`);
  assert.ok(r.maxP < 1e-6, `predicción difiere ${r.maxP}`);
});

test('los datos copiados pesan menos de 5 MB y el modelo tiene los 30 equipos', () => {
  const dir = new URL('../src/datos/nba/', import.meta.url);
  const total = fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(new URL(f, dir)).size, 0);
  assert.ok(total < 5 * 1024 * 1024, `${total} bytes`);
  assert.equal(Object.keys(MODELO.geo).length, 30);
});

test('nombres de equipos: The Odds API y variantes -> nombres del modelo', () => {
  for (const t of Object.keys(MODELO.geo)) assert.equal(N.equipoModelo(t), t, t);      // nombre completo tal cual
  const casos = { 'LA Clippers': 'Los Angeles Clippers', 'L.A. Lakers': 'Los Angeles Lakers', 'Philadelphia Sixers': 'Philadelphia 76ers',
    'Portland Trailblazers': 'Portland Trail Blazers', 'portland trail blazers ': 'Portland Trail Blazers', 'OKC Thunder': 'Oklahoma City Thunder',
    GSW: 'Golden State Warriors', 'Timberwolves': 'Minnesota Timberwolves', 'Trail Blazers': 'Portland Trail Blazers', 'NY Knicks': 'New York Knicks' };
  for (const [api, modelo] of Object.entries(casos)) assert.equal(N.equipoModelo(api), modelo, api);
  for (const raro of ['Team World', 'Team USA', 'Real Madrid', '', null]) assert.equal(N.equipoModelo(raro), null, String(raro));
  // todos los nombres del historial semilla son del modelo
  for (const p of SEMILLA.slice(-300)) { assert.ok(MODELO.geo[p.home_team]); assert.ok(MODELO.geo[p.away_team]); }
});

test('lectura de /odds: Pinnacle si está, si no mediana; descarta exhibiciones; hándicap del local', () => {
  const js = N.parsearOdds(fx('nba-odds.json')), por = Object.fromEntries(js.map((j) => [j.id, j]));
  assert.equal(js.length, 7);                          // Team World – Team USA fuera
  assert.deepEqual([por[ID('b1')].total, por[ID('b1')].spread_home, por[ID('b1')].fuente_total], [221.5, -4.5, 'Pinnacle']);
  assert.equal(por[ID('b2')].home_team, 'Los Angeles Clippers');
  assert.deepEqual([por[ID('b2')].total, por[ID('b2')].spread_home], [225, -3]);
  assert.match(por[ID('b2')].fuente_total, /mediana de 3 casas/);
  assert.equal(por[ID('b4')].spread_home, 1.5);
  assert.equal(por[ID('b6')].spread_home, null);       // sin hándicap publicado
  assert.equal(por[ID('b1')].date_et, '2026-11-23');   // 00:30 UTC = 19:30 ET del día anterior
});

test('lectura de /scores: solo terminados, marcadores numéricos', () => {
  const s = N.parsearScores(fx('nba-scores.json'));
  assert.equal(s.length, 6);
  const c = s.find((x) => x.id === ID('b2'));
  assert.deepEqual([c.home_team, c.home_score, c.away_score, c.date_et], ['Los Angeles Clippers', 108, 112, '2026-11-23']);
});

test('apertura: 2 créditos, congela aperturas, elige los 2 de mayor EV > 0 y manda el texto en español', async () => {
  const { ctx, llamadas, enviados } = contexto();
  const r = await N.ejecutar('apertura', ctx);
  const pagadas = llamadas.filter((l) => l.ruta !== '/v4/sports');
  assert.equal(pagadas.length, 1);
  assert.equal(pagadas[0].params.markets, 'totals,spreads');
  assert.ok(pagadas[0].params.bookmakers.split(',').length <= 10);       // ≤ 10 casas = 1 región = 2 créditos
  assert.equal(Object.keys(ctx.estado.aperturas).length, 7);             // incluye el partido de mañana
  assert.equal(r.candidatos.length, 5);                                  // solo hoy, con ambas líneas
  const positivos = r.candidatos.filter((c) => c.ev_prev > 0).sort((a, b) => b.ev_prev - a.ev_prev);
  assert.equal(r.picks.length, Math.min(2, positivos.length));
  assert.deepEqual(r.picks.map((p) => p.game.game_id), positivos.slice(0, 2).map((p) => p.game.game_id));
  assert.equal(enviados.length, r.picks.length);
  for (const t of enviados) {
    assert.match(t, /^🏀 NBA · (Más|Menos) de \d+(,5)? puntos en .+–.+ \(.+ hora España\)|^🏀 NBA · .+ [+-]?\d/);
    assert.match(t, /Entra si Bet365 ofrece .+ o mejor .+cuota ≥ 1,87/);
    assert.match(t, /Apuesta: \d+(,\d+)? €\./); assert.doesNotMatch(t, /banca/);
    assert.match(t, /Motivo: el modelo prevé/);
  }
  assert.equal(ctx.estado.picks.length, r.picks.length);
  // segunda ejecución el mismo día: no gasta créditos ni repite avisos
  const antes = llamadas.length;
  const r2 = await N.ejecutar('apertura', ctx);
  assert.ok(r2.yaHecha); assert.equal(llamadas.length, antes); assert.equal(enviados.length, r.picks.length);
});

test('la apertura congelada no cambia aunque la línea se mueva; el cierre sí se guarda', async () => {
  let f = 'nba-odds.json';
  const { ctx } = contexto({ odds: () => f });
  await N.ejecutar('apertura', ctx);
  const ap = JSON.parse(JSON.stringify(ctx.estado.aperturas));
  f = 'nba-odds-tarde.json'; ctx.ahora = new Date('2026-11-23T23:50:00Z');
  await N.ejecutar('cierre', ctx);
  assert.deepEqual(ctx.estado.aperturas, ap);
  assert.equal(ctx.estado.cierres[ID('b1')].total, 223.5);
  assert.equal(ctx.estado.cierres[ID('b1')].spread_home, -5.5);
});

test('ya movido: se descarta si la línea ya se ha movido > 1 pt a favor', () => {
  const g = (id) => ({ game_id: id });
  const cands = [{ game: g('a'), mercado: 'total', lado: 'OVER', linea_ref: 220, ev_prev: 0.10 }, { game: g('b'), mercado: 'spread', lado: 'LOCAL', linea_ref: -3, ev_prev: 0.08 },
    { game: g('c'), mercado: 'total', lado: 'UNDER', linea_ref: 230, ev_prev: 0.05 }, { game: g('d'), mercado: 'total', lado: 'UNDER', linea_ref: 230, ev_prev: -0.01 }];
  assert.deepEqual(N.seleccionarTop(cands, MODELO).map((c) => c.game.game_id), ['a', 'b']);
  assert.deepEqual(N.seleccionarTop(cands, MODELO, { a: { total: 221.5 } }).map((c) => c.game.game_id), ['b', 'c']);
  assert.deepEqual(N.seleccionarTop(cands, MODELO, { b: { spread_home: -3.5 } }).map((c) => c.game.game_id), ['a', 'b']);   // 0,5 pts: aún vale
  assert.deepEqual(N.seleccionarTop(cands.slice(3), MODELO), []);      // EV ≤ 0 nunca se envía
});

test('textos de hándicap: equipo, signo y «o mejor»', () => {
  const game = { game_id: 'x', home_team: 'Boston Celtics', away_team: 'New York Knicks', start_time_utc: '2026-11-24T00:30:00.000Z' };
  const t = N.textoPick({ game, mercado: 'spread', lado: 'VISITANTE', linea_ref: -4.5, mov_previsto: -1.2, cierre_previsto: -3.3, ev_prev: 0.03 });
  assert.match(t, /New York Knicks \+4,5 \(hándicap\) en Boston Celtics–New York Knicks \(mar 24\/11 01:30 hora España\)/);
  assert.match(t, /New York Knicks \+4,5 o mejor \(\+5 o más\)/);
  const t2 = N.textoPick({ game, mercado: 'spread', lado: 'LOCAL', linea_ref: -4.5, mov_previsto: 1.2, cierre_previsto: -5.7, ev_prev: 0.03 });
  assert.match(t2, /Boston Celtics -4,5 o mejor \(-4 o más\)/);
});

test('liquidación (ganado/perdido/nulo) y CLV', () => {
  const s = { home_score: 110, away_score: 104 };   // margen +6, total 214
  assert.equal(N.liquidar({ mercado: 'total', lado: 'OVER', linea: 213.5 }, s).estado, 'ganado');
  assert.equal(N.liquidar({ mercado: 'total', lado: 'UNDER', linea: 213.5 }, s).unidades, -1);
  assert.equal(N.liquidar({ mercado: 'total', lado: 'OVER', linea: 214 }, s).estado, 'nulo');
  assert.equal(N.liquidar({ mercado: 'spread', lado: 'LOCAL', linea: -5.5 }, s).estado, 'ganado');
  assert.equal(N.liquidar({ mercado: 'spread', lado: 'LOCAL', linea: -6.5 }, s).estado, 'perdido');
  assert.equal(N.liquidar({ mercado: 'spread', lado: 'VISITANTE', linea: -6.5 }, s).estado, 'ganado');
  assert.equal(N.liquidar({ mercado: 'spread', lado: 'VISITANTE', linea: -6 }, s).estado, 'nulo');
  assert.equal(N.liquidar({ mercado: 'total', lado: 'OVER', linea: 200 }, s).unidades, 0.87);
  assert.equal(N.clvPuntos({ mercado: 'total', lado: 'OVER', linea: 220 }, { total: 222 }), 2);
  assert.equal(N.clvPuntos({ mercado: 'spread', lado: 'LOCAL', linea: -3 }, { spread_home: -5 }), 2);
  assert.equal(N.clvPuntos({ mercado: 'spread', lado: 'VISITANTE', linea: -3 }, { spread_home: -5 }), -2);
  assert.equal(N.clvPuntos({ mercado: 'total', lado: 'OVER', linea: 220 }, null), null);
});

test('resultados: amplía el historial, liquida los avisos y manda balance con CLV', async () => {
  let f = 'nba-odds.json';
  const { ctx, enviados, llamadas } = contexto({ odds: () => f });
  const r = await N.ejecutar('apertura', ctx);
  f = 'nba-odds-tarde.json'; ctx.ahora = new Date('2026-11-23T23:50:00Z'); await N.ejecutar('cierre', ctx);
  ctx.ahora = new Date('2026-11-24T07:20:00Z');
  const n0 = enviados.length;
  const res = await N.ejecutar('resultados', ctx);
  const sc = llamadas.find((l) => l.ruta.endsWith('/scores'));
  assert.equal(sc.params.daysFrom, '3');
  assert.equal(res.nuevos, 6);
  const h = ctx.estado.historial.find((p) => p.game_id === ID('b1'));
  assert.deepEqual([h.open_total, h.close_total, h.open_spread_home, h.close_spread_home, h.season], [221.5, 223.5, -4.5, -5.5, '2026-27']);
  assert.equal(res.liquidados.length, r.picks.length);
  assert.ok(ctx.estado.picks.every((p) => ['ganado', 'perdido', 'nulo'].includes(p.estado) && Number.isFinite(p.clv)));
  const bal = enviados.slice(n0).join('\n');
  assert.match(bal, /📊 NBA · Balance/); assert.match(bal, /Acumulado: \d+-\d+/); assert.match(bal, /CLV medio/);
  // el historial nuevo se usa en los cálculos del día siguiente (descanso = 1 día -> back-to-back)
  const hist = N.historialCompleto(SEMILLA, ctx.estado);
  const g = { game_id: 'z', home_team: 'Boston Celtics', away_team: 'Utah Jazz', start_time_utc: '2026-11-25T00:30:00Z', date_et: '2026-11-24', season: '2026-27', open_total: 225, open_spread_home: -8 };
  const fe = N.calcularFeatures(g, hist, MODELO);
  assert.ok(fe.b2b_any >= 1);
  assert.ok(Object.values(fe).every(Number.isFinite));
  // repetir el mismo día no gasta créditos
  const antes = llamadas.length; const r2 = await N.ejecutar('resultados', ctx);
  assert.ok(r2.yaHecho); assert.equal(llamadas.length, antes);
});

test('partidos sin líneas en el historial (sin foto de cierre) no rompen los cálculos', () => {
  const extra = [{ game_id: 'n1', date_et: '2026-11-23', start_time_utc: '2026-11-24T00:30:00.000Z', season: '2026-27', home_team: 'Boston Celtics', away_team: 'New York Knicks',
    home_score: 118, away_score: 110, open_spread_home: -4.5, close_spread_home: null, open_total: 221.5, close_total: null }];
  const hist = N.historialCompleto(SEMILLA, { historial: extra });
  const g = { game_id: 'z', home_team: 'Boston Celtics', away_team: 'Utah Jazz', start_time_utc: '2026-11-25T00:30:00Z', date_et: '2026-11-24', season: '2026-27', open_total: 225, open_spread_home: -8 };
  const fe = N.calcularFeatures(g, hist, MODELO);
  assert.ok(Object.values(fe).every(Number.isFinite), JSON.stringify(fe));
});

test('presupuesto: con menos de 40 créditos no se gasta nada y se avisa una sola vez al día', async () => {
  const { ctx, llamadas, enviados } = contexto({ restantes: 39 });
  const r = await N.ejecutar('ambos', ctx);
  assert.equal(r.apertura.saltado, 'creditos');
  assert.ok(llamadas.every((l) => l.ruta === '/v4/sports'));
  assert.equal(enviados.length, 1);
  assert.match(enviados[0], /en pausa: quedan 39 créditos/);
});

test('prueba: una sola llamada gratis y mensaje «✅ Avisos NBA conectados · quedan N créditos»', async () => {
  const { ctx, llamadas, enviados } = contexto({ restantes: 487 });
  await N.ejecutar('prueba', ctx);
  assert.deepEqual(llamadas.map((l) => l.ruta), ['/v4/sports']);
  assert.match(enviados[0], /^✅ Avisos NBA conectados · quedan 487 créditos/);
});

test('crearApi: lee las cabeceras x-requests-* y pone la clave en la URL', async () => {
  let url = '';
  const fetchFalso = async (u) => { url = u; return { ok: true, status: 200, headers: new Map([['x-requests-remaining', '412'], ['x-requests-used', '88'], ['x-requests-last', '2']]), json: async () => [] }; };
  const r = await N.crearApi('abc123abc123abc123abc123', fetchFalso)('/v4/sports/basketball_nba/odds', { markets: 'totals,spreads' });
  assert.deepEqual([r.restantes, r.usados, r.ultimo], [412, 88, 2]);
  assert.match(url, /^https:\/\/api\.the-odds-api\.com\/v4\/sports\/basketball_nba\/odds\?apiKey=abc123abc123abc123abc123&markets=totals%2Cspreads$/);
  assert.equal(N.limpiarSecretos({ THE_ODDS_API_KEY: '  abcdef0123456789abcdef0123456789 \n' }).key, 'abcdef0123456789abcdef0123456789');
});
