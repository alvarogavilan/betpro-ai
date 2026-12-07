import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatos, picks, deNfl } from '../src/nfl-viento.mjs';

const ev = (id, home, date, extra = {}) => ({ id, date, competitions: [{ venue: { indoor: false }, odds: [{ overUnder: 44.5 }], competitors: [
  { homeAway: 'home', team: { abbreviation: home, displayName: home + ' local' } }, { homeAway: 'away', team: { abbreviation: 'XX', displayName: 'Visitante' } }], ...extra }] });
const ahora = Date.parse('2026-12-13T10:00:00Z');
test('solo estadios al aire libre, en las próximas 30 h y con total', () => {
  const c = candidatos([ev('1', 'BUF', '2026-12-13T18:00Z'), ev('2', 'DET', '2026-12-13T18:00Z'), ev('3', 'GB', '2026-12-16T18:00Z'), ev('4', 'CHI', '2026-12-13T21:00Z', { odds: [] })], ahora);
  assert.deepEqual(c.map((x) => x.id), ['1']);
});
test('pick cuando el viento previsto llega a 10 mph y liquidación', async () => {
  const f = async (u) => ({ ok: true, json: async () => u.includes('espn') ? { events: [ev('1', 'BUF', '2026-12-13T18:00:00Z'), ev('5', 'MIA', '2026-12-13T18:00:00Z')] }
    : { hourly: { time: ['2026-12-13T18:00'], wind_speed_10m: [u.includes('42.774') ? 16 : 6] } } });
  const ps = await picks(f, ahora);
  assert.deepEqual(ps.map((p) => p.abr), ['BUF']); assert.equal(ps[0].viento, 16);
  const r = deNfl(ps[0]); assert.equal(r.tipo, 'nfl');
  const { resultado } = await import('../src/liquidador.mjs');
  const g = async () => ({ ok: true, json: async () => ({ events: [{ id: '1', date: '2026-12-13T18:00:00Z', competitions: [{ status: { type: { completed: true } }, competitors: [{ homeAway: 'home', score: '17' }, { homeAway: 'away', score: '13' }] }] }] }) });
  assert.equal((await resultado(r, g)).estado, 'ganada');
});
