import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parecido, buscarEvento, resultado, textoDia, textoResultado, ciclo, beneficio } from '../src/liquidador.mjs';
import { anotar, leer, deNba, deEmpate, deDirecto, inicioFd } from '../src/registro.mjs';

const ev = (id, h, a, hs, as, done = true, extra = {}) => ({ id, date: '2026-12-04T01:30Z', competitions: [{ status: { type: { completed: done, state: done ? 'post' : 'in' }, period: done ? 2 : 1 },
  competitors: [{ homeAway: 'home', score: String(hs), team: { id: '1', displayName: h } }, { homeAway: 'away', score: String(as), team: { id: '2', displayName: a } }], ...extra }] });
const fetchDe = (map) => async (url) => { for (const [k, v] of Object.entries(map)) if (url.includes(k)) return { ok: true, json: async () => v }; return { ok: true, json: async () => ({ events: [] }) }; };

test('parecido: nombres cortos de football-data contra los de ESPN', () => {
  assert.ok(parecido('Man United', 'Manchester United') >= 0.99);
  assert.ok(parecido("Nott'm Forest", 'Nottingham Forest') >= 0.99);
  assert.ok(parecido('Ath Madrid', 'Atlético Madrid') >= 0.5);
  assert.equal(parecido('Arsenal', 'Chelsea'), 0);
  const evs = [ev('1', 'Chelsea', 'Arsenal', 1, 1), ev('2', 'Manchester United', 'Nottingham Forest', 2, 2)];
  assert.equal(buscarEvento(evs, 'Man United', "Nott'm Forest").id, '2');
  assert.equal(buscarEvento(evs, 'Leeds', 'Burnley'), null);
});

test('resultado NBA: total y hándicap; null si no ha terminado', async () => {
  const p = { id: 'g1', start_time_utc: '2026-12-04T01:30:00Z', home_team: 'Miami Heat', away_team: 'Washington Wizards', mercado: 'total', lado: 'OVER', linea: 230.5, ev_prev: 0.06 };
  const r = deNba(p, 10000);
  const f = fetchDe({ 'basketball/nba': { events: [ev('9', 'Miami Heat', 'Washington Wizards', 118, 115)] } });
  const x = await resultado(r, f);
  assert.equal(x.estado, 'ganada'); assert.equal(x.marcador, '118-115');
  const h = deNba({ ...p, mercado: 'spread', lado: 'LOCAL', linea: -5.5 }, 10000);
  assert.equal((await resultado(h, f)).estado, 'perdida');   // ganó de 3, no cubre −5,5
  const g = fetchDe({ 'basketball/nba': { events: [ev('9', 'Miami Heat', 'Washington Wizards', 60, 55, false)] } });
  assert.equal(await resultado(r, g), null);
});

test('resultado empate y directo (goles de la 1ª parte)', async () => {
  const e = deEmpate({ fecha: '2026-12-05', hora: '15:00', liga: 'E0', local: 'Man United', visitante: "Nott'm Forest", cuota: 3.6, cuotaMinima: 3.4, valor: 0.05 }, 10000);
  assert.equal(e.inicio, '2026-12-05T15:00:00.000Z'); assert.equal(inicioFd('05/12/26', '15:00'), '2026-12-05T15:00:00.000Z');
  const f = fetchDe({ 'soccer/eng.1': { events: [ev('5', 'Manchester United', 'Nottingham Forest', 1, 1)] } });
  assert.equal((await resultado(e, f)).estado, 'ganada');
  const d = deDirecto({ id: '77', liga: 'swe.1', local: 'A', visitante: 'B', gl: 1, gv: 1, minuto: 20 }, 1.73, 10000, new Date('2026-12-05T15:20:00Z'));
  const det = [{ scoringPlay: true, clock: { value: 600, displayValue: "10'" }, team: { id: '1' } }, { scoringPlay: true, clock: { value: 1100, displayValue: "19'" }, team: { id: '2' } },
    { scoringPlay: true, clock: { value: 2760, displayValue: "45'+2'" }, team: { id: '1' } }, { scoringPlay: true, clock: { value: 4000, displayValue: "67'" }, team: { id: '1' } }];
  const f2 = fetchDe({ 'soccer/swe.1': { events: [ev('77', 'A', 'B', 3, 1, true, { details: det })] } });
  const x = await resultado(d, f2);
  assert.equal(x.estado, 'ganada'); assert.equal(x.marcador, '2-1 al descanso');
  assert.match(x.detalle, /min 10', 19', 45\+2'/); assert.match(x.detalle, /aviso en el min 20/);
  const tarde = { ...d, resolver: { ...d.resolver, minuto: 46 } };   // el 3.er gol (45+2, min 47 de reloj) ya había llegado
  const f3 = fetchDe({ 'soccer/swe.1': { events: [ev('77', 'A', 'B', 3, 1, true, { details: det.map((g, i) => (i === 2 ? { ...g, clock: { value: 1300, displayValue: "22'" } } : g)) })] } });
  const y = await resultado({ ...tarde, resolver: { ...d.resolver, minuto: 24 } }, f3);
  assert.equal(y.estado, 'nula'); assert.match(y.detalle, /antes del aviso/);
});

test('ciclo: liquida, avisa una sola vez y manda el resumen del día a las 23:45', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'));
  const p = { id: 'g1', start_time_utc: '2026-12-04T19:00:00Z', home_team: 'Miami Heat', away_team: 'Washington Wizards', mercado: 'total', lado: 'UNDER', linea: 230.5, ev_prev: 0.06 };
  assert.equal(anotar(dir, [deNba(p, 10000, new Date('2026-12-04T07:30:00Z'))]), 1);
  assert.equal(anotar(dir, [deNba(p, 10000, new Date('2026-12-04T07:31:00Z'))]), 0);   // no se duplica
  const enviados = [], enviar = async (t) => { enviados.push(t); return true; };
  const f = fetchDe({ 'basketball/nba': { events: [ev('9', 'Miami Heat', 'Washington Wizards', 100, 101)] } });
  const r1 = await ciclo(dir, { fetchFn: f, enviar, ahora: new Date('2026-12-04T22:50:00Z'), log: () => {} });   // 23:50 en España
  assert.equal(r1.liquidados, 1); assert.equal(r1.resumen, true);
  assert.match(enviados[0], /GANADA/); assert.match(enviados[1], /RESUMEN DEL DÍA/); assert.match(enviados[1], /1 ganadas · 0 perdidas/);
  const r2 = await ciclo(dir, { fetchFn: f, enviar, ahora: new Date('2026-12-04T23:00:00Z'), log: () => {} });
  assert.equal(r2.liquidados, 0); assert.equal(r2.resumen, false); assert.equal(enviados.length, 2);
  const [x] = leer(dir); assert.equal(x.estado, 'ganada'); assert.ok(beneficio(x) > 0);
});

test('textos: resultado y día sin picks', () => {
  assert.match(textoResultado({ tipo: 'empate', estado: 'perdida', partido: 'A – B', seleccion: 'Empate (X)', marcador: '2-1', detalle: '', importe: 100, cuota: 3.4 }), /PERDIDA[\s\S]*−100 €/);
  assert.match(textoDia('2026-12-04', []), /no se mandó ningún pick/);
});

test('libroMd: balance total, por tipo y tabla de picks', async () => {
  const { libroMd } = await import('../src/liquidador.mjs');
  const base = { enviado: '2026-12-03T17:00:00Z', importe: 100, cuota: 2, partido: 'A – B', seleccion: 'Empate (X)' };
  const t = libroMd([{ ...base, id: 1, tipo: 'empate', estado: 'ganada', marcador: '1-1' }, { ...base, id: 2, tipo: 'nba', estado: 'perdida', marcador: '100-90' },
    { ...base, id: 3, tipo: 'directo', estado: 'pendiente' }], new Date('2026-12-04T00:00:00Z'));
  assert.match(t, /\| \*\*Total\*\* \| 2 \| 1 \| 1 \| 200 € \| 0,00 € \| 0,0 % \|/);
  assert.match(t, /\| empate \| 1 \| 1 \| 0 \| 100 € \| \+100,00 €/);
  assert.match(t, /⏳/);
});
