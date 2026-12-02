// node --test scripts/comite/biblioteca_directo/registro_directo_borrador.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { rasgosEstadisticas, resultadoPrimeraParte, crearRegistro, anadirRegistro, anotarCuota, resolverRegistros, pendientes, planConsultas, tablaCalibracion,
  EJEMPLO_STATS, EJEMPLO_FIXTURE_HT } from './registro_directo_borrador.mjs';

const cand = (id, prob, minuto = 13) => ({ id, liga: 'X - Liga', local: 'A', visitante: 'B', prob, ligaP: 0.6, eq: 0.65, n0: 40, racha: 0.7, minuto });

test('rasgos: suma local+visitante, posesión con %, nulos a 0, xG como texto', () => {
  const r = rasgosEstadisticas(EJEMPLO_STATS);
  assert.equal(r.total.remates, 5); assert.equal(r.total.puerta, 2); assert.equal(r.total.corners, 3);
  assert.equal(r.local.posesion, 58); assert.equal(r.total.posesion, null); assert.equal(r.total.xg, 0.41);
  assert.equal(r.peligro, 3 + 3); assert.equal(r.maxRematesEquipo, 4); assert.equal(r.sinCobertura, false);
});
test('rasgos: respeta el id del local aunque la API los dé al revés', () => {
  const inv = { response: [EJEMPLO_STATS.response[1], EJEMPLO_STATS.response[0]] };
  assert.equal(rasgosEstadisticas(inv, 10).local.remates, 4);
});
test('rasgos: liga sin cobertura -> sinCobertura y remates de parciales', () => {
  assert.equal(rasgosEstadisticas({ response: [{ team: { id: 1 }, statistics: [] }, { team: { id: 2 }, statistics: [] }] }).sinCobertura, true);
  const p = rasgosEstadisticas([{ team: { id: 1 }, statistics: [{ type: 'Shots on Goal', value: 1 }, { type: 'Shots off Goal', value: 2 }] }, { team: { id: 2 }, statistics: [] }]);
  assert.equal(p.total.remates, 3);
  assert.equal(rasgosEstadisticas({ response: [] }), null);
});
test('resultado 1ª parte: descanso, gol en directo, aplazado y sin resolver', () => {
  assert.deepEqual(resultadoPrimeraParte(EJEMPLO_FIXTURE_HT), { resuelto: true, gol1T: true, ht: '1-0', minPrimerGol: 31 });
  assert.equal(resultadoPrimeraParte({ fixture: { status: { short: '2H' } }, score: { halftime: { home: 0, away: 0 } } }).gol1T, false);
  assert.equal(resultadoPrimeraParte({ fixture: { status: { short: '1H', elapsed: 30 } }, goals: { home: 0, away: 1 } }).gol1T, true);
  assert.equal(resultadoPrimeraParte({ fixture: { status: { short: 'PST' } } }).anulado, true);
  assert.equal(resultadoPrimeraParte({ fixture: { status: { short: '1H', elapsed: 20 } }, goals: { home: 0, away: 0 } }).resuelto, false);
});
test('log: un registro por partido, cuota anotada, resolución y pendientes', () => {
  let log = anadirRegistro(null, crearRegistro({ candidato: cand(999, 0.71), rasgos: rasgosEstadisticas(EJEMPLO_STATS), minuto: 13, ahora: 0 }));
  log = anadirRegistro(log, crearRegistro({ candidato: cand(999, 0.5), rasgos: null, minuto: 16, ahora: 1 }));
  assert.equal(log.registros['999'].minuto, 13);
  assert.deepEqual(pendientes(log), ['999']);
  log = anotarCuota(log, 999, 1.62);
  log = resolverRegistros(log, [EJEMPLO_FIXTURE_HT]);
  assert.deepEqual(pendientes(log), []);
  assert.equal(log.registros['999'].cuotas.bet365, 1.62);
});
test('plan de consultas: respeta la reserva y agrupa en lotes de 20', () => {
  const cs = Array.from({ length: 45 }, (_, i) => cand(i + 1, 0.7, 13));
  assert.deepEqual(planConsultas({ candidatos: cs, restantes: 30, reserva: 30 }).consultas, []);
  const p = planConsultas({ candidatos: cs, restantes: 32, reserva: 30 });
  assert.equal(p.consultas.length, 2); assert.ok(p.consultas[0].startsWith('/fixtures?ids=1-2-'));
  const s = planConsultas({ candidatos: cs, restantes: 33, reserva: 30, lotes: false });
  assert.equal(s.consultas.length, 3); assert.equal(s.consultas[0], '/fixtures/statistics?fixture=1');
  assert.equal(planConsultas({ candidatos: [cand(1, 0.7, 25)], restantes: 99 }).elegibles, 0);
});
test('calibración: tasas, IC, cuota justa y ROI con cuotas anotadas', () => {
  let log = null;
  const casos = [[1, 0.72, true, 1.6], [2, 0.72, false, 1.6], [3, 0.72, true, 1.6], [4, 0.68, false, null]];
  for (const [id, p, gol, cuota] of casos) {
    log = anadirRegistro(log, crearRegistro({ candidato: cand(id, p), rasgos: rasgosEstadisticas(EJEMPLO_STATS), minuto: 13, ahora: 0 }));
    if (cuota) log = anotarCuota(log, id, cuota);
    log = resolverRegistros(log, [{ fixture: { id, status: { short: 'HT' } }, score: { halftime: { home: gol ? 1 : 0, away: 0 } }, events: [] }]);
  }
  const t = tablaCalibracion(log);
  assert.equal(t.total.n, 4); assert.equal(t.total.aciertos, 2); assert.equal(t.total.cuotaJusta, 2);
  assert.equal(t.total.conCuota, 3); assert.equal(t.total.roi, +((0.6 + 0.6 - 1) / 3).toFixed(3));
  const tramo70 = t.porProb.find((f) => f.tramo === '70-74 %'); assert.equal(tramo70.n, 3); assert.equal(tramo70.aciertos, 2);
  assert.ok(t.aviso.includes('4 casos'));
});
