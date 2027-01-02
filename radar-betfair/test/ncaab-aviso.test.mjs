import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lineaAhora, cuotaMercado, preparar, texto, ficha, veredicto, avisar, ESCALERA } from '../src/ncaab-aviso.mjs';
import { resultado, textoResultado, textoDia } from '../src/liquidador.mjs';
import { leer, precioConfirmado } from '../src/registro.mjs';
import { especialistaDe } from '../src/vigilante.mjs';

const T = Date.parse('2027-01-09T01:05:00Z');
const esc = [[130.5, 0.3], [134.5, 0.4], [138.5, 0.5], [142.5, 0.6], [146.5, 0.7]].map(([linea, p]) => ({ f: 'kalshi', linea, no_ask: p + 0.01, yes_ask: 1 - p + 0.01 }));
const P = (x = {}) => ({ id: '1', t: T / 1000, nombre: 'A at B', refs: ['Roger  Ayers', 'X Y'], min: 2, marcador: [3, 4], linea: 138.5, linea_pre: { total: 138.5 }, linea_vivo: null, local: { nom: 'Houston & Co', pts: 3 }, visitante: { nom: 'Texas Tech', pts: 4 }, mercados: esc, ...x });

test('la referencia es la línea en directo, no la de antes', () => {
  assert.equal(lineaAhora(P()), 138.5);
  assert.equal(lineaAhora(P({ mercados: [], marcador: [9, 10], linea_vivo: { total: 149.5 } })), 149.5);
  assert.equal(lineaAhora(P({ mercados: [], marcador: [0, 0], min: 4 })), 124.5);            // 138,5 − 13,85: sin puntos la línea ha bajado
  assert.equal(lineaAhora(P({ mercados: esc.map((m) => ({ ...m, linea: m.linea + 15 })) })), 138.5); // Kalshi disparatado: se ignora
  assert.equal(lineaAhora(P({ mercados: [], linea_pre: null, linea: null })), null);
});
test('elige la más segura que paga su mínimo', () => {
  assert.equal(cuotaMercado(P(), 138.5), 1.9); assert.equal(cuotaMercado(P(), 200), null);
  assert.equal(preparar(P()).elegida.puntos, 2);
  const caro = preparar(P({ mercados: esc.map((m) => ({ ...m, no_ask: m.linea > 138.5 ? m.no_ask + 0.06 : m.no_ask })) }));
  assert.equal(caro.elegida.puntos, 0);
  for (const e of ESCALERA) assert.ok(e.cuotaMin * e.acierto / 100 > 1.03);
});
test('texto claro: caduca, una sola apuesta, nombres escapados', () => {
  const t = texto(preparar(P()), 50, 3);
  for (const x of ['MENOS de 140,5', 'Cuota mínima: <b>1,70', '2ª <b>Menos de 138,5', '3ª <b>Menos de 142,5', '02:10', 'Houston &amp; Co', 'nº 3', 'Roger Ayers', 'Solo una', 'van 7 puntos']) assert.ok(t.includes(x), x);
  assert.ok(!/undefined|NaN|null/.test(t));
});
const J = (h, a, fin = true, name = 'STATUS_FINAL') => ({ header: { competitions: [{ status: { type: { completed: fin, name } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } });
test('liquida con ESPN y va por su especialista', async () => {
  const r = ficha(preparar(P()), 50, new Date(T)); assert.equal(especialistaDe(r), 'NCAAB_ARBITROS'); assert.equal(precioConfirmado(r), true); assert.equal(precioConfirmado({ ...r, mercado: 1.4 }), false);
  const f = (j) => async () => ({ ok: true, json: async () => j });
  assert.equal((await resultado(r, f(J(69, 71)))).estado, 'ganada'); assert.equal((await resultado(r, f(J(71, 72)))).estado, 'perdida'); assert.equal(await resultado(r, f(J(30, 30, false, 'STATUS_IN_PROGRESS'))), null);
  assert.equal(veredicto(J(0, 0, true, 'STATUS_CANCELED'), r.resolver).estado, 'nula');
  const g = { ...r, num: 1, ...(await resultado(r, f(J(69, 71)))) }; assert.match(textoResultado(g), /GANADA/); assert.match(textoDia('2027-01-09', [g], [g], [g]), /Árbitros NCAAB desde el inicio:<\/b> 1 de 1/);
});
test('avisa una vez, no manda los viejos y no apunta si Telegram falla', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-')), libro = path.join(d, 'libro'); fs.mkdirSync(libro);
  fs.writeFileSync(path.join(d, 'picks_af.jsonl'), [P(), P({ id: '2', t: T / 1000 - 600 })].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const env = []; const o = { ahora: new Date(T + 30e3), log: () => {}, sinc: () => {}, id: () => 77 };
  assert.equal(await avisar(d, libro, { ...o, enviar: async () => false }), 0); assert.equal(leer(libro).length, 0);
  assert.equal(await avisar(d, libro, { ...o, enviar: async (t) => env.push(t) }), 1); assert.equal(await avisar(d, libro, { ...o, enviar: async (t) => env.push(t) }), 0);
  assert.equal(env.length, 1); const [r] = leer(libro); assert.equal(r.msg, 77); assert.equal(r.tipo, 'ncaab'); assert.equal(r.num, 1);
});
test('partidos muy desiguales o sin árbitro de la lista: solo papel; con la lista, 100 €', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-')), libro = path.join(d, 'libro'); fs.mkdirSync(libro);
  fs.writeFileSync(path.join(d, 'picks_af.jsonl'), [P({ linea_pre: { total: 138.5, sp: -32.5 } }), P({ id: '3', linea_pre: { total: 138.5, sp: 18 } }), P({ id: '4', linea_pre: { total: 138.5, sp: 17.5 } }), P({ id: '5', refs: ['X Y', 'Z W'] })].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const v = [process.env.APUESTA_MIN, process.env.APUESTA_MAX]; process.env.APUESTA_MIN = '50'; process.env.APUESTA_MAX = '100';
  const env = [], n = await avisar(d, libro, { ahora: new Date(T + 30e3), log: () => {}, sinc: () => {}, id: () => 1, enviar: async (t) => env.push(t) });
  ['APUESTA_MIN', 'APUESTA_MAX'].forEach((k, i) => { if (v[i] == null) delete process.env[k]; else process.env[k] = v[i]; });
  assert.equal(n, 1); assert.equal(env.length, 1); const L = leer(libro); assert.equal(L.length, 4); assert.equal(L.filter((r) => r.papel && r.importe === 0 && especialistaDe(r) === 'NCAAB_ARBITROS_PAPEL').length, 3); assert.equal(L.find((r) => !r.papel).importe, 100);
});
