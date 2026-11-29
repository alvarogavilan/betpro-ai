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

test('buildSeguras aplica la regla más segura que cumple el partido', async () => {
  const { buildSeguras } = await import('../src/picks.mjs');
  const now = new Date(Date.UTC(2026, 10, 28, 10));
  const fx = [{ Div: 'N1', Date: '28/11/2026', Time: '15:00', HomeTeam: 'Ajax', AwayTeam: 'Twente', B365H: '1.9', B365D: '3.8', B365A: '3.9', 'B365>2.5': '1.6', 'B365<2.5': '2.3' }];
  const reglas = [{ mercado: 'Menos de 8.5 amarillas', liga: 'N1', goles: '*', favorito: '*', acierto: 99.73, apuestas: 729, fallos: 2, patron: 'x' }];
  const s = buildSeguras(fx, { now, reglas });
  assert.equal(s.length, 1); assert.equal(s[0].mercado, 'Menos de 8.5 amarillas'); assert.equal(s[0].cuotaMinima, 1);
  assert.equal(buildSeguras(fx, { now, reglas: [{ ...reglas[0], liga: 'E0' }] }).length, 0);
});

test('cumpleSegura evalúa amarillas, goles, córners y «marca»', async () => {
  const { cumpleSegura } = await import('../src/picks.mjs');
  const r = { HomeTeam: 'Ajax', AwayTeam: 'Twente', FTHG: '2', FTAG: '0', HTHG: '1', HTAG: '0', HC: '6', AC: '3', HY: '3', AY: '6' };
  assert.equal(cumpleSegura('Menos de 8.5 amarillas', r), false);
  assert.equal(cumpleSegura('Menos de 5.5 goles', r), true);
  assert.equal(cumpleSegura('Más de 5.5 córners', r), true);
  assert.equal(cumpleSegura('2ª parte menos de 3.5 goles', r), true);
  assert.equal(cumpleSegura('Marca Twente', r), false);
  assert.equal(cumpleSegura('Menos de 8.5 amarillas', { ...r, HY: '' }), null);
});

test('buildValor marca cuando Bet365 paga >= 3 % más que Pinnacle sin margen', async () => {
  const { buildValor, evaluarValor } = await import('../src/picks.mjs');
  const now = new Date(Date.UTC(2026, 10, 28, 10));
  const fx = [{ Div: 'E0', Date: '28/11/2026', Time: '15:00', HomeTeam: 'Leeds', AwayTeam: 'Brentford', PSH: '2.50', PSD: '3.40', PSA: '2.95', B365H: '2.70', B365D: '3.30', B365A: '2.80' }];
  const v = buildValor(fx, { now });
  assert.equal(v.length, 1); assert.equal(v[0].mercado, '1'); assert.ok(v[0].ventaja >= 3);
  evaluarValor(v, [{ Date: '28/11/2026', HomeTeam: 'Leeds', AwayTeam: 'Brentford', FTR: 'H' }]);
  assert.equal(v[0].acierto, true); assert.equal(v[0].beneficio, 170);
});

test('buildValor no usa Paddy Power (PP*) como si fuera Pinnacle', async () => {
  const { buildValor } = await import('../src/picks.mjs');
  const now = new Date(Date.UTC(2026, 10, 28, 10));
  const fx = [{ Div: 'E0', Date: '28/11/2026', Time: '15:00', HomeTeam: 'Leeds', AwayTeam: 'Brentford', PPH: '2.50', PPD: '3.40', PPA: '2.95', B365H: '2.70', B365D: '3.30', B365A: '2.80' }];
  assert.equal(buildValor(fx, { now }).length, 0);
});
