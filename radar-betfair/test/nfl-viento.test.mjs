import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatos, picks, deNfl } from '../src/nfl-viento.mjs';

const ev = (id, home, date, extra = {}) => ({ id, date, competitions: [{ venue: { indoor: false }, odds: [{ overUnder: 44.5 }], competitors: [
  { homeAway: 'home', team: { abbreviation: home, displayName: home + ' local' } }, { homeAway: 'away', team: { abbreviation: 'XX', displayName: 'Visitante' } }], ...extra }] });
const ahora = Date.parse('2026-12-13T10:00:00Z');
test('solo estadios al aire libre, en las próximas 28 h y con total', () => {
  const c = candidatos([ev('1', 'BUF', '2026-12-13T18:00Z'), ev('2', 'DET', '2026-12-13T18:00Z'), ev('3', 'GB', '2026-12-16T18:00Z'), ev('4', 'CHI', '2026-12-13T21:00Z', { odds: [] })], ahora);
  assert.deepEqual(c.map((x) => x.id), ['1']);
});
test('pick solo si las previsiones de −2 y −1 días dan las dos 10 mph, y liquidación', async () => {
  const f = async (u) => ({ ok: true, json: async () => u.includes('espn') ? { events: [ev('1', 'BUF', '2026-12-13T18:00:00Z'), ev('5', 'MIA', '2026-12-13T18:00:00Z'), ev('6', 'CLE', '2026-12-13T18:00:00Z'), ev('7', 'KC', '2026-12-13T18:00:00Z')] }
    : { hourly: { time: ['2026-12-13T18:00'], wind_speed_10m_previous_day1: [u.includes('42.774') ? 16 : u.includes('41.506') ? 14 : 6], wind_speed_10m_previous_day2: [u.includes('42.774') ? 12 : u.includes('39.049') ? 14 : 6] } } });
  const ps = await picks(f, ahora);
  assert.deepEqual(ps.map((p) => p.abr), ['BUF']); assert.equal(ps[0].viento, 16); assert.equal(ps[0].vientoAntes, 12);
  const r = deNfl(ps[0]); assert.equal(r.tipo, 'nfl');
  const { resultado } = await import('../src/liquidador.mjs');
  const g = async () => ({ ok: true, json: async () => ({ events: [{ id: '1', date: '2026-12-13T18:00:00Z', competitions: [{ status: { type: { completed: true } }, competitors: [{ homeAway: 'home', score: '17' }, { homeAway: 'away', score: '13' }] }] }] }) });
  assert.equal((await resultado(r, g)).estado, 'ganada');
});

test('viento NFL: precio del Menos en Smarkets para la línea del aviso y las más altas', async () => {
  const { smarketsMenos, lineaSmarkets } = await import('../src/nfl-viento.mjs');
  const R = (j) => ({ ok: true, json: async () => j });
  const f = async (u) => {
    if (u.includes('/events/?')) return R({ events: [{ id: 9, name: 'Carolina Panthers at Pittsburgh Steelers' }] });
    if (u.includes('/events/9/markets/')) return R({ markets: [{ id: 1, market_type: { name: 'OVER_UNDER', param: '39.5' } }, { id: 2, market_type: { name: 'OVER_UNDER', param: '40.0' } }, { id: 3, market_type: { name: 'OVER_UNDER', param: '45.5' } }] });
    if (u.includes('/markets/1/contracts/')) return R({ contracts: [{ id: 11, slug: 'under' }, { id: 12, slug: 'over' }] });
    if (u.includes('/markets/2/contracts/')) return R({ contracts: [{ id: 21, slug: 'under' }] });
    if (u.includes('/markets/1/quotes/')) return R({ 11: { offers: [{ price: 5200, quantity: 1 }, { price: 5100, quantity: 1 }] } });
    if (u.includes('/markets/2/quotes/')) return R({ 21: { offers: [{ price: 5500, quantity: 1 }] } });
    throw new Error(u);
  };
  const sm = await smarketsMenos({ visitante: 'Carolina Panthers', local: 'Pittsburgh Steelers', total: 39.5, inicio: '2026-12-27T18:00:00Z' }, f);
  assert.deepEqual(sm.map((x) => x.linea), [39.5, 40]);
  assert.equal(sm[0].cuota, 1.96); assert.equal(sm[0].neta, 1.94);
  assert.match(lineaSmarkets(sm), /Menos de 39,5 a <b>1,94/);
  const { minBetfair, textoPick } = await import('../src/nfl-viento.mjs'); assert.equal(minBetfair(1.87), '1,92');
  const t = textoPick({ total: 39.5, visitante: 'A', local: 'B', inicio: '2026-12-27T18:00:00Z', viento: 14, cuotaMin: 1.87, importe: 2, smarkets: sm }, 1, Date.parse('2026-12-26T18:00:00Z'));
  assert.match(t, /🟡 <b>Betfair Exchange<\/b>.*Menos de 44,5<\/b> a cuota ≥ <b>1,51/); assert.match(t, /3ª <b>Menos de 39,5<\/b>.*1,87.*1,92/); assert.match(t, /🏠 <b>Bet365<\/b>/); assert.match(t, /🟣 <b>Smarkets ahora/); assert.match(t, /MAÑANA/);
  assert.deepEqual(await smarketsMenos({ visitante: 'A', local: 'B', total: 40, inicio: '2026-12-27T18:00:00Z' }, async () => { throw new Error('red'); }), []);
});

test('viento NFL: avisa hasta 28 h antes y recomienda la línea más segura que pague su mínimo', async () => {
  const { textoPick, elegir, deNfl, ESCALERA, REGLA } = await import('../src/nfl-viento.mjs');
  const t0 = Date.parse('2026-12-25T17:00:00Z'), e = (h) => [ev('9', 'BUF', new Date(t0 + h * 3600e3).toISOString())];
  assert.equal(REGLA.horas, 28); assert.equal(candidatos(e(27), t0).length, 1); assert.equal(candidatos(e(29), t0).length, 0);
  const { confirmado } = await import('../src/nfl-viento.mjs'); assert.ok(confirmado({ d2: 10, d1: 10 })); assert.ok(!confirmado({ d2: null, d1: 15 })); assert.ok(!confirmado(null));
  const p = { id: '9', total: 39.5, visitante: 'A', local: 'B', inicio: '2026-12-27T18:00:00Z', viento: 14, cuotaMin: 1.87, importe: 100 }, t = textoPick(p, 1, t0);
  assert.deepEqual(ESCALERA.map((x) => [x.puntos, x.cuotaMin]), [[5, 1.48], [3, 1.6], [0, 1.87]]);
  assert.match(t, /🎯 <b>MENOS de 44,5 puntos/); assert.match(t, /2ª <b>Menos de 42,5<\/b> a cuota ≥ <b>1,60/); assert.match(t, /Elige solo una/); assert.ok(t.length < 4096); assert.doesNotMatch(t, /prueba<|en prueba/);
  const con = (a, b) => ({ ...p, smarkets: [{ linea: 44.5, cuota: a, neta: a }, { linea: 42.5, cuota: b, neta: b }] });
  assert.equal(elegir(con(1.5, 1.6)).puntos, 5); assert.equal(elegir(con(1.45, 1.62)).puntos, 3); assert.equal(elegir(con(1.45, 1.55)).puntos, 0);
  assert.match(textoPick(con(1.45, 1.55), 1, t0), /MENOS de 39,5/);
  const r = deNfl(p); assert.equal(r.resolver.linea, 44.5); assert.equal(r.cuota, 1.48); assert.deepEqual(r.resolver.otras, [42.5, 39.5]);
});

test('viento NFL: el resultado dice también cómo acabaron las otras líneas', async () => {
  const { textoResultado } = await import('../src/liquidador.mjs');
  const r = { tipo: 'nfl', estado: 'ganada', partido: 'A @ B', seleccion: 'Menos de 44,5 puntos', marcador: '21-20', detalle: '41 puntos (línea 44.5)', importe: 100, cuota: 1.48, otras: [{ linea: 42.5, estado: 'ganada' }, { linea: 39.5, estado: 'perdida' }] };
  assert.match(textoResultado(r), /Menos de 42,5 ✅ · Menos de 39,5 ❌/);
});

test('viento NFL: si el marcador no trae la línea, se busca en la ficha de cuotas (nunca la del directo); sin ninguna, no hay aviso', async () => {
  const con = (items) => async (u) => ({ ok: true, json: async () => (u.includes('/odds') ? { items } : u.includes('espn') ? { events: [ev('1', 'BUF', '2026-12-13T18:00:00Z', { odds: [] })] }
    : { hourly: { time: ['2026-12-13T18:00'], wind_speed_10m_previous_day1: [16], wind_speed_10m_previous_day2: [12] } }) });
  const ps = await picks(con([{ provider: { name: 'DraftKings - Live Odds' }, overUnder: 30.5 }, { provider: { name: 'DraftKings' }, overUnder: 41.5 }]), ahora);
  assert.equal(ps.length, 1); assert.equal(ps[0].total, 41.5); assert.equal((await picks(con([]), ahora)).length, 0);
});

test('viento NFL: primero se envía y luego se apunta; si Telegram falla se repite en la siguiente pasada, y sin previsión queda en rojo', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), { main } = await import('../src/nfl-viento.mjs'), { leer } = await import('../src/registro.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nfl-')), antes = [process.env.REGISTRO, process.exitCode, process.env.SIN_TELEGRAM]; process.env.REGISTRO = dir; delete process.env.SIN_TELEGRAM;
  const p = () => [{ id: '77', inicio: new Date(Date.now() + 20 * 3600e3).toISOString(), local: 'B local', visitante: 'V', abr: 'BUF', total: 41.5, lat: 1, lon: 1, viento: 15, vientoAntes: 13, cuotaMin: 1.87, importe: 100 }], f0 = globalThis.fetch; globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  try {
    let n = 0; await main({ ps: p(), enviar: async () => { n++; return false; }, id: () => 1 }); assert.equal(leer(dir).length, 0); assert.equal(process.exitCode, 1); process.exitCode = 0;
    await main({ ps: p(), enviar: async () => { n++; return true; }, id: () => 9 }); assert.equal(leer(dir).length, 1); assert.equal(leer(dir)[0].msg, 9); assert.equal(process.exitCode, 0);
    const m = n; await main({ ps: p(), enviar: async () => { n++; return true; }, id: () => 9 }); assert.equal(n, m);
    await main({ ps: Object.assign([], { sinDato: 2 }), enviar: async () => true, id: () => 9 }); assert.equal(process.exitCode, 1);
  } finally { globalThis.fetch = f0; process.exitCode = antes[1] || 0; if (antes[0] == null) delete process.env.REGISTRO; else process.env.REGISTRO = antes[0]; if (antes[2] != null) process.env.SIN_TELEGRAM = antes[2]; }
  let k = 0; const f = async (u) => { if (u.includes('espn')) return { ok: true, json: async () => ({ events: [ev('1', 'BUF', '2026-12-13T18:00:00Z')] }) }; if (++k < 2) return { ok: false, status: 429 }; return { ok: true, json: async () => ({ hourly: { time: ['2026-12-13T18:00'], wind_speed_10m_previous_day1: [16], wind_speed_10m_previous_day2: [12] } }) }; };
  const a = await picks(f, ahora, [0.01]); assert.equal(a.length, 1); assert.equal(a.sinDato, undefined);
  const b = await picks(async (u) => (u.includes('espn') ? f(u) : { ok: false, status: 429 }), ahora, [0.01]); assert.equal(b.length, 0); assert.equal(b.sinDato, 1);
});
