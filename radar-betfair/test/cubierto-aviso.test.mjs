// Pago anticipado cubierto: aviso, regla, importes y liquidación (sin red).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { escalon, layMax, elegibles, ficha, textoAviso, netoCubierto, avisar } from '../src/cubierto-aviso.mjs';
import { filasMundo, anotarFoto } from '../src/pago-anticipado.mjs';
import { beneficio, textoResultado, textoDia } from '../src/liquidador.mjs';
import { leer, rachaMala } from '../src/registro.mjs';

const T = '2026-12-25T18:49:34Z', AHORA = Date.parse('2026-12-25T19:00:00Z');
const F = { t: T, div: 'E0', liga: 'Premier League', fecha: '2026-12-26', inicio: '2026-12-26T20:00:00.000Z', local: 'Newcastle', visitante: 'Man City', lado: 'H', equipo: 'Newcastle', b365: 3.9, lay: 4.1, p_promo: 0.0259, ql5: -0.0852, ev5: 0.0156 };
const K = 'E0|2026-12-26|Newcastle|Man City', P = { [K]: { cand2: { H: F } } };

test('cubierto: escalones de Betfair y cuota máxima en contra', () => {
  assert.deepEqual([1.557, 2.03, 3.04, 3.763, 4.1259, 6.35, 11.2].map(escalon), [1.55, 2.02, 3, 3.75, 4.1, 6.2, 11]);
  assert.equal(layMax(3.9, 0.0259), 4.1); assert.equal(layMax(3.6, 0.0247), 3.75);
  // en la cuota máxima sigue valiendo ≥ 1 %; un escalón más arriba, no
  const ev = (l) => 3.9 * 0.95 / (l - 0.05) - 1 + 3.9 * 0.0259;
  assert.ok(ev(4.1) >= 0.01 && ev(4.2) < 0.01);
});

test('cubierto: solo entran las que se apuntaron y siguen cumpliendo, con foto reciente y partido sin empezar', () => {
  const n = (f, p = P, a = AHORA) => elegibles([{ ...F, ...f }], p, { ahora: a }).length;
  assert.equal(n({}), 1); assert.equal(n({}, {}), 0, 'nunca cumplió con cuota fresca'); assert.equal(n({ candidato2: true }, {}), 1);
  assert.equal(n({ ev5: 0.009 }), 0); assert.equal(n({ ql5: 0.011 }), 0); assert.equal(n({ lay: 4.2 }), 0); assert.equal(n({ b365: 12 }), 0); assert.equal(n({ lay: null }), 0);
  assert.equal(n({}, P, Date.parse('2026-12-25T22:00:00Z')), 0, 'foto vieja'); assert.equal(n({ t: '2026-12-26T19:45:00Z' }, P, Date.parse('2026-12-26T19:50:00Z')), 0, 'a punto de empezar');
});

test('cubierto: el aviso lleva las dos cuotas, los importes y la ficha se liquida con el neto', () => {
  const t = textoAviso(F, 2, AHORA), r = ficha(F, new Date(AHORA));
  for (const x of ['3,90 o más', '4,10 o menos', 'EN CONTRA', '100 €', 'a 4,10 → <b>96,30 €</b>']) assert.ok(t.includes(x), x);
  assert.ok(t.includes('Pago anticipado')); assert.ok(!/NaN|undefined|null/.test(t));
  const res = (m, H) => ({ marcador: m, dos_arriba: { H, A: null } });
  assert.deepEqual([netoCubierto(r, res([1, 0], null)).neto, netoCubierto(r, res([3, 0], "50'")).neto, netoCubierto(r, res([0, 2], null)).neto].map(Math.round), [-9, -9, -9]);
  const pr = netoCubierto(r, res([2, 2], "30'")); assert.equal(pr.premio, true); assert.equal(Math.round(pr.neto), 381);
  const g = { ...r, estado: 'ganada', neto: pr.neto, premio: true, marcador: '2-2' }, p = { ...r, estado: 'perdida', neto: -8.52, marcador: '1-0' };
  assert.equal(beneficio(p), -8.52); assert.equal(Math.round(beneficio(g)), 381);
  assert.match(textoResultado(g), /PREMIO/); assert.match(textoResultado(p), /SIN PREMIO.*lo normal/s); assert.match(textoResultado(p), /−9 €/);
  const nfl = { id: 'n', tipo: 'nfl', enviado: T, partido: 'A – B', seleccion: 'x', cuota: 1.5, importe: 100, estado: 'ganada', marcador: '1-0' }, dia = textoDia('2026-12-26', [nfl, p], [nfl, p], [nfl, p, g]);
  assert.match(dia, /1 ganadas · 0 perdidas · 1 de pago anticipado \(0 con premio\)/); assert.match(dia, /1 de 1 acertadas/); assert.match(dia, /1 premios en 2/);
  assert.equal(rachaMala(Array.from({ length: 20 }, (_, i) => ({ ...p, id: `c${i}` }))), null, 'las pérdidas normales no hacen saltar la alarma');
});

test('cubierto: avisa una vez, apunta el pick y no repite; si Telegram falla no lo apunta', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cub-')), reg = path.join(d, 'reg'), lib = path.join(d, 'lib'); fs.mkdirSync(path.join(reg, 'fotos'), { recursive: true }); fs.mkdirSync(lib);
  fs.writeFileSync(path.join(reg, 'partidos.json'), JSON.stringify(P)); fs.writeFileSync(path.join(reg, 'fotos', '2026-12-25.jsonl'), [{ ...F, t: '2026-12-25T07:00:00Z', lay: 4 }, F].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const out = [], o = { ahora: new Date(AHORA), log: () => {}, sinc: () => true, id: () => 77 };
  assert.equal(await avisar(reg, lib, { ...o, enviar: async () => false }), 0); assert.equal(leer(lib).length, 0);
  assert.equal(await avisar(reg, lib, { ...o, enviar: async (t) => { out.push(t); return true; } }), 1);
  assert.equal(await avisar(reg, lib, { ...o, enviar: async (t) => { out.push(t); return true; } }), 0);
  assert.equal(out.length, 1); const [r] = leer(lib); assert.equal(r.tipo, 'cubierto'); assert.equal(r.num, 1); assert.equal(r.msg, 77); assert.equal(r.resolver.lay, 4.1, 'usa la última foto');
  fs.rmSync(d, { recursive: true });
});

test('cubierto en las ligas de fuera: va a cand6 y no toca los registros en papel de las otras reglas', () => {
  const fx = [{ Country: 'Brazil', League: 'Serie A', Date: '26/12/2026', Time: '20:00', Home: 'Flamengo', Away: 'Santos', B365H: '3.9', B365D: '3.6', B365A: '1.85' }];
  const evs = [{ id: '1', home_team: 'Flamengo', away_team: 'Santos', commence_time: '2026-12-26T20:00:00Z', sm: { H: { back: 0.26, lay: 1 / 3.95, vl: 100 } } }];
  const [h] = filasMundo(fx, { eventos: evs, ahora: AHORA, fdModificado: T }); assert.equal(h.lay, 3.95); assert.equal(h.candidato, false); assert.equal('candidato2' in h, false); assert.equal('candidato5' in h, false);
  const Q = {}; anotarFoto(Q, [{ ...h, candidato6: true }]); const q = Object.values(Q)[0]; assert.ok(q.cand6.H); assert.equal(q.cand2, undefined); assert.deepEqual(q.cand, {});
});
