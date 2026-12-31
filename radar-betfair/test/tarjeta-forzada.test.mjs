import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as T from '../src/tarjeta-forzada.mjs';
import { anotar, leer, cuenta } from '../src/registro.mjs';
import { resultado } from '../src/liquidador.mjs';

const EQ = { 1: 'Grande', 2: 'Rival', 3: 'Fácil', 4: 'Otro Grande' };
const ev = (id, f, h, a, { g = [0, 0], t = [], st = 'post', fase = '' } = {}) => ({ id, date: f, season: { slug: fase }, competitions: [{ status: { type: { state: st, completed: st === 'post' } },
  competitors: [{ homeAway: 'home', score: String(g[0]), team: { id: String(h), displayName: EQ[h] || `E${h}` } }, { homeAway: 'away', score: String(g[1]), team: { id: String(a), displayName: EQ[a] || `E${a}` } }],
  details: t.map(([min, id, eq, q]) => ({ clock: { displayValue: min }, team: { id: String(eq) }, yellowCard: q === 'A', redCard: q === 'R', athletesInvolved: [{ id: String(id), displayName: `J${id}`, position: 'CM' }] })) }] });
const E = (...a) => T.resumirEvento(ev(...a));
const C = { liga: 'esp.1', nombreLiga: 'LaLiga', evento: '9', inicio: '2027-01-02T20:00:00.000Z', local: 'Grande', visitante: 'Rival', jugador: 'Pedro', jid: '7', equipo: 'Grande', eid: '1', lleva: 4, umbral: 5, jornada: 20, grande: true, nivel: 'A', x: { dif_el: 1.5 }, ficha: { edad: 27, puesto: 'CM', amarillas: 20, minutos: 7000, ag: 0.6 },
  siguiente: { rival: 'Fácil', facil: true, casa: false, puesto: 18 }, despues: { rival: 'Otro Grande', grande: true, casa: true, puesto: 2 } };
const T0 = Date.parse(C.inicio);
/** Resumen de ESPN de mentira. K = [[tipo, jugador, otro, minuto, segundos desde el inicio]] */
const res = ({ min = 80, parte = 2, st = 'in', g = [2, 0], K = [], fuera = false, titular = true, tipo = 'STATUS_SECOND_HALF' } = {}) => ({ header: { competitions: [{ status: { displayClock: `${min}'`, period: parte, type: { state: st, completed: st === 'post', name: tipo } },
  competitors: [{ homeAway: 'home', id: '1', score: String(g[0]), team: { id: '1' } }, { homeAway: 'away', id: '2', score: String(g[1]), team: { id: '2' } }] }] },
  rosters: [{ team: { id: '1' }, roster: [{ athlete: { id: '7' }, starter: titular, subbedIn: false, subbedOut: fuera, position: { abbreviation: 'CM' }, stats: [{ name: 'foulsCommitted', value: 2 }] }] }],
  keyEvents: K.map(([q, a, b, m, s], i) => ({ id: `k${i}-${a}`, type: { text: q }, text: q, clock: { displayValue: `${m}'` }, team: { id: '1' }, wallclock: new Date(T0 + s * 1000).toISOString(), participants: [a, b].filter(Boolean).map((x) => ({ athlete: { id: String(x) } })) })) });
const est = (o) => T.estadoDe(res(o), C), dec = (o) => T.decidir(C, est(o));

test('por defecto no se manda nada: modo papel', () => { assert.equal(T.ACTIVA, false); });
test('cuenta de amarillas: la doble y la roja directa van aparte', () => {
  const X = [E('1', '2026-08-20T18:00Z', 1, 2, { t: [["10'", 7, 1, 'A']] }), E('2', '2026-08-27T18:00Z', 3, 1, { t: [["10'", 7, 1, 'A'], ["60'", 7, 1, 'R']] }), E('3', '2026-09-03T18:00Z', 1, 4, { t: [["10'", 7, 1, 'A'], ["60'", 7, 1, 'R']] }),
    E('4', '2026-09-10T18:00Z', 2, 1, { t: [["70'", 7, 1, 'R']] }), E('5', '2026-05-10T18:00Z', 2, 1, { t: [["70'", 7, 1, 'A']] }), E('6', '2026-09-20T18:00Z', 1, 3, { st: 'pre' })];
  X[1].t[1][4] = 'D';                                                                    // segunda amarilla (lo dijo el resumen)
  const { J, jugados } = T.contar(X, Date.parse('2026-08-01')), j = J.find((x) => x.id === '7'); assert.deepEqual([j.amarillas, j.dobles, j.rojas], [2, 1, 2]); assert.equal(jugados[1], 4); assert.equal(j.expulsadoEn, '4');
  assert.ok(T.esDoble({ keyEvents: [{ text: 'Second yellow card to J7 (Grande) for a bad foul.', participants: [{ athlete: { id: '7' } }] }] }, 7)); assert.ok(!T.esDoble({ keyEvents: [{ text: 'J7 is shown the red card.', participants: [{ athlete: { id: '7' } }] }] }, 7));
});
test('Europa: la previa no cuenta', () => {
  const X = [E('1', '2026-08-20T18:00Z', 1, 2, { t: [["10'", 7, 1, 'A']], fase: 'playoff-round' }), E('2', '2026-09-20T18:00Z', 1, 2, { t: [["10'", 7, 1, 'A']], fase: 'league-phase' }), E('3', '2027-02-20T18:00Z', 1, 2, { t: [["10'", 7, 1, 'A']], fase: 'knockout-round-playoffs' })];
  assert.equal(T.contar(X, 0, { copa: true }).J[0].amarillas, 2);
});
test('a una de la sanción, con el corte de jornada de Inglaterra', () => {
  const R = T.REGLAS.ligas; assert.equal(T.apercibido(4, 17, R['esp.1']), 5); assert.equal(T.apercibido(3, 17, R['esp.1']), null); assert.equal(T.apercibido(4, 19, R['eng.1']), 5); assert.equal(T.apercibido(4, 20, R['eng.1']), null); assert.equal(T.apercibido(9, 32, R['eng.1']), 10); assert.equal(T.apercibido(3, 5, R['uefa.champions']), 4); assert.equal(T.apercibido(3, 9, R['tur.1']), 4);
});
test('qué le conviene: fácil y después grande, solo A si el equipo es grande', () => {
  const R = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), 1700 - 10 * i])), p = (id, h, a) => ({ id, f: '2027-01-10T20:00:00Z', h: { id: String(h), n: `E${h}` }, a: { id: String(a), n: `E${a}` } }), q = (n) => ({ id: String(n), n: `E${n}` });
  const v = (e, a, b, x = {}) => T.valorar({ equipo: q(e), P1: p('a', e, a), P2: b && p('b', b, e), R, ...x });
  assert.equal(v(1, 15, 2).nivel, 'A'); assert.equal(v(9, 15, 2).nivel, 'B'); assert.equal(v(1, 2, 15).nivel, 'evita'); assert.equal(v(1, 15, 12).nivel, '-'); assert.equal(v(1, 8, 2).nivel, '-'); assert.equal(v(1, 15, null).nivel, '-');
  assert.equal(v(1, 15, 12, { derbis: [['E1', 'E12']] }).nivel, 'A'); assert.equal(v(1, 15, 2, { derbis: [['E15', 'E1']] }).nivel, 'evita');
  assert.equal(v(9, 15, 12, { otros: [{ f: '2027-01-13T20:00:00Z', rival: 'X', copa: 'Champions League' }] }).nivel, 'B');
});
test('derbis: cada pareja con dos nombres distintos y sin repetir', () => { const k = T.REGLAS.derbis.map((x) => [...x].sort().join('|')); assert.equal(new Set(k).size, k.length); assert.ok(T.REGLAS.derbis.every((x) => x.length === 2 && x[0] !== x[1])); });
test('probabilidad: baja con los minutos, sube con la jugada y con las tarjetas del jugador; cuota mínima = 1,05 / p', () => {
  const p = (min, x = {}, e = {}) => T.probabilidad({ min, dif: 0, ...e }, { ...C, ...x }), D = { ...C.siguiente, facil: false, grande: true };
  assert.ok(p(60) > p(70) && p(70) > p(80) && p(80) > p(85) && p(85) > p(88) && p(88) > 0); assert.ok(p(77) < p(75) && p(77) > p(80)); assert.ok(p(80) > 1.5 * p(80, { nivel: 'B', grande: false })); assert.ok(p(80, { nivel: 'evita', siguiente: D }) < p(80, { nivel: '-' }));
  assert.ok(p(80, { liga: 'tur.1' }) < p(80) && p(80, { liga: 'tur.1' }) > p(80, { nivel: '-' })); assert.ok(p(80, { ficha: { ...C.ficha, amarillas: 35 } }) > p(80)); assert.ok(p(80, {}, { dif: 3 }) < p(80)); assert.ok(p(80) > 0.05 && p(80) < 0.25, String(p(80)));
  assert.equal(T.cuotaMinima(0.1), 10.5); assert.equal(T.cuotaMinima(0.105), 10);
});
test('mismo resultado que el modelo de Python', () => {
  const X = JSON.parse(fs.readFileSync(new URL('./fixtures/tarjeta-forzada-ejemplo.json', import.meta.url), 'utf8')), liga = Object.fromEntries(Object.entries(T.REGLAS.modelo.ligas).map(([a, b]) => [b, a])), ESP = { POR: 'G', CEN: 'CD', LAT: 'LB', MCD: 'DM', MC: 'CM', EXT: 'LW', DEL: 'F' }; assert.ok(X.length >= 6);
  for (const e of X) {
    const min = 1e4, { tasa, ag, casa, ta, tr, ra, rr, camb, sup, supm, ...x } = e.x, am = (Math.exp(tasa) / 90) * (min + 900) - 900 * T.MODELO.amarillas_por_minuto_posicion[e.pos], jug = e.top && e.fa && e.desp_gr;
    const c = { liga: liga[e.liga], lleva: e.lleva, jornada: e.jornada, grande: e.top, nivel: jug ? 'A' : e.fa && e.desp_gr ? 'B' : '-', siguiente: e.sin_sig ? null : { grande: e.sig_gr }, x, ficha: { edad: e.edad, puesto: ESP[e.pos], amarillas: am, minutos: min, ag } };
    const p = T.probabilidad({ min: e.minuto, dif: e.gd, casa, tarjetasEquipo: ta, tarjetasRival: tr, rojasEquipo: ra, rojasRival: rr, cambios: camb, suplente: sup, entro: e.minuto - 30 * supm }, c); assert.ok(Math.abs(p - e.p) < 2e-4, `${e.minuto} ${p} ${e.p}`);
  }
});
test('puestos de ESPN y ficha del jugador', async () => {
  assert.deepEqual(['G', 'CD-L', 'RB', 'DM', 'CM-R', 'AM-L', 'LM', 'F', 'CF-R', 'SUB'].map(T.puestoDe), ['POR', 'CEN', 'LAT', 'MCD', 'MC', 'EXT', 'EXT', 'DEL', 'DEL', null]); let n = 0;
  const f = async (u) => { n++; if (/seasons\/2024\/types/.test(u)) return { ok: false, status: 404 }; return { ok: true, status: 200, json: async () => (/statistics$/.test(u) ? { splits: { categories: [{ stats: [{ name: 'yellowCards', value: 4 }, { name: 'minutes', value: 1000 }, { name: 'starts', value: 12 }, { name: 'subOuts', value: 5 }] }] } } : { age: 30, position: { abbreviation: 'D' } }) }; }, K = {};
  assert.deepEqual(await T.fichaJugador('esp.1', 2026, '7', K, f), { edad: 30, puesto: 'D', amarillas: 8, minutos: 2000, ag: 0.586, oficiales: 4 }); const m = n; await T.fichaJugador('esp.1', 2026, '7', K, f); assert.equal(n - m, 1);
});
test('no se avisa si no está en el campo, ya tiene tarjeta, acabó, es pronto, tarde o prórroga', () => {
  assert.ok(dec({}).cuota > 1); assert.match(dec({ min: 70 }).no, /pronto/); assert.ok(dec({ min: 89 }).ya); assert.ok(dec({ st: 'post' }).ya); assert.ok(dec({ parte: 3, min: 95 }).ya); assert.match(dec({ titular: false }).no, /campo/); assert.equal(dec({ titular: false }).ya, undefined);
  assert.ok(dec({ fuera: true }).ya); assert.match(dec({ K: [['Substitution', 8, 7, 70, 5000]] }).no, /cambiado/); assert.match(dec({ K: [['Yellow Card', 7, null, 30, 1800]] }).no, /ya tiene/); assert.ok(dec({ K: [['Yellow Card', 9, null, 30, 1800], ['Substitution', 7, 8, 46, 3700]], titular: false }).cuota);
});
test('estado: marcador visto desde su equipo y faltas', () => { const e = est({ g: [0, 1] }); assert.deepEqual([e.dif, e.casa, e.faltas, e.min], [-1, true, 2, 80]); assert.equal(T.estadoDe(res({ g: [0, 1] }), { ...C, eid: '2' }).dif, 1); });
test('el aviso cabe en la pantalla y lleva lo necesario', () => {
  const e = est({}), d = T.decidir(C, e), t = T.textoAviso(C, e, d).replace(/<[^>]+>/g, ''); for (const x of ['PEDRO', 'Grande', 'min 80', '2-0', 'Bet365', 'Betfair', 'EN PAPEL', 'lleva 4 amarillas', 'Fácil', 'Otro Grande']) assert.ok(t.includes(x), x); assert.ok(t.length < 700, String(t.length)); assert.ok(t.includes(d.cuota.toFixed(2).replace('.', ',')));
  const a = T.textoAviso(C, e, d, { activa: true, num: 3, importe: 50 }); assert.ok(!/PAPEL/.test(a) && /nº 3/.test(a) && /50 €/.test(a));
});
test('liquidar: gana, pierde y nula si no daba tiempo', () => {
  const R = { jugador: '7', minuto: 80 }, env = new Date(T0 + 5700e3).toISOString(), v = (K, x = {}) => T.veredicto(res({ st: 'post', min: 90, K, ...x }), R, env)?.estado;
  assert.equal(v([['Yellow Card', 7, null, 86, 6100]]), 'ganada'); assert.equal(v([['Red Card', 7, null, 86, 6100]]), 'ganada'); assert.equal(v([]), 'perdida'); assert.equal(v([['Substitution', 8, 7, 85, 6000]]), 'perdida');
  assert.equal(v([['Yellow Card', 7, null, 80, 5720]]), 'nula'); assert.equal(v([['Yellow Card', 7, null, 79, 5650]]), 'nula'); assert.equal(v([['Substitution', 8, 7, 80, 5710]]), 'nula'); assert.equal(v([], { st: 'in' }), undefined); assert.equal(v([], { tipo: 'STATUS_ABANDONED' }), 'nula');
});
test('partido entero simulado: un aviso en papel, sin Telegram, y se liquida solo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarj-')), libro = path.join(dir, 'libro'); let t = T0 + 30 * 60e3, enviados = 0, mal = 0, consultas = 0;
  const f = async (u) => { if (/scoreboard/.test(u)) return { ok: true, status: 200, json: async () => ({ events: [] }) }; assert.match(u, /esp\.1\/summary\?event=9/); consultas++; if (consultas === 5) { mal++; return { ok: false, status: 429 }; } const s = (t - T0) / 1000, min = s < 2700 ? s / 60 : s < 3600 ? 45 : (s - 900) / 60, K = [['Yellow Card', 9, null, 50, 3900], ['Yellow Card', 7, null, 87, 6120]].filter((k) => k[4] < s - 20);
    return { ok: true, status: 200, json: async () => res({ min: Math.floor(Math.min(min, 90)), parte: s < 3600 ? 1 : 2, st: s > 6700 ? 'post' : 'in', K }) }; };
  const r = await T.directo(dir, libro, { f, log: () => {}, minutos: 300, enviar: async () => { enviados++; return true; }, sinc: () => {}, reloj: () => t, espera: async (ms) => { t += ms; }, L: { apercibidos: [C, { ...C, jid: '8', nivel: 'B' }, { ...C, jid: '5', sancionado: true }] } });
  assert.equal(enviados, 0); assert.equal(mal, 1); assert.equal(r.avisos, 1); const p = leer(libro); assert.equal(p.length, 1); assert.equal(p[0].papel, true); assert.equal(p[0].importe, 0); assert.equal(p[0].resolver.minuto, 78); assert.equal(cuenta(p[0]), false);
  t = T0 + 7200e3; assert.equal(await T.liquidar(libro, { f, log: () => {}, ahora: new Date(t) }), 1); assert.equal(leer(libro)[0].estado, 'ganada');
  await T.directo(dir, libro, { f, log: () => {}, minutos: 1, sinc: () => {}, reloj: () => t, espera: async (ms) => { t += ms; }, L: { apercibidos: [C] } }); assert.equal(leer(libro).length, 1);   // no se repite
});
test('activo: se manda una vez, con número, y si Telegram falla se reintenta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarj-')), libro = path.join(dir, 'libro'); let t = T0 + 95 * 60e3, n = 0; const f = async () => ({ ok: true, status: 200, json: async () => res({ min: 80 }) }); process.env.QUITAR_PAUSA_MANUAL = '1';
  await T.directo(dir, libro, { f, log: () => {}, activa: true, minutos: 40, enviar: async (x) => { n++; assert.ok(!/PAPEL/.test(x)); return n > 1; }, sinc: () => {}, reloj: () => t, espera: async (ms) => { t += ms; }, L: { apercibidos: [C] } });
  assert.equal(n, 2); const p = leer(libro); assert.equal(p.length, 1); assert.ok(p[0].num >= 1 && !p[0].papel); assert.equal(cuenta(p[0]), false);                // sin cuota confirmada no suma en el balance
});
test('última mirada al marcador: si ya sale la tarjeta, no se avisa', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarj-')), libro = path.join(dir, 'libro'); let t = T0 + 95 * 60e3; const f = async (u) => ({ ok: true, status: 200, json: async () => (/scoreboard/.test(u) ? { events: [ev('9', C.inicio, 1, 2, { st: 'in', t: [["80'", 7, 1, 'A']] })] } : res({ min: 80 })) });
  const r = await T.directo(dir, libro, { f, log: () => {}, minutos: 100, sinc: () => {}, reloj: () => t, espera: async (ms) => { t += ms; }, L: { apercibidos: [C] } }); assert.equal(r.avisos, 0); assert.equal(leer(libro).length, 0);
});
test('pendientes: solo los que están por jugarse o en juego', () => { const L = { apercibidos: [C, { ...C, jid: '8' }, { ...C, evento: '10', nivel: 'B' }] }, h = 3600e3; assert.equal(T.pendientes(L, T0 - 2 * h), 1); assert.equal(T.pendientes(L, T0 + h), 1); assert.equal(T.pendientes(L, T0 + 2 * h), 0); assert.equal(T.pendientes(L, T0 - 9 * h), 0); });
test('el liquidador general también lo sabe', async () => {
  const r = { tipo: 'tarjeta', enviado: new Date(T0 + 5700e3).toISOString(), inicio: C.inicio, resolver: { liga: 'esp.1', evento: '9', jugador: '7', minuto: 80 } };
  assert.equal((await resultado(r, async () => ({ ok: true, status: 200, json: async () => res({ st: 'post', K: [['Yellow Card', 7, null, 88, 6300]] }) }))).estado, 'ganada');
});
test('lista: descarga, caché de los meses cerrados y apercibidos', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarj-')), ahora = Date.parse('2026-10-20T10:00:00Z'), url = []; const reglas = { ligas: { 'esp.1': { nombre: 'LaLiga', umbral: [2] } }, derbis: [['Grande', 'Otro Grande']] };
  const M = { 202609: [ev('1', '2026-09-20T18:00Z', 1, 3, { g: [5, 0], t: [["10'", 7, 1, 'A']] })], 202610: [ev('2', '2026-10-21T18:00Z', 1, 2, { st: 'pre' }), ev('3', '2026-10-28T18:00Z', 3, 1, { st: 'pre' })], 202611: [ev('4', '2026-11-04T18:00Z', 1, 4, { st: 'pre' })] };
  const f = async (u) => { url.push(u); if (/sports\.core/.test(u)) return { ok: true, status: 200, json: async () => ({}) }; const m = u.match(/dates=(\d+)/)?.[1]; return { ok: true, status: 200, json: async () => (m ? { events: M[m] || [] } : { leagues: [{ season: { startDate: '2026-08-01T04:00Z', endDate: '2027-06-01T04:00Z' } }] }) }; };
  const L = await T.lista(dir, { ahora, f, log: () => {}, reglas }); assert.equal(L.apercibidos.length, 1); const a = L.apercibidos[0]; assert.deepEqual([a.jugador, a.evento, a.siguiente.rival, a.despues.rival, a.despues.derbi, a.umbral], ['J7', '2', 'Fácil', 'Otro Grande', true, 2]);
  const n = url.length; await T.lista(dir, { ahora, f, log: () => {}, reglas }); assert.ok(url.length - n <= 6, `${url.length - n}`); assert.match(fs.readFileSync(path.join(dir, 'lista.md'), 'utf8'), /J7/);
});
