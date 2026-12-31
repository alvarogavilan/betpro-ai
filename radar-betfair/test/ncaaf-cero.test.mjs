import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { lineas, alDebil, preparar, texto, avisar } from '../src/ncaaf-cero.mjs';
import { leer } from '../src/registro.mjs';
import { resultado } from '../src/liquidador.mjs';
const o = (overUnder, spread, name = 'DraftKings') => ({ provider: { name }, overUnder, spread });
test('las dos líneas dan los puntos del débil y las «Live» no cuentan', () => {
  assert.deepEqual(lineas([o(54.5, -42.5), o(80.5, -3.5, 'DraftKings - Live Odds')]), { total: 54.5, ventaja: 42.5, favorito: 'local' });
  assert.equal(alDebil(lineas([o(48.5, 34.5)])), 7); assert.equal(lineas([o(48.5, 34.5)]).favorito, 'visitante'); assert.equal(lineas([{ provider: { name: 'x' }, overUnder: 50 }]), null); assert.equal(lineas([]), null);
});
test('línea entera: se pide el medio punto de encima y luego la escalera segura', () => { assert.deepEqual(preparar({ total: 55 }).pel.map((e) => e.linea), [48.5, 52.5, 55.5]); assert.deepEqual(preparar({ total: 54.5 }).pel.map((e) => e.linea), [47.5, 51.5, 54.5]); });
test('avisa una vez, solo si cumple, y se liquida', async () => {
  const L = fs.mkdtempSync(path.join(os.tmpdir(), 'cero-')), ahora = new Date('2026-09-12T12:00:00Z'), ev = (id, date, state = 'pre') => ({ id, date, status: { type: { state } }, competitions: [{ competitors: [{ homeAway: 'home', team: { displayName: `Local ${id}` } }, { homeAway: 'away', team: { displayName: `Visita ${id}` } }] }] });
  const ODDS = { 1: [o(54.5, -42.5)], 2: [o(54.5, -21.5)], 3: [o(54.5, -42.5)], 4: [o(54.5, -42.5)] };
  const f = async (u) => ({ ok: true, json: async () => (u.includes('/scoreboard') ? { events: [ev('1', '2026-09-12T20:00Z'), ev('2', '2026-09-12T20:00Z'), ev('3', '2026-09-12T12:30Z'), ev('4', '2026-09-12T20:00Z', 'in')] } : { items: ODDS[u.match(/events\/(\d+)/)[1]] }) });
  const M = [], op = { ahora, f, enviar: async (t) => { M.push(t); return true; }, id: () => 7, log: () => {}, sinc: () => {}, pausa: () => false };
  assert.equal(await avisar(L, op), 1); assert.equal(await avisar(L, op), 0); assert.match(M[0], /MÁS de 47,5 puntos/); assert.match(M[0], /42,5 puntos de ventaja/);
  const r = leer(L, 4000).find((x) => x.id === 'ncaaf-1-cero'); assert.equal(r.tipo, 'ncaaf'); assert.equal(r.resolver.lado, 'OVER');
  const j = { header: { competitions: [{ status: { type: { name: 'STATUS_FINAL', completed: true } }, competitors: [{ homeAway: 'home', score: '45' }, { homeAway: 'away', score: '3' }] }] } }, v = await resultado(r, async () => ({ ok: true, json: async () => j }));
  assert.equal(v.estado, 'ganada'); assert.deepEqual(v.otras.map((x) => x.estado), ['perdida', 'perdida']);
});
