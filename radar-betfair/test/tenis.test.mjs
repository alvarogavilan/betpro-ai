import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScore, buildTennis } from '../src/tenis.mjs';

test('marcadores de tenis', () => {
  assert.equal(parseScore('6-4 3-6 7-6(5)').length, 3);
  assert.ok(parseScore('6-4 3-6 7-6(5)')[2].tb);
  assert.equal(parseScore('6-4 2-1 RET'), null);
  assert.equal(parseScore('W/O'), null);
});

test('perfil de jugador: victorias, 3er set, 1er set y saque', () => {
  const m = (d, w, l, score, extra = {}) => ({ tourney_date: d, winner_id: w, winner_name: w, loser_id: l, loser_name: l, score, best_of: '3', surface: 'Hard', tourney_name: 'T', _circuito: 'ATP', _nivel: 'challenger', winner_rank: '', loser_rank: '', w_svpt: '', l_svpt: '', ...extra });
  const rows = [m('20260101', 'A', 'B', '6-4 6-4'), m('20260102', 'A', 'C', '4-6 6-3 6-2'), m('20260103', 'D', 'A', '6-3 6-4'),
    m('20260104', 'A', 'E', '7-6(3) 6-1'), m('20260105', 'A', 'F', '6-2 6-2', { w_svpt: '50', w_1stIn: '30', w_1stWon: '24', w_2ndWon: '12', w_SvGms: '8', w_ace: '4', w_df: '1', w_bpFaced: '2', w_bpSaved: '2', l_svpt: '50', l_1stIn: '30', l_1stWon: '15', l_2ndWon: '8', l_SvGms: '8', l_ace: '0', l_df: '3', l_bpFaced: '6', l_bpSaved: '2' })];
  const a = buildTennis(rows, { desde: '20250101', hasta: '20261231' }).find((x) => x.nombre === 'A');
  assert.equal(a.pj, 5); assert.equal(a.g, 4);
  assert.equal(a.pctTercerSet, 20); assert.equal(a.pctGana1erSet, 60); assert.equal(a.pctTiebreak, 20);
  assert.equal(a.saque.pctJuegosGanados, 100); assert.equal(a.resto.pctJuegosRotos, 50);
  assert.equal(a.ultimos10, 'GGPGG');
});
