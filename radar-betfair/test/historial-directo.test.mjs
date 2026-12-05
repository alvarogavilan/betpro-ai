import test from 'node:test';
import assert from 'node:assert/strict';
import { fila, ampliar } from '../src/historial-directo.mjs';

test('fila: solo partidos terminados con todos los minutos de la 1ª parte', () => {
  const r = { liga: 'par.1', fecha: '2025-03-01T22:00Z', terminado: true, descanso: [1, 2], gl: 2, gv: 2, goles: [{ min: 8 }, { min: 19 }, { min: 25 }, { min: 70 }] };
  assert.deepEqual(fila(r), { liga: 'par.1', fecha: '2025-03-01', m1: [8, 19, 25], ht: 3 });
  assert.equal(fila({ ...r, terminado: false }), null);
  assert.equal(fila({ ...r, descanso: [2, 2] }), null);
  assert.equal(fila({ ...r, descanso: [0, 0], goles: [] }), null, 'sin detalle de goles con marcador 2-2: no es un 0-0');
  assert.equal(fila({ ...r, gv: 3 }), null, 'detalle incompleto');
});
test('ampliar: liga nueva con 200+ partidos entra con su desplazamiento; con menos, no', () => {
  const base = {}; for (let m = 17; m <= 26; m++) base[m] = 0.5;
  const t = { base_estado: base, ligas: { 'eng.1': { partidos: 1 } }, desplazamiento: {} };
  const filas = [];
  for (let i = 0; i < 300; i++) filas.push({ liga: 'par.1', fecha: '2025-01-01', m1: [5, 20], ht: i % 3 === 0 ? 3 : 2 });   // 33 % llega a 3+
  for (let i = 0; i < 50; i++) filas.push({ liga: 'bol.1', fecha: '2025-01-01', m1: [5, 20], ht: 3 });
  for (let i = 0; i < 20; i++) filas.push({ liga: 'mex.3', fecha: '2025-01-01', m1: [5, 20], ht: 3 });
  for (let i = 0; i < 60; i++) filas.push({ liga: 'zam.1', fecha: '2025-01-01', m1: [], ht: 0 });
  const r = ampliar(t, filas);
  assert.ok(t.ligas['par.1'] && t.desplazamiento['par.1'] < -0.3, 'Paraguay convierte menos: desplazamiento negativo');
  assert.equal(t.ligas['bol.1'].menor, true, 'liga menor (50 partidos): entra con colchón del 10 %');
  assert.ok(t.desplazamiento['bol.1'] > 0, 'muchos goles en la 1ª parte: pide menos cuota');
  assert.equal(t.ligas['mex.3'], undefined); assert.match(r['mex.3'].fuera, /30/);
  assert.equal(t.ligas['zam.1'], undefined); assert.match(r['zam.1'].fuera, /minutos de gol/);
  assert.equal(t.ligas['par.1'].por_minuto[20][0], 300);
});

test('descargar: si ESPN rechaza el rango mensual con 400, baja a semanas y luego a días', async () => {
  const { descargar } = await import('../src/historial-directo.mjs');
  const ev = { id: '1', date: '2023-01-10T20:00Z', competitions: [{ status: { type: { completed: true, state: 'post' } },
    competitors: [{ homeAway: 'home', score: '1', team: { id: 'a' } }, { homeAway: 'away', score: '0', team: { id: 'b' } }],
    details: [{ scoringPlay: true, clock: { value: 600 }, team: { id: 'a' } }] }] };
  const urls = [], logs = [];
  const f = async (u) => { urls.push(u); const q = u.match(/dates=([\d-]+)/)[1];
    if (q.includes('-')) return { ok: false, status: 400 };
    return { ok: true, json: async () => ({ events: q === '20230110' ? [ev] : [] }) }; };
  const filas = await descargar({ desde: '2023-01-01', ligas: ['par.1'], fetchFn: f, log: (x) => logs.push(x) });
  assert.equal(filas.length, 1); assert.deepEqual(filas[0].m1, [11]);
  assert.ok(logs.some((l) => /paso a días/.test(l)));
  assert.ok(urls.some((u) => /dates=20230110$/.test(u)));
});

test('catálogo de ESPN: fuera amistosos y categorías de edad; reparto en grupos', async () => {
  const { listar, grupos } = await import('../src/historial-directo.mjs');
  const items = ['nzl.1', 'eng.1', 'club.friendly', 'fifa.friendly', 'uefa.euro.u21', 'fifa.u20.world', 'fifa.world', 'usa.nwsl', 'nzl.1']
    .map((s) => ({ $ref: `http://sports.core.api.espn.com/v2/sports/soccer/leagues/${s}?lang=en&region=us` }));
  const ls = await listar(async () => ({ ok: true, json: async () => ({ items }) }));
  assert.deepEqual(ls, ['eng.1', 'fifa.world', 'nzl.1', 'usa.nwsl']);
  assert.deepEqual(grupos(['a', 'b', 'c', 'd', 'e'], 2), ['a,c,e', 'b,d']);
});
test('ampliar: guarda el nombre de ESPN y quita una liga que ya no llega al mínimo', async () => {
  const base = {}; for (let m = 17; m <= 26; m++) base[m] = 0.5;
  const t = { base_estado: base, ligas: { 'uru.1': { partidos: 999, fuente_espn: true } }, desplazamiento: { 'uru.1': -0.1 } };
  const filas = [{ liga: 'nzl.1', fecha: '2025-01-01', m1: [5, 20], ht: 3, nombre: 'New Zealand National League' }];
  for (let i = 0; i < 299; i++) filas.push({ liga: 'nzl.1', fecha: '2025-01-01', m1: [5, 20], ht: 2 + (i % 2) });
  for (let i = 0; i < 250; i++) filas.push({ liga: 'uru.1', fecha: '2025-01-01', m1: [], ht: 0 });
  ampliar(t, filas);
  assert.equal(t.ligas['nzl.1'].nombre, 'New Zealand National League');
  assert.equal(t.ligas['uru.1'], undefined); assert.equal(t.desplazamiento['uru.1'], undefined);
});
test('sondeo: una liga existe si ESPN responde con esa misma liga', async () => {
  const { sondear } = await import('../src/historial-directo.mjs');
  const f = async (u) => { const c = u.match(/soccer\/([^/]+)\/scoreboard/)[1];
    if (c === 'nzl.1') return { ok: true, json: async () => ({ leagues: [{ slug: 'nzl.1' }] }) };
    if (c === 'kor.2') return { ok: true, json: async () => ({ leagues: [{ slug: 'kor.1' }] }) };
    return { ok: false, status: 400 }; };
  assert.deepEqual(await sondear(f, ['nzl', 'kor', 'xxx'], () => {}, 0), ['nzl.1']);
});

test('fila: guarda quién marcó cada gol de la 1ª parte y las rojas de la 1ª parte', () => {
  const r = { liga: 'aut.1', fecha: '2026-12-04T18:30Z', terminado: true, descanso: [1, 2], gl: 1, gv: 4,
    goles: [{ min: 19, equipo: 'v' }, { min: 3, equipo: 'v' }, { min: 9, equipo: 'l' }, { min: 60, equipo: 'v' }, { min: 75, equipo: 'v' }],
    rojas: [{ txt: "34'", equipo: 'l' }, { txt: "80'", equipo: 'v' }] };
  assert.deepEqual(fila(r), { liga: 'aut.1', fecha: '2026-12-04', m1: [3, 9, 19], ht: 3, e1: 'vlv', r1: [[34, 'l']] });
});
