import test from 'node:test';
import assert from 'node:assert/strict';
import { rachaMala, textoRacha } from '../src/registro.mjs';
const r = (estado, i, cuota = 2, importe = 10) => ({ estado, cuota, importe, liquidado: `2026-12-0${1 + Math.floor(i / 10)}T${String(i % 10).padStart(2, '0')}:00:00Z` });
test('sin alarma con pocas pérdidas', () => {
  const x = rachaMala([r('ganada', 0), r('perdida', 1), r('ganada', 2), r('perdida', 3), r('ganada', 4)]);
  assert.equal(x.alarma, false); assert.equal(x.caida, 0); assert.equal(textoRacha(x), '');
});
test('alarma con 8 fallos seguidos', () => {
  const recs = [r('ganada', 0), r('ganada', 1), ...Array.from({ length: 8 }, (_, i) => r('perdida', i + 2))];
  const x = rachaMala(recs);
  assert.equal(x.alarma, true); assert.equal(x.seguidos, 8); assert.equal(x.caida, 80); assert.equal(x.apuestas, 8);
  assert.match(textoRacha(x), /mitad/);
});
test('pendientes y nulas no cuentan', () => {
  assert.equal(rachaMala([r('pendiente', 0), r('nula', 1)]), null);
});
