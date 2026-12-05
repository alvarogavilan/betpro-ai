import test from 'node:test';
import assert from 'node:assert/strict';
import { resultado, csvFilas, claveTenis } from '../src/liquidador.mjs';
import { deTenis } from '../src/registro.mjs';
import { bloqueTenis, elegirMejores } from '../src/resumen.mjs';

const pick = { tipo: 'tenis', id: 'ev1', torneo: 'ATP Brisbane', inicio: '2027-01-05T03:00:00Z', jugador: 'Rafael Jodar', rival: 'Novak Djokovic',
  cuotaMinima: 3.04, p: 0.3495, pPinnacle: 0.3333, cuotaPinnacle: 3, valor: 0.0486, superficie: 'Hard', elo: -191, partidos: 131, rank: 10, rankRival: 11 };
const CSV = 'tourney_id,tourney_name,surface,tourney_date,winner_name,loser_name,score\n' +
  '2027-1,"Brisbane, AUS",Hard,20270101,Rafael Jodar,Novak Djokovic,6-4 6-4\n2027-1,Brisbane,Hard,20270101,Carlos Alcaraz,Jannik Sinner,6-2 RET\n';
const fetchFn = async (u) => ({ ok: u.endsWith('2027.csv'), text: async () => CSV });

test('tenis: CSV con comillas y claves de jugador', () => {
  assert.equal(csvFilas(CSV)[0].tourney_name, 'Brisbane, AUS');
  assert.equal(claveTenis('Félix Auger-Aliassime'), 'augeraliassime_f');
});
test('tenis: libro, bloque del resumen y selección', () => {
  const r = deTenis(pick, 10000, new Date('2027-01-04T07:00:00Z'));
  assert.equal(r.tipo, 'tenis'); assert.equal(r.seleccion, 'Gana Rafael Jodar'); assert.equal(r.cuota, 3.04); assert.ok(r.importe > 0);
  assert.match(bloqueTenis(pick, 0, 10000), /Gana Rafael Jodar.*cuota ≥ <b>3,04/s);
  assert.equal(elegirMejores([], [], 99, 10000, [], [pick]).tenis.length, 1);
});
test('tenis: liquidación con TML (ganada, perdida y nula si hay retirada)', async () => {
  const base = deTenis(pick, 10000, new Date('2027-01-04T07:00:00Z'));
  assert.equal((await resultado(base, fetchFn)).estado, 'ganada');
  const otro = deTenis({ ...pick, jugador: 'Novak Djokovic', rival: 'Rafael Jodar' }, 10000);
  assert.equal((await resultado(otro, fetchFn)).estado, 'perdida');
  const ret = deTenis({ ...pick, jugador: 'Jannik Sinner', rival: 'Carlos Alcaraz' }, 10000);
  assert.equal((await resultado(ret, fetchFn)).estado, 'nula');
});
