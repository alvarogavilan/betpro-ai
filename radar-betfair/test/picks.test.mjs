import test from 'node:test';
import assert from 'node:assert/strict';
import { kickoff, minutoParaCuota, buildPicks, evaluarPicks } from '../src/picks.mjs';

test('hora de Reino Unido a UTC (invierno y verano)', () => {
  assert.equal(kickoff('29/11/2026', '15:00').toISOString(), '2026-11-29T15:00:00.000Z');
  assert.equal(kickoff('15/08/2026', '15:00').toISOString(), '2026-08-15T14:00:00.000Z');
});

test('minuto en que la cuota en directo llega a 1.44 y 1.50', () => {
  const m144 = minutoParaCuota(1.4, 1.44), m150 = minutoParaCuota(1.4, 1.50);
  assert.ok(m144 > 5 && m144 < 25, `m144 ${m144}`);
  assert.ok(m150 > m144);
});

test('ordena por probabilidad, filtra por horas y comprueba al descanso', () => {
  const now = new Date('2026-11-29T08:00:00Z');
  const f = (h, a, time, o, u, date = '29/11/2026') => ({ Div: 'E2', Date: date, Time: time, HomeTeam: h, AwayTeam: a, 'Avg>2.5': o, 'Avg<2.5': u, 'B365>2.5': o });
  const picks = buildPicks([f('Barnsley', 'Wigan Athletic', '15:00', '1.60', '2.30'), f('Bolton', 'Reading', '15:00', '2.20', '1.65'), f('Exeter', 'Lincoln', '15:00', '1.5', '2.5', '05/12/2026')], null, { now, horas: 36 });
  assert.deepEqual(picks.map((p) => p.partido), ['Barnsley - Wigan Athletic', 'Bolton - Reading']);
  assert.ok(picks[0].prob1T > picks[1].prob1T);
  evaluarPicks(picks, [{ Date: '29/11/2026', HomeTeam: 'Barnsley', AwayTeam: 'Wigan', HTHG: '0', HTAG: '1' }, { Date: '29/11/26', HomeTeam: 'Bolton', AwayTeam: 'Reading', HTHG: '0', HTAG: '0' }]);
  assert.deepEqual(picks.map((p) => p.acierto), [true, false]);
});
