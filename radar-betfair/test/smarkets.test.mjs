import test from 'node:test';
import assert from 'node:assert/strict';
import { cuotaDe, buscarSm, over25Primera } from '../src/smarkets.mjs';

test('precio de Smarkets a cuota', () => { assert.equal(cuotaDe(5000), 2); assert.equal(cuotaDe(4762), 2.1); });
test('buscar el partido en Smarkets', () => {
  const evs = [{ id: '1', name: 'Palmeiras vs Grêmio' }, { id: '2', name: 'Lanús vs Banfield' }];
  assert.equal(buscarSm(evs, 'Palmeiras', 'Gremio')?.id, '1'); assert.equal(buscarSm(evs, 'Boca', 'River'), null);
});
test('Over 2,5 de la 1ª parte: toma la oferta más barata', async () => {
  const R = { '/events/?type=football_match&state=live&limit=200': { events: [{ id: 'e', name: 'Lanús vs Banfield' }] },
    '/events/e/markets/': { markets: [{ id: 'm', name: 'First half over/under 2.5' }] },
    '/markets/m/contracts/': { contracts: [{ id: 'u', slug: 'under' }, { id: 'o', slug: 'over' }] },
    '/markets/m/quotes/': { o: { offers: [{ price: 5000, quantity: 300000 }, { price: 4500, quantity: 120000 }] }, u: { offers: [{ price: 6000, quantity: 1 }] } } };
  const f = async (u) => ({ ok: true, json: async () => R[u.replace('https://api.smarkets.com/v3', '')] });
  const x = await over25Primera('Lanus', 'Banfield', f);
  assert.equal(x.cuota, 2.22); assert.equal(x.cuotaNeta, 2.2); assert.equal(x.importe, 12); assert.equal(x.cuotaMenos, 1.67); assert.equal(x.cuotaMenosNeta, 1.66);
});
