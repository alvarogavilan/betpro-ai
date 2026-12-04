import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { historialEspn, enlacesDatos } from '../src/biblioteca-historica.mjs';

test('enlaces de datos: absolutos, sin repetir, solo ficheros de datos', () => {
  const html = '<a href="nba odds 2019-20.xlsx">x</a><a href="/wp/nba-odds-2020-21.xlsx">y</a><a href="nba odds 2019-20.xlsx">z</a><a href="foto.png">p</a>';
  assert.deepEqual(enlacesDatos(html, 'https://ejemplo.com/archivo/nba.htm'),
    ['https://ejemplo.com/archivo/nba%20odds%202019-20.xlsx', 'https://ejemplo.com/wp/nba-odds-2020-21.xlsx']);
});
test('historial ESPN: guarda por mes los partidos terminados con su línea', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-'));
  const ev = (id, fin) => ({ id, date: '2024-01-02T01:00Z', competitions: [{ status: { type: { completed: fin, state: fin ? 'post' : 'pre' } },
    competitors: [{ homeAway: 'home', score: '100', team: { displayName: 'A' } }, { homeAway: 'away', score: '90', team: { displayName: 'B' } }],
    odds: [{ details: 'A -5.5', overUnder: 221.5, provider: { name: 'ESPN BET' } }] }] });
  const f = async (u) => ({ ok: true, json: async () => ({ events: u.includes('dates=20240101') ? [ev('1', true), ev('2', false)] : [] }) });
  const r = await historialEspn('nba', '2024-01-01', dir, { fetchFn: f, log: () => {}, hoy: new Date('2024-01-03T00:00:00Z') });
  assert.equal(r.total, 1); assert.equal(r.conCuotas, 1);
  const l = fs.readFileSync(path.join(dir, 'hist_espn_nba', '2024-01.jsonl'), 'utf8').trim().split('\n');
  assert.equal(l.length, 1); assert.equal(JSON.parse(l[0]).cuotas.total, 221.5);
});
