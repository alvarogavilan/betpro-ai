import test from 'node:test';
import assert from 'node:assert/strict';
import { lista, vale, cuenta, minima } from '../../scripts/comite/app/tenis_lista.mjs';
const ev = (o = {}) => ({ t: '2027-01-05T06:00:00Z', ev: '1', dep: 'tennis_match', inicio: '2027-01-05T10:00:00Z', comp: '/sport/tennis/wta/brisbane-international-women-singles/2027/01/05/x', merc: [{ n: 'Match winner', c: [{ n: 'Paula Badosa', back: 1.94, lay: 1.97 }, { n: 'Jasmine Paolini', back: 2.02, lay: 2.06 }] }], ...o });
const R = [['Paula Badosa', 49, 1], ['Jasmine Paolini', 3, 1]], hoy = new Date('2027-01-05T07:00:00Z');
test('sale el jugador que se retira a menudo, con cuota mínima por debajo de la justa', () => {
  const l = lista([ev()], R, hoy); assert.equal(l.length, 1); assert.equal(l[0].juega, 'Paula Badosa'); assert.ok(l[0].min < l[0].justa);
  assert.ok(cuenta(l[0].min, l[0].justa * 1.01, .02, .049, .003).cub >= .0099);
});
test('fuera los ya empezados, sin precio, desconocidos y torneos sin oferta', () => {
  assert.equal(lista([ev({ inicio: '2027-01-05T06:30:00Z' })], R, hoy).length, 0); assert.equal(lista([ev()], R.slice(0, 1), hoy).length, 0);
  for (const c of ['challenger/atp-challenger-la-paz-men-singles', 'wta-125k/wta-125k-limoges-women-singles', 'atp/brisbane-men-doubles', 'atp/brisbane-qualifying-men-singles', 'atp/next-gen-atp-finals-men-singles', 'exhibition/x']) assert.equal(vale('/sport/tennis/' + c), false, c);
  assert.equal(vale('/sport/tennis/atp/brisbane-men-singles/2027'), true); assert.equal(vale('/sport/tennis/grand-slam/australian-open-women-singles/2027'), true);
});
test('misma cuenta que la calculadora y el estudio', () => { const q = cuenta(2, 1.97, .02, .049, .003); assert.ok(Math.abs(q.cub - .0452002) < 1e-6 && Math.abs(q.sin - .0552059) < 1e-6); assert.equal(minima(1.97, .02, .049, .003, 'cub'), 1.93); });
