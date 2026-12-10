import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoLab, candidatosLab, deLaboratorio, veredictoLab, tablaLab } from '../src/laboratorio-directo.mjs';
import { saludEspecialistas } from '../src/vigilante.mjs';

test('tabla del laboratorio: cuota mínima = 1,03 × justa y baja con el minuto', () => {
  const T = tablaLab();
  const a = T.sin_mas_goles.normal['76']['1-1'], b = T.sin_mas_goles.normal['88']['1-1'];
  assert.ok(Math.abs(a.minima - 1.03 * a.justa) <= 0.011);
  assert.ok(a.minima > b.minima && b.minima > 1.05);
  assert.ok(T.ht_menos05.normal['26'].minima > T.ht_menos05.normal['30'].minima);
});

test('estados: sin más goles al final (min 76-89, 1-3 goles) y 1ª parte 0-0 (min 26-30)', () => {
  const e = estadoLab({ parte: 2, minuto: 80, gl: 1, gv: 1 });
  assert.equal(e.especialista, 'LAB_SIN_GOLES'); assert.equal(e.linea, 2.5); assert.match(e.seleccion, /Menos de 2,5/);
  assert.equal(estadoLab({ parte: 2, minuto: 80, gl: 0, gv: 2 }).cuota, estadoLab({ parte: 2, minuto: 80, gl: 2, gv: 0 }).cuota);
  assert.equal(estadoLab({ parte: 2, minuto: 75, gl: 1, gv: 0 }), null);
  assert.equal(estadoLab({ parte: 2, minuto: 80, gl: 0, gv: 0 }), null);
  assert.equal(estadoLab({ parte: 2, minuto: 80, gl: 2, gv: 2 }), null);
  const h = estadoLab({ parte: 1, minuto: 27, gl: 0, gv: 0 });
  assert.equal(h.especialista, 'LAB_HT_SIN_GOL'); assert.equal(h.mercado, 'ht');
  assert.equal(estadoLab({ parte: 1, minuto: 27, gl: 1, gv: 0 }), null);
  assert.ok(estadoLab({ parte: 2, minuto: 80, gl: 1, gv: 0 }, true).cuota >= estadoLab({ parte: 2, minuto: 80, gl: 1, gv: 0 }).cuota);
});

test('candidatos y ficha: siempre en papel, importe 0, sin repetir', () => {
  const ps = [{ id: '9', liga: 'esp.1', local: 'A', visitante: 'B', parte: 2, minuto: 84, gl: 2, gv: 1 }, { id: '8', liga: 'esp.1', local: 'C', visitante: 'D', parte: 2, minuto: 60, gl: 1, gv: 0 }];
  const c = candidatosLab(ps);
  assert.equal(c.length, 1);
  const r = deLaboratorio(c[0], new Date('2026-12-10T20:00:00Z'));
  assert.equal(r.papel, true); assert.equal(r.importe, 0); assert.equal(r.tipo, 'directo_lab'); assert.equal(r.especialista, 'LAB_SIN_GOLES');
  assert.equal(r.resolver.linea, 3.5);
  assert.equal(candidatosLab(ps, { 'lab-LAB_SIN_GOLES-9': 1 }).length, 0);
});

test('veredicto y salud del vigilante', () => {
  assert.equal(veredictoLab({ mercado: 'ft', linea: 2.5 }, [1, 1], null).estado, 'ganada');
  assert.equal(veredictoLab({ mercado: 'ft', linea: 2.5 }, [2, 1], null).estado, 'perdida');
  assert.equal(veredictoLab({ mercado: 'ht', linea: 0.5 }, null, [0, 0]).estado, 'ganada');
  assert.equal(veredictoLab({ mercado: 'ht', linea: 0.5 }, null, null), null);
  const s = saludEspecialistas([{ especialista: 'LAB_SIN_GOLES', papel: true, estado: 'ganada', cuota: 1.4 }]);
  assert.equal(s.LAB_SIN_GOLES.n, 1);
});
