import test from 'node:test';
import assert from 'node:assert/strict';
import { precioConfirmado, cuenta, entradaDirecto, libroApp } from '../src/registro.mjs';
import { textoDia, textoResultado } from '../src/liquidador.mjs';

const r = (id, extra = {}) => ({ id, tipo: 'directo', estado: 'ganada', enviado: '2026-12-22T12:00:00Z', inicio: '2026-12-22T12:00:00Z', partido: id, seleccion: 'Más', cuota: 2, importe: 50, marcador: '2-1', ...extra });

test('el directo solo suma si el mercado pagaba la cuota de entrada o el usuario apuntó la suya', () => {
  assert.equal(entradaDirecto(2), 1.97);
  assert.equal(precioConfirmado(r('a')), false); assert.equal(precioConfirmado(r('b', { smarkets: { cuota: 1.6 } })), false);
  assert.equal(precioConfirmado(r('c', { smarkets: { cuota: 1.97 } })), true); assert.equal(precioConfirmado(r('d', { cuotaTomada: 2.1 })), true);
  assert.equal(precioConfirmado(r('e', { tipo: 'nfl' })), true); assert.equal(cuenta(r('f', { tipo: 'nfl', papel: true })), false);
});

test('el resumen y el resultado no suman euros sin precio confirmado', () => {
  const xs = [r('SinPrecio'), r('ConPrecio', { smarkets: { cuota: 2.05 } })];
  const t = textoDia('2026-12-22', xs, xs, xs);
  assert.match(t, /Hoy:<\/b> 1 ganadas/); assert.match(t, /sobre 50 € apostados/); assert.match(t, /no suma/);
  assert.match(textoResultado(xs[0]), /no suma en el balance/); assert.doesNotMatch(textoResultado(xs[1]), /no suma/);
  assert.deepEqual(libroApp(xs).map((p) => p.sp || 0).sort(), [0, 1]);
});
