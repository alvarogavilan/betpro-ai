import test from 'node:test';
import assert from 'node:assert/strict';
import { leerCsv, justaEmpate, calcularClv } from '../src/clv.mjs';

const csv = 'Div,Date,HomeTeam,AwayTeam,PSCH,PSCD,PSCA,B365CD\nE0,05/12/2026,Arsenal,Chelsea,2.10,3.40,3.70,3.30\n';
test('justa del empate sin margen de Pinnacle', () => {
  const j = justaEmpate(leerCsv(csv)[0]);
  const s = 1 / 2.1 + 1 / 3.4 + 1 / 3.7; assert.ok(Math.abs(j.justa - 3.4 * s) < 1e-9); assert.equal(j.fuente, 'Pinnacle'); assert.equal(j.b365, 3.3);
});
test('calcula el CLV solo del empate que cuadra y una sola vez', () => {
  const r = { tipo: 'empate', cuota: 3.6, inicio: '2026-12-05T15:00:00.000Z', resolver: { div: 'E0', local: 'Arsenal', visitante: 'Chelsea' } };
  const otro = { ...r, resolver: { ...r.resolver, local: 'Spurs' } };
  const h = calcularClv([r, otro, { tipo: 'nba' }], leerCsv(csv));
  assert.equal(h.length, 1); assert.ok(r.clv > 0); assert.equal(calcularClv([r], leerCsv(csv)).length, 0);
});
