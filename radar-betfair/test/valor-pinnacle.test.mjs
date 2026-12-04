import test from 'node:test';
import assert from 'node:assert/strict';
import { justoPinnacle, seleccionarValor, ligasConPartidos, eventosPinnacle } from '../src/valor-pinnacle.mjs';
import { mensajePick, clave, liquidarPicks } from '../src/picks-gratis.mjs';
import { bloqueEmpate } from '../src/resumen.mjs';
import { deEmpate } from '../src/registro.mjs';

const ev = (home, away, H, D, A, cuando = '2026-12-06T15:00:00Z') => ({ home_team: home, away_team: away, commence_time: cuando,
  bookmakers: [{ key: 'pinnacle', markets: [{ key: 'h2h', outcomes: [{ name: home, price: H }, { name: away, price: A }, { name: 'Draw', price: D }] }] }] });
const fx = (o) => ({ Div: 'E1', Date: '06/12/2026', Time: '15:00', HomeTeam: 'Stoke', AwayTeam: 'QPR', B365H: '2.10', B365D: '3.30', B365A: '3.90', ...o });
const AHORA = Date.parse('2026-12-05T08:00:00Z');

test('precio justo de Pinnacle sin margen', () => {
  const j = justoPinnacle(ev('Stoke City', 'Queens Park Rangers', 2.0, 3.5, 4.0));
  assert.ok(Math.abs(j.H + j.D + j.A - 1) < 1e-9); assert.ok(j.H > j.D && j.D > j.A);
  assert.equal(justoPinnacle({ bookmakers: [] }), null);
});

test('valor: solo local/visitante con Bet365 ≥ 7 % sobre Pinnacle y cuota ≤ 7', () => {
  // regla: solo el lado con ≥ 7 %
  const evs = { E1: [ev('Stoke City', 'Queens Park Rangers', 2.0, 3.5, 3.2)] };   // visitante justo ≈ 3,51: Bet365 3,90 → +11 %; local 2,10 → −4 %
  const p = seleccionarValor([fx()], evs, { ahora: AHORA });
  assert.equal(p.length, 1); assert.equal(p[0].lado, 'A'); assert.equal(p[0].equipo, 'QPR');
  assert.ok(p[0].valor >= 0.07 && p[0].cuotaMinima <= 3.9 && p[0].cuotaMinima > 3.5);
  assert.equal(seleccionarValor([fx({ B365A: '9.50' })], evs, { ahora: AHORA }).length, 0, 'cuota > 7');
  assert.equal(seleccionarValor([fx()], { E1: [ev('Leeds', 'Hull', 2.0, 3.5, 3.4)] }, { ahora: AHORA }).length, 0, 'otro partido');
  assert.equal(seleccionarValor([fx()], evs, { ahora: Date.parse('2026-12-07T00:00:00Z') }).length, 0, 'ya jugado');
});

test('solo se piden ligas con partidos en 48 h', () => {
  assert.deepEqual(ligasConPartidos([fx(), fx({ Div: 'D1', Date: '20/12/2026' }), fx({ Div: 'XX' })], AHORA), ['E1']);
});

test('se para si quedan pocos créditos y no sigue con clave mala', async () => {
  const pedidas = [];
  const f = async (u) => { pedidas.push(u); return { ok: true, status: 200, headers: { get: () => '40' }, json: async () => [] }; };
  await eventosPinnacle(['E0', 'E1', 'D1'], 'x'.repeat(32), { fetchFn: f, log: () => {} });
  assert.equal(pedidas.length, 1);
  const g = async (u) => { pedidas.push(u); return { ok: false, status: 401, headers: { get: () => null } }; };
  pedidas.length = 0; await eventosPinnacle(['E0', 'E1'], 'x'.repeat(32), { fetchFn: g, log: () => {} }); assert.equal(pedidas.length, 1);
});

test('mensaje, resumen, libro y liquidación del pick de valor', () => {
  const p = { fecha: '2026-12-06', hora: '15:00', liga: 'E1', local: 'Stoke', visitante: 'QPR', lado: 'A', equipo: 'QPR', cuota: 3.9, cuotaMinima: 3.81, valor: 0.099, cuotaPinnacle: 3.55, analisis: [] };
  assert.match(mensajePick(p), /Gana <b>QPR<\/b> \(2\)/);
  assert.match(bloqueEmpate(p, 0), /Gana QPR \(2\)/);
  const r = deEmpate(p); assert.equal(r.tipo, 'valor'); assert.equal(r.resolver.lado, 'A'); assert.match(r.id, /^val-/);
  assert.notEqual(clave(p), clave({ ...p, lado: undefined }));
  const hist = [{ Date: '06/12/2026', HomeTeam: 'Stoke', AwayTeam: 'QPR', FTHG: '0', FTAG: '1', PSCH: '2.0', PSCD: '3.5', PSCA: '3.6' }];
  const { cerrados } = liquidarPicks([p], hist, '2026-12-07', 100);
  assert.equal(cerrados[0].gano, true); assert.ok(cerrados[0].clv > 0);
  assert.equal(liquidarPicks([{ ...p, lado: 'H' }], hist, '2026-12-07', 100).cerrados[0].gano, false);
});
