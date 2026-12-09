// Precio de cierre de Smarkets para los picks: cruce estricto de nombres y contrato correcto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { encaja, emparejar, contratoDe, calcularCierres, leerFotos, resumenClv } from '../src/cierre-smarkets.mjs';

const ganador = (a, b, qa, qd, qb, extra = []) => [{ id: 'm1', n: 'Full-time result', c: [{ id: 'ca', n: a, s: 'home', back: qa }, { id: 'cd', n: 'Draw', s: 'draw', back: qd }, { id: 'cb', n: b, s: 'away', back: qb }] }, ...extra];
const foto = (ev, nombre, inicio, t, merc, dep = 'football_match') => ({ t, ev, dep, nombre, inicio, faltan: Math.round((Date.parse(inicio) - Date.parse(t)) / 60000), merc });
const INI = '2026-12-05T15:00:00Z';

test('empate: última foto antes del inicio y CLV = cuota tomada / cierre − 1', () => {
  const fotos = [
    foto('e1', 'Stoke City vs Queens Park Rangers', INI, '2026-12-05T13:50:00Z', ganador('Stoke City', 'Queens Park Rangers', 2.3, 3.4, 3.3)),
    foto('e1', 'Stoke City vs Queens Park Rangers', INI, '2026-12-05T14:55:00Z', ganador('Stoke City', 'Queens Park Rangers', 2.3, 3.1, 3.3)),
    foto('e1', 'Stoke City vs Queens Park Rangers', INI, '2026-12-05T15:05:00Z', ganador('Stoke City', 'Queens Park Rangers', 2.3, 2.5, 3.3)),   // ya empezado: no vale
  ];
  const p = { id: 'emp', tipo: 'empate', partido: 'Stoke – QPR', seleccion: 'Empate (X)', cuota: 3.22, inicio: '2026-12-05T15:00:00.000Z', resolver: { local: 'Stoke', visitante: 'QPR' } };
  const t = calcularCierres([p], fotos, Date.parse('2026-12-06T00:00:00Z'));
  assert.equal(t.length, 1); assert.equal(p.cierre_sm, 3.1); assert.equal(p.clv_sm, 0.0387);
  assert.equal(p.sm.contrato, 'Draw'); assert.equal(p.sm.faltan, 5);
});

test('valor: el contrato es el del equipo del pick (lado H/A), en el 1X2', () => {
  const fotos = [foto('e1', 'Sevilla vs Real Betis', INI, '2026-12-05T14:52:00Z',
    ganador('Sevilla', 'Real Betis', 2.6, 3.2, 2.9, [{ id: 'm2', n: 'Draw no bet', c: [{ id: 'x', n: 'Real Betis', back: 2.0 }, { id: 'y', n: 'Sevilla', back: 1.8 }] }]))];
  const p = { tipo: 'valor', partido: 'Sevilla – Betis', seleccion: 'Gana Betis (2)', cuota: 3.0, inicio: INI, resolver: { local: 'Sevilla', visitante: 'Betis', lado: 'A' } };
  calcularCierres([p], fotos, Date.parse('2026-12-06T00:00:00Z'));
  assert.equal(p.cierre_sm, 2.9); assert.equal(p.sm.mercado, 'Full-time result'); assert.equal(p.clv_sm, 0.0345);
});

test('cruce estricto: Man City no se confunde con Man United y un evento ambiguo no se adivina', () => {
  const fotos = [foto('u', 'Manchester United vs Everton', INI, '2026-12-05T14:50:00Z', ganador('Manchester United', 'Everton', 1.8, 3.8, 4.5))];
  const p = { tipo: 'empate', partido: 'Man City – Everton FC Women', seleccion: 'Empate (X)', cuota: 4, inicio: INI };
  assert.equal(emparejar(p, fotos), null);
  assert.equal(emparejar({ ...p, partido: 'Man City – Everton' }, fotos), null);
  assert.equal(emparejar({ ...p, partido: 'Man United – Everton' }, fotos)?.ev, 'u');
  assert.equal(encaja('Everton', 'Everton Women'), 0); assert.equal(encaja('Stoke', 'Stoke City U21'), 0); assert.equal(encaja('Real Betis', 'Real Madrid'), 0);
  // los mismos equipos lejos de la hora del pick: no
  const lejos = [foto('z', 'Stoke City vs QPR', '2026-12-09T19:45:00Z', '2026-12-09T19:40:00Z', ganador('Stoke City', 'QPR', 2, 3, 4))];
  assert.equal(emparejar({ tipo: 'empate', partido: 'Stoke – QPR', inicio: INI }, lejos), null);
  // dos eventos que encajan igual: no se elige ninguno
  const dos = [foto('a', 'Stoke vs QPR', INI, '2026-12-05T14:50:00Z', []), foto('b', 'Stoke U21 vs QPR U21', INI, '2026-12-05T14:50:00Z', [])];
  assert.equal(emparejar({ tipo: 'empate', partido: 'Stoke – QPR', inicio: INI }, dos)?.ev, 'a');
  const iguales = [foto('a', 'Stoke vs QPR', INI, '2026-12-05T14:50:00Z', []), foto('b', 'Stoke vs QPR', INI, '2026-12-05T14:50:00Z', [])];
  assert.equal(emparejar({ tipo: 'empate', partido: 'Stoke – QPR', inicio: INI }, iguales), null);
  // otro deporte con los mismos nombres: no
  assert.equal(emparejar({ tipo: 'tenis', partido: 'Stoke – QPR', inicio: INI }, dos), null);
});

test('tenis: nombres en otro orden y el contrato del jugador elegido', () => {
  const m = [{ id: 'w', n: 'Winner', c: [{ id: 'a', n: 'Filip Misolic', back: 1.5 }, { id: 'b', n: 'Svyatoslav Gulin', back: 2.95 }] },
    { id: 's1', n: 'Set 1 winner', c: [{ id: 'c', n: 'Filip Misolic', back: 1.6 }, { id: 'd', n: 'Svyatoslav Gulin', back: 2.5 }] }];
  const fotos = [foto('t', 'Filip Misolic vs Svyatoslav Gulin', '2026-12-06T11:30:00Z', '2026-12-06T11:25:00Z', m, 'tennis_match')];
  const p = { tipo: 'tenis', partido: 'Svyatoslav Gulin – Filip Misolic', seleccion: 'Gana Svyatoslav Gulin', cuota: 2.81, inicio: '2026-12-06T10:00:00Z', resolver: { jugador: 'Svyatoslav Gulin', rival: 'Filip Misolic' } };
  const par = emparejar(p, fotos); assert.equal(par.invertido, true);
  assert.equal(contratoDe(p, fotos[0], par).c.id, 'b');
  calcularCierres([p], fotos, Date.parse('2026-12-07T00:00:00Z'));
  assert.equal(p.cierre_sm, 2.95); assert.equal(p.clv_sm, -0.0475);
});

test('NBA: nombre «Visitante at Local», total solo con la misma línea; hándicap sin cierre', () => {
  const m = [{ id: 'o1', n: 'Over/under 229.5 (including overtime)', c: [{ id: 'o', n: 'Over 229.5', back: 1.9 }, { id: 'u', n: 'Under 229.5', back: 1.95 }] },
    { id: 'o2', n: 'Over/under 230.5 (including overtime)', c: [{ id: 'o2o', n: 'Over 230.5', back: 1.97 }, { id: 'o2u', n: 'Under 230.5', back: 1.88 }] }];
  const fotos = [foto('n', 'Brooklyn Nets at Chicago Bulls', '2026-12-08T01:00:00Z', '2026-12-08T00:52:00Z', m, 'basketball_match')];
  const p = { tipo: 'nba', partido: 'Chicago Bulls – Brooklyn Nets', seleccion: 'Más de 230,5 puntos', cuota: 1.87, inicio: '2026-12-08T01:00:00.000Z', resolver: { mercado: 'total', lado: 'OVER', linea: 230.5 } };
  const q = { ...p, resolver: { mercado: 'spread', lado: 'LOCAL', linea: -3.5 }, seleccion: 'Chicago Bulls -3,5' };
  calcularCierres([p, q], fotos, Date.parse('2026-12-09T00:00:00Z'));
  assert.equal(p.cierre_sm, 1.97); assert.equal(p.clv_sm, -0.0508); assert.equal(q.cierre_sm, undefined);
  assert.equal(emparejar({ ...p, partido: 'Brooklyn Nets – Chicago Bulls' }, fotos), null);   // local y visitante al revés: no
});

test('directo, picks sin empezar y picks ya hechos no se tocan; resumen y lectura de fotos', () => {
  const fotos = [foto('e1', 'Stoke vs QPR', INI, '2026-12-05T14:50:00Z', ganador('Stoke', 'QPR', 2.3, 3.1, 3.3))];
  const dir = { tipo: 'directo', partido: 'Stoke – QPR', cuota: 2, inicio: INI };
  const futuro = { tipo: 'empate', partido: 'Stoke – QPR', cuota: 3, inicio: INI };
  const hecho = { tipo: 'empate', partido: 'Stoke – QPR', cuota: 3, inicio: INI, cierre_sm: 3.5, clv_sm: -0.1429 };
  assert.equal(calcularCierres([dir, futuro, hecho], fotos, Date.parse('2026-12-05T14:00:00Z')).length, 0);
  assert.deepEqual(resumenClv([hecho, { tipo: 'empate', clv_sm: 0.1 }]), { empate: { n: 2, media: -2.14, positivos: 1 } });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'smk-')); fs.mkdirSync(path.join(d, 'fotos'));
  fs.writeFileSync(path.join(d, 'fotos', '2026-12-05.jsonl.gz'), zlib.gzipSync(fotos.map((x) => JSON.stringify(x)).join('\n') + '\n'));
  assert.equal(leerFotos(d, ['2026-12-04', '2026-12-05', '2026-12-05']).length, 1);
});
