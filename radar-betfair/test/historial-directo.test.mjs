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
  const r = ampliar(t, filas);
  assert.ok(t.ligas['par.1'] && t.desplazamiento['par.1'] < -0.3, 'Paraguay convierte menos: desplazamiento negativo');
  assert.equal(t.ligas['bol.1'], undefined); assert.match(r['bol.1'].fuera, /200/);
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
