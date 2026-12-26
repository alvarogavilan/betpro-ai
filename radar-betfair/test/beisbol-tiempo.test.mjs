import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { haciaFuera, mediaTemp, vientoEn, totalDe, preparar, texto, avisar, REGLAS } from '../src/beisbol-tiempo.mjs';
import { resultado, textoDia } from '../src/liquidador.mjs';
import { leer } from '../src/registro.mjs';
import { especialistaDe } from '../src/vigilante.mjs';
import { pausaManual } from '../src/plan.mjs';

const T = new Date('2027-02-27T14:00:00Z'), H = (t0, temp, v, dir) => ({ time: [...Array(48)].map((_, i) => new Date(t0 + i * 3600e3).toISOString().slice(0, 13) + ':00'), temperature_2m: Array(48).fill(temp), wind_speed_10m: Array(48).fill(v), wind_direction_10m: Array(48).fill(dir) });
const hora0 = Date.parse('2027-02-27T00:00Z');
const ev = (id, tipo, sede, o = [{ provider: { name: 'DraftKings' }, overUnder: 12.5 }]) => ({ id, date: '2027-02-27T18:05Z', season: { type: tipo }, status: { type: { state: 'pre' } }, competitions: [{ venue: sede, odds: o, competitors: [{ homeAway: 'home', team: { id: '1', displayName: 'Local' } }, { homeAway: 'away', team: { id: '2', displayName: 'A&M' } }] }] });
const red = (temp, v, dir) => async (u) => ({ ok: true, json: async () => (u.includes('college-baseball/scoreboard') ? { events: [ev('10', 2, { fullName: 'X', address: { city: 'Nashville', state: 'TN' } })] }
  : u.includes('mlb/scoreboard') ? { events: [ev('20', 1, { fullName: 'JetBlue Park at Fenway South' }, [{ provider: { name: 'Bet 365' }, overUnder: 9 }]), ev('21', 2, { fullName: 'JetBlue Park' })] }
  : u.includes('geocoding') ? { results: [{ admin1: 'Indiana', latitude: 1, longitude: 1 }, { admin1: 'Tennessee', latitude: 36.1, longitude: -86.8 }] } : { hourly: H(hora0, temp, v, dir) }) });

test('viento: el signo es el bueno (sopla desde el centro del campo → en contra)', () => {
  assert.ok(Math.abs(haciaFuera(10, 45, 45) + 10) < 1e-9); assert.ok(Math.abs(haciaFuera(10, 225, 45) - 10) < 1e-9); assert.ok(Math.abs(haciaFuera(10, 135, 45)) < 1e-9);
  const h = H(hora0, 5, 8, 101.7); assert.ok(Math.abs(vientoEn(h, '2027-02-27T18:05:00.000Z', 101.7) + 8) < 1e-9); assert.equal(mediaTemp(h, '2027-02-27T18:05:00.000Z'), 5); assert.equal(mediaTemp(h, '2027-04-01T18:05:00.000Z'), null);
});
test('línea: mediana previa, sin las casas en directo', () => {
  assert.equal(totalDe([{ provider: { name: 'ESPN BET - Live Odds' }, overUnder: 5.5 }, { provider: { name: 'Bet 365' }, overUnder: 12 }]), 12); assert.equal(totalDe([]), null);
  assert.equal(preparar({ clave: 'frio', total: 12 }).base, 11.5); assert.equal(preparar({ clave: 'viento', total: 9.5 }).pel[0].linea, 11.5);
  for (const R of Object.values(REGLAS)) for (const e of R.escalera) assert.ok(e.cuotaMin * e.acierto / 100 > 1.02);
});
test('avisa solo si se cumple, una vez, y en pausa va a papel', async () => {
  assert.equal(pausaManual('BEISBOL_FRIO', {}), null); assert.ok(pausaManual('BEISBOL_VIENTO', {}));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), L = (x) => { const p = path.join(d, x); fs.mkdirSync(p); return p; }, l1 = L('a'), l2 = L('b'); const M = []; let enviados = 0;
  const o = { ahora: T, enviar: async (t) => { M.push(t); enviados++; return true; }, id: () => 5, sinc: () => {}, log: () => {} };
  assert.equal(await avisar(l1, { ...o, f: red(5, 9, 101.7), pausa: () => 'x' }), 0); assert.equal(enviados, 0); assert.deepEqual(leer(l1, 3000).map((r) => r.papel), [true, true]);
  assert.equal(await avisar(l2, { ...o, f: red(5, 9, 101.7), pausa: () => false }), 2);   // 2.ª vez: nada
  assert.equal(await avisar(l2, { ...o, f: red(5, 9, 101.7), pausa: () => false }), 0);
  for (const t of M) { assert.ok(/MENOS de/.test(t) && t.includes('A&amp;M') && t.includes('SÁBADO') && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096); }
  assert.ok(M.some((t) => t.includes('14,5 carreras') && t.includes('5 °C'))); assert.ok(M.some((t) => t.includes('10,5 carreras') && t.includes('14 km/h')), M[1]);
  const r = leer(l2, 3000).find((x) => /viento/.test(x.id)); assert.equal(especialistaDe(r), 'BEISBOL_VIENTO');
  const J = (h, a, p = 9) => async () => ({ ok: true, json: async () => ({ header: { competitions: [{ status: { period: p, type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } }) });
  const x = await resultado(r, J(4, 0)); assert.equal(x.estado, 'ganada'); assert.match(x.detalle, /carreras/); assert.equal((await resultado(r, J(9, 8))).estado, 'perdida'); assert.equal((await resultado(r, J(1, 0, 6))).estado, 'nula');
  assert.match(textoDia('2027-02-27', [{ ...r, ...x }], [{ ...r, ...x }], [{ ...r, ...x }]), /Béisbol \(frío y viento\) desde el inicio:<\/b> 1 de 1/);
});
test('con calor y viento a favor no hay nada', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')); let n = 0;
  const mod = await import('../src/beisbol-tiempo.mjs?limpio'); assert.equal(await mod.avisar(d, { ahora: T, f: red(20, 9, 281.7), enviar: async () => { n++; return true; }, id: () => 1, sinc: () => {}, log: () => {}, pausa: () => false }), 0); assert.equal(n, 0); assert.equal(leer(d, 3000).length, 0);
});
