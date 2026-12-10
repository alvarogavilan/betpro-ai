import test from 'node:test';
import assert from 'node:assert/strict';
import { cuotaMedio, cuotaAceptable } from '../src/directo-espn.mjs';

test('tolerancia: 2,02 con mínima 2,05 es importe entero', () => {
  assert.ok(2.02 >= cuotaMedio(2.05));
});
test('tolerancia: 1,99 con mínima 2,05 es medio importe; 1,98 no', () => {
  assert.ok(1.99 >= cuotaAceptable(2.05) && 1.99 < cuotaMedio(2.05));
  assert.ok(1.98 < cuotaAceptable(2.05));
});
