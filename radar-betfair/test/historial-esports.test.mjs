import test from 'node:test';
import assert from 'node:assert/strict';
import { preciosClave, serieDeOperaciones } from '../src/historial-esports.mjs';

test('preciosClave: apertura, 24 h, 1 h y cierre antes del inicio; ignora lo de después', () => {
  const ini = 1_000_000;
  const h = [{ t: ini - 200000, p: 0.5 }, { t: ini - 90000, p: 0.55 }, { t: ini - 7200, p: 0.6 }, { t: ini - 600, p: 0.62 }, { t: ini + 100, p: 0.99 }];
  const c = preciosClave(h, ini);
  assert.equal(c.apertura, 0.5); assert.equal(c.p24, 0.55); assert.equal(c.p1, 0.6); assert.equal(c.cierre, 0.62); assert.equal(c.n, 4);
  assert.equal(preciosClave([{ t: ini + 5, p: 0.4 }], ini), null);
});

test('operaciones: precio del equipo 1, solo antes del inicio y con páginas', async () => {
  const pag = { 1: { data: [{ timestamp: 200000, price: '0.9', token_id: 'A' }, { timestamp: 99000, price: '0.4', token_id: 'B' }], pagination: { next_cursor: 'x' } }, 2: { data: [{ timestamp: 50000, price: '0.55', token_id: 'A' }], pagination: {} } }; let n = 0;
  const h = await serieDeOperaciones(async () => ({ ok: true, status: 200, json: async () => pag[++n] }), 'c', 'A', 100000);
  assert.equal(n, 2); assert.deepEqual(h.map((x) => [x.t, Math.round(x.p * 100)]), [[99000, 60], [50000, 55]]); assert.equal(preciosClave(h, 100000).p1, 0.55);
});
