import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { anotar, leer, guardar } from '../src/registro.mjs';
import { planDobles, avisarDobles, liquidarDobles, leerDobles, lineaDobles, jornada, textoDobles } from '../src/dobles-viento.mjs';
import { ciclo } from '../src/liquidador.mjs';
const AH = Date.parse('2026-12-26T17:00:00Z');
const pick = (i, x = {}) => ({ id: `nfl-${i}-menos`, tipo: 'nfl', enviado: '2026-12-26T16:50:00Z', inicio: '2026-12-27T18:00:00Z', partido: `V${i} @ L${i}`, seleccion: 'Menos de 40,5 puntos (viento 12 mph)', cuota: 1.87, importe: 100, estado: 'pendiente', resolver: {}, ...x });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dob-'));
test('dobles: 4 picks → 6 parejas con el 25 % extra repartido; papel, empezados y otra jornada no cuentan', () => {
  const recs = [1, 2, 3, 4].map((i) => pick(i)).concat(pick(5, { papel: true }), pick(6, { inicio: '2026-12-26T16:00:00Z' }), pick(7, { inicio: '2026-12-29T01:15:00Z' }));
  const [d, ...r] = planDobles(recs, [], AH);
  assert.equal(r.length, 0); assert.equal(d.parejas.length, 6); assert.equal(d.importe, 16.7);
  const t = textoDobles(d); assert.match(t, /«Dobles».*6 apuestas/); assert.match(t, /16,70 € por doble/); assert.match(t, /≥ <b>3,50/); assert.match(t, /27 DE DICIEMBRE/);
  assert.equal(planDobles([pick(1)], [], AH).length, 0);
  assert.equal(jornada('2026-12-29T01:15:00Z'), '2026-12-28');
});
test('dobles: no repite, añade solo las parejas nuevas y reintenta si Telegram falla', async () => {
  const dir = tmp(); anotar(dir, [pick(1), pick(2)]); const env = [];
  assert.equal(await avisarDobles(dir, async () => false, () => null, AH), 0); assert.equal(leerDobles(dir).length, 0);
  const ok = async (t) => { env.push(t); return true; };
  assert.equal(await avisarDobles(dir, ok, () => 77, AH), 1); assert.equal(await avisarDobles(dir, ok, () => 78, AH), 0);
  assert.equal(leerDobles(dir)[0].msg, 77);
  anotar(dir, [pick(3)]); assert.equal(await avisarDobles(dir, ok, () => 79, AH), 1);
  assert.equal(leerDobles(dir)[1].parejas.length, 2); assert.match(env[1], /pick nuevo/); assert.match(env[1], /A\+C · B\+C/);
});
test('dobles: se liquidan al acabar todas, responden al aviso y la nula vale 1', async () => {
  const dir = tmp(); anotar(dir, [pick(1), pick(2), pick(3)]); await avisarDobles(dir, async () => true, () => 77, AH);
  const pon = (i, e) => { const r = leer(dir).find((x) => x.id === `nfl-${i}-menos`); r.estado = e; guardar(r); }, env = [];
  const en = async (t, o) => { env.push([t, o]); return true; };
  pon(1, 'ganada'); pon(2, 'ganada'); assert.equal(await liquidarDobles(dir, en), 0);
  pon(3, 'nula'); assert.equal(await liquidarDobles(dir, en, new Date('2026-12-27T22:00:00Z')), 1);
  const d = leerDobles(dir)[0]; assert.equal(d.aciertos, 3); assert.equal(d.beneficio, 105.92);   // 25 € × (3,4969 + 1,87 + 1,87) − 75
  assert.deepEqual(env[0][1], { responder: 77 }); assert.equal(await liquidarDobles(dir, en), 0);
  assert.match(lineaDobles(dir, '2026-12-27'), /3 de 3 acertadas · \+105,92 €/); assert.equal(lineaDobles(dir, '2026-12-26'), '');
});
test('dobles: el ciclo del liquidador las cierra', async () => {
  const dir = tmp(); anotar(dir, [pick(1), pick(2)]); await avisarDobles(dir, async () => true, () => 5, AH);
  for (const r of leer(dir)) { r.estado = r.id.includes('1') ? 'ganada' : 'perdida'; guardar(r); }
  const env = []; await ciclo(dir, { enviar: async (t, o) => { env.push([t, o]); return true; }, fetchFn: async () => { throw new Error('x'); }, ahora: new Date('2026-12-27T21:30:00Z'), log: () => {} });
  assert.equal(env.length, 1); assert.match(env[0][0], /DOBLES.*\n0 de 1/); assert.equal(env[0][1].responder, 5);
});
