import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLeagues, attachMinutes } from '../src/biblioteca-completa.mjs';

test('une ligas: la versión más específica gana y se conserva el orden', () => {
  const a = [{ liga: 'X', v: 1 }, { liga: 'Y', v: 1 }];
  const b = [{ liga: 'Y', v: 2 }, { liga: 'Z', v: 2 }];
  assert.deepEqual(mergeLeagues(a, b).map((l) => `${l.liga}${l.v}`), ['X1', 'Y2', 'Z2']);
});

test('añade datos de 1ª parte al equipo correcto y descarta muestras pequeñas', () => {
  const ligas = [{ liga: 'Escocia - Championship', equipos: [{ nombre: 'Raith Rovers', pj: 14 }, { nombre: 'Ayr United', pj: 14 }] }];
  const minutos = { ligas: [
    { liga: 'Escocia - Championship', partidosConMinutos: 42, pctGol1T: 69, equipos: [
      { nombre: 'Raith Rovers F.C.', pj: 16, pctGol1T: 69, gf1T: 0.81, gc1T: 0.38 },
      { nombre: 'Ayr United', pj: 5, pctGol1T: 100 } ] },
    { liga: 'Argentina - Primera C (fase final)', partidosConMinutos: 14, equipos: [{ nombre: 'Z', pj: 10 }] },
  ] };
  assert.equal(attachMinutes(ligas, minutos), 1);
  assert.equal(ligas[0].equipos[0].primeraParte.pctGol1T, 69);
  assert.equal(ligas[0].equipos[1].primeraParte, undefined);
  assert.equal(ligas[0].pctGol1T, 69);
  assert.equal(ligas.length, 1);
});
