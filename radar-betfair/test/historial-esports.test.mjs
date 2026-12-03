import test from 'node:test';
import assert from 'node:assert/strict';
import { preciosClave } from '../src/historial-esports.mjs';

test('preciosClave: apertura, 24 h, 1 h y cierre antes del inicio; ignora lo de después', () => {
  const ini = 1_000_000;
  const h = [{ t: ini - 200000, p: 0.5 }, { t: ini - 90000, p: 0.55 }, { t: ini - 7200, p: 0.6 }, { t: ini - 600, p: 0.62 }, { t: ini + 100, p: 0.99 }];
  const c = preciosClave(h, ini);
  assert.equal(c.apertura, 0.5); assert.equal(c.p24, 0.55); assert.equal(c.p1, 0.6); assert.equal(c.cierre, 0.62); assert.equal(c.n, 4);
  assert.equal(preciosClave([{ t: ini + 5, p: 0.4 }], ini), null);
});
