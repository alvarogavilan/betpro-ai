import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { remates, separar, mercados1T, precio, mercadosEvento, principal } from '../../scripts/comite/primera_mitad/registro.mjs';

const ev = (Eid, Eps, a, b, g = ['0', '0']) => ({ Eid, Eps, T1: [{ Nm: a }], T2: [{ Nm: b }], Tr1: g[0], Tr2: g[1] });
const DIRECTO = { Stages: [{ Cnm: 'Cambodia', Snm: 'Premier League', CompN: 'Premier League', Events: [ev('1', "22'", 'Phnom Penh Crown', 'Visakha'), ev('2', 'HT', 'Svay Rieng', 'Nagaworld', ['1', '0']), ev('3', "60'", 'X', 'Y'), ev('4', "5'", 'A', 'B')] },
  { Cnm: 'England', Snm: 'U18 Premier League', CompN: 'U18 Premier League', Events: [ev('5', "30'", 'Chelsea U18', 'Arsenal U18')] }] };

test('primera parte: solo partidos del minuto 8 al descanso, sin juveniles', () => {
  const { vivos, descanso } = separar(DIRECTO);
  assert.deepEqual(vivos.map((x) => [x.id, x.m]), [['1', 22]]); assert.deepEqual(descanso.map((x) => [x.id, x.g]), [['2', [1, 0]]]);
});
test('remates, mercados y precio', () => {
  assert.equal(remates({ Eid: '1' }), null);
  assert.deepEqual(remates({ Stat: [{ Tnb: 2, Shon: 1, Shof: 0 }, { Tnb: 1, Shon: 2, Shof: 3, Shbl: 1, Cos: 4, Xg: 0.7 }] }), [[2, 3, 1, 4, 0.7], [1, 0, null, null, null]]);
  assert.deepEqual(mercados1T([{ id: 9, name: 'First half over/under 0.5' }, { id: 8, name: 'Over/under 0.5' }, { id: 7, name: 'First half over/under 4.5 corners' }]), { '0.5': 9 });
  assert.deepEqual(precio({ offers: [{ price: 5500, quantity: 90000 }, { price: 5000, quantity: 200000 }], bids: [{ price: 4000, quantity: 1 }] }), [2, 20, 2.5]); assert.equal(precio(undefined), null);
});
test('una vuelta entera con datos inventados guarda remates y precio del mismo partido', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-')), R = {
    '/live/soccer/0': DIRECTO, '/statistics/soccer/1': { Stat: [{ Tnb: 1, Shon: 2, Shof: 3 }, { Tnb: 2, Shon: 0, Shof: 1 }] },
    '/events/?type': { events: [{ id: 77, name: 'Phnom Penh Crown vs Visakha' }] }, '/events/77/markets': { markets: [{ id: 9, name: 'First half over/under 0.5' }] },
    '/markets/9/contracts': { contracts: [{ id: 91, market_id: 9, slug: 'over' }, { id: 92, market_id: 9, slug: 'under' }] }, '/markets/9/quotes': { 91: { offers: [{ price: 5000, quantity: 100000 }], bids: [] }, 92: { offers: [], bids: [{ price: 4800, quantity: 1 }] } } };
  const f = async (u) => { const k = Object.keys(R).find((x) => u.includes(x)); return { ok: !!k, status: k ? 200 : 404, json: async () => R[k] }; };
  await principal(dir, 0.01, { f, log: () => {}, hueco: 0 });
  const x = fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8').trim().split('\n').map((l) => JSON.parse(l))[0];
  assert.equal(x.liga, 'Cambodia: Premier League'); assert.deepEqual(x.r, [[2, 3, null, null, null], [0, 1, null, null, null]]); assert.deepEqual(x.p, [[2, 10, null], [null, 0, 2.08]]); assert.equal(x.m, 22);
});
test('los mercados de un evento se leen aunque vengan en varias páginas', async () => {
  const P = { '/events/5/markets/': { markets: [{ id: 1 }], pagination: { next_page: '?pagination_last_id=1' } }, '/events/5/markets/?pagination_last_id=1': { markets: [{ id: 2 }], pagination: {} } };
  assert.deepEqual((await mercadosEvento(async (u) => P[u], 5)).map((x) => x.id), [1, 2]); assert.equal(await mercadosEvento(async () => null, 5), null);
});
