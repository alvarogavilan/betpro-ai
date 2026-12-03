import test from 'node:test';
import assert from 'node:assert/strict';
import { fila, ampliar } from '../src/historial-directo.mjs';

test('fila: solo partidos terminados con todos los minutos de la 1ª parte', () => {
  const r = { liga: 'par.1', fecha: '2025-03-01T22:00Z', terminado: true, descanso: [1, 2], goles: [{ min: 8 }, { min: 19 }, { min: 25 }, { min: 70 }] };
  assert.deepEqual(fila(r), { liga: 'par.1', fecha: '2025-03-01', m1: [8, 19, 25], ht: 3 });
  assert.equal(fila({ ...r, terminado: false }), null);
  assert.equal(fila({ ...r, descanso: [2, 2] }), null);
});
test('ampliar: liga nueva con 200+ partidos entra con su desplazamiento; con menos, no', () => {
  const base = {}; for (let m = 17; m <= 26; m++) base[m] = 0.5;
  const t = { base_estado: base, ligas: { 'eng.1': { partidos: 1 } }, desplazamiento: {} };
  const filas = [];
  for (let i = 0; i < 300; i++) filas.push({ liga: 'par.1', fecha: '2025-01-01', m1: [5, 20], ht: i % 3 === 0 ? 3 : 2 });   // 33 % llega a 3+
  for (let i = 0; i < 50; i++) filas.push({ liga: 'bol.1', fecha: '2025-01-01', m1: [5, 20], ht: 3 });
  const r = ampliar(t, filas);
  assert.ok(t.ligas['par.1'] && t.desplazamiento['par.1'] < -0.3, 'Paraguay convierte menos: desplazamiento negativo');
  assert.equal(t.ligas['bol.1'], undefined); assert.match(r['bol.1'].fuera, /200/);
  assert.equal(t.ligas['par.1'].por_minuto[20][0], 300);
});
