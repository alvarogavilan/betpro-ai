import test from 'node:test';
import assert from 'node:assert/strict';
import { yaEnviadas, textoResumen } from '../src/resumen.mjs';
const base = { id: 'nfl-1-menos', tipo: 'nfl', enviado: '2026-12-23T17:16:05Z', inicio: '2026-12-25T18:00:00.000Z', partido: 'Green Bay Packers @ Chicago Bears', seleccion: 'Menos de 48,5 puntos (viento 14 mph)', cuota: 1.87, importe: 100, estado: 'pendiente' };
const hoy = new Date('2026-12-25T07:26:00Z');
test('el resumen recuerda lo ya enviado que se juega hoy y no dice que no hay apuestas', () => {
  const libro = [base, { ...base, id: 'b', inicio: '2026-12-27T14:00:00.000Z' }, { ...base, id: 'c', estado: 'ganada' }, { ...base, id: 'd', papel: true, importe: 0 }, { ...base, id: 'e', inicio: '2026-12-25T01:15:00.000Z' }];
  const previas = yaEnviadas(libro, hoy); assert.deepEqual(previas.map((x) => x.id), ['nfl-1-menos']);
  const t = textoResumen({ fecha: 'vie, 25/12', previas });
  assert.match(t, /no hay apuestas nuevas/); assert.match(t, /19:00/); assert.match(t, /Packers @ Chicago Bears/); assert.doesNotMatch(t, /ninguna tiene ventaja/);
});
test('sin nada pendiente el mensaje no cambia', () => { assert.match(textoResumen({ fecha: 'vie, 25/12' }), /ninguna tiene ventaja suficiente/); });
