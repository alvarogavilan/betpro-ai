import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cuotaKalshi, preparar, texto, avisar, ESCALERA, EST } from '../src/vivo-aviso.mjs';
import { avisar as avisarDescanso } from '../src/descanso-aviso.mjs';
import { resultado, textoDia } from '../src/liquidador.mjs';
import { anotar, leer, precioConfirmado } from '../src/registro.mjs';
import { especialistaDe } from '../src/vigilante.mjs';
import { pausaManual } from '../src/plan.mjs';

const T = new Date('2027-01-10T21:00:00Z'), K = [[136.5, .65, .37], [140.5, .55, .47], [144.5, .45, .57], [148.5, .36, .67]];
const P = (x = {}) => ({ id: '9', m: 10, t: T / 1000, inicio: '2027-01-10T20:35Z', nombre: 'A at B', s: -1, E: -4.1, ahora: 30, total: 142.4, kalshi: K, local: { nom: 'Iona' }, visitante: { nom: 'Texas A&M' }, ...x });
const J = (h, a) => ({ header: { competitions: [{ status: { type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } });
test('en directo: los peldaños van siempre a favor y las mínimas dejan ganancia', () => {
  assert.deepEqual(preparar(P()).pel.map((e) => e.linea), [144.5, 142.5, 146.5]); assert.deepEqual(preparar(P({ s: 1 })).pel.map((e) => e.linea), [140.5, 142.5, 138.5]);
  assert.equal(preparar(P({ total: null })), null); assert.equal(preparar(P({ s: 0 })), null); for (const e of ESCALERA) assert.ok(e.cuotaMin * e.acierto / 100 > 1.03);
  assert.ok(Math.abs(cuotaKalshi(K, 142.5, 1) - 1 / (.5 + .07 * .25)) < .01); assert.ok(Math.abs(cuotaKalshi(K, 144.5, -1) - 1 / (.57 + .07 * .57 * .43)) < .01); assert.equal(cuotaKalshi(K, 120.5, 1), null);
});
test('en directo: texto claro para Más y Menos', () => {
  const t = texto(preparar(P()), 50, 3); for (const x of ['MENOS de 144,5', '1,65', '22:06', 'Texas A&amp;M', 'van 30 puntos', 'nº 3', 'primera parte', 'línea más alta', 'quedan menos puntos']) assert.ok(t.includes(x), x + '\n' + t);
  const u = texto(preparar(P({ s: 1, m: 20 })), 50); for (const x of ['MÁS de 140,5', 'descanso', 'línea más baja', 'quedan más puntos']) assert.ok(u.includes(x), x);
  for (const x of [t, u]) { assert.ok(!/undefined|NaN|null/.test(x)); assert.ok(x.length < 4096); }
});
test('en directo: una apuesta por partido, se liquida por su lado y cuenta aparte', async () => {
  assert.equal(pausaManual(EST, {}), null);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vivo-')), l = ['a', 'b', 'c'].map((x) => { const y = path.join(d, x); fs.mkdirSync(y); return y; }); fs.writeFileSync(path.join(d, 'picks_vivo.jsonl'), JSON.stringify(P()) + '\n');
  let env = 0; const o = { ahora: T, enviar: async () => { env++; return true; }, id: () => 5, sinc: () => {}, log: () => {} };
  assert.equal(await avisar(d, l[0], { ...o, pausa: null }), 1); assert.equal(await avisar(d, l[0], { ...o, pausa: null }), 0); assert.equal(env, 1);
  const r = leer(l[0], 3000)[0]; assert.equal(especialistaDe(r), EST); assert.equal(r.importe, 50 > r.importe ? r.importe : 50); assert.equal(r.resolver.lado, 'UNDER');
  anotar(l[1], [{ id: 'ncaab-9-menos', tipo: 'ncaab', enviado: T.toISOString(), importe: 100, estado: 'pendiente', resolver: { evento: '9' } }]); assert.equal(await avisar(d, l[1], { ...o, pausa: null }), 0); assert.equal(env, 1);
  assert.equal(leer(l[1], 3000).find((x) => x.tipo === 'vivo').papel, true);
  assert.equal(await avisar(d, l[2], { ...o, ahora: new Date(+T + 300e3), pausa: null }), 0);   // tarde: ni se mira
  // el descanso tampoco repite partido si ya se apostó en directo
  fs.writeFileSync(path.join(d, 'picks_descanso.jsonl'), JSON.stringify({ ...P(), ph: 35, pa: 33, total: 143.5 }) + '\n'); assert.equal(await avisarDescanso(d, l[0], { ...o, pausa: null }), 0); assert.equal(env, 1);
  const f = (j) => async () => ({ ok: true, json: async () => j }), x = await resultado(r, f(J(70, 73)));
  assert.equal(x.estado, 'ganada'); assert.deepEqual(x.otras.map((e) => e.estado), ['perdida', 'ganada']); assert.equal((await resultado(r, f(J(80, 70)))).estado, 'perdida');
  const y = { ...r, ...x, mercado: 1.8 }; assert.equal(precioConfirmado(y), true); assert.equal(precioConfirmado({ ...y, mercado: 1.2 }), false); assert.match(textoDia('2027-01-10', [y], [y], [y]), /En directo NCAAB desde el inicio:<\/b> 1 de 1/);
});
