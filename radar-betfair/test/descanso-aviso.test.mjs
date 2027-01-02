import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cuotaMas, preparar, texto, avisar, ESCALERA, EST } from '../src/descanso-aviso.mjs';
import { resultado, textoResultado, textoDia } from '../src/liquidador.mjs';
import { leer, precioConfirmado } from '../src/registro.mjs';
import { especialistaDe } from '../src/vigilante.mjs';
import { pausaManual } from '../src/plan.mjs';

const T = new Date('2027-01-10T21:00:00Z');
const P = (x = {}) => ({ id: '9', t: T / 1000, inicio: '2027-01-10T20:05Z', nombre: 'A at B', ph: 35, pa: 33, total: 143.5, local: { nom: 'Iona' }, visitante: { nom: 'Texas A&M' }, ...x });
const J = (h, a) => ({ header: { competitions: [{ status: { type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } });
test('descanso: la línea del «Más» nunca queda por debajo de la del mercado y las mínimas dejan ganancia', () => {
  assert.equal(preparar(P()).base, 143.5); assert.equal(preparar(P({ total: 143 })).base, 143.5); assert.equal(preparar(P({ total: 143.7 })).base, 144.5); assert.equal(preparar(P({ total: null })), null);
  assert.deepEqual(preparar(P()).pel.map((e) => e.linea), [139.5, 141.5, 143.5]); for (const e of ESCALERA) assert.ok(e.cuotaMin * e.acierto / 100 > 1.02);
});
test('descanso: texto claro y escapado', () => {
  const t = texto(preparar(P()), 50, 3);
  for (const x of ['MÁS de 139,5', '1,49', '22:10', 'Texas A&amp;M', 'van 68 puntos', 'nº 3', '3ª <b>Más de 143,5</b> a <b>1,86</b>', 'Solo una']) assert.ok(t.includes(x), x + '\n' + t);
  assert.ok(!/undefined|NaN|null/.test(t)); assert.ok(t.length < 4096);
});
test('descanso: en pausa solo papel; con permiso avisa una vez y se liquida como «Más»', async () => {
  assert.equal(pausaManual(EST, {}), null);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'desc-')), l1 = path.join(d, 'l1'), l2 = path.join(d, 'l2'); fs.mkdirSync(l1); fs.mkdirSync(l2); fs.writeFileSync(path.join(d, 'picks_descanso.jsonl'), JSON.stringify(P()) + '\n');
  let env = 0; const o = { ahora: T, enviar: async () => { env++; return true; }, id: () => 5, sinc: () => {}, log: () => {} };
  assert.equal(await avisar(d, l1, { ...o, pausa: 'x' }), 0); assert.equal(env, 0); assert.equal(leer(l1, 3000)[0].papel, true);
  assert.equal(await avisar(d, l2, { ...o, pausa: null }), 1); assert.equal(await avisar(d, l2, { ...o, pausa: null }), 0); assert.equal(env, 1);
  assert.equal(await avisar(d, l2, { ...o, ahora: new Date(+T + 600e3), pausa: null }), 0);
  const r = leer(l2, 3000)[0]; assert.equal(especialistaDe(r), EST); assert.ok(r.importe > 0); assert.equal(precioConfirmado(r), false);   // sin precio de mercado que llegue a la mínima no suma en el balance
  assert.equal(precioConfirmado({ ...r, mercado: 1.52 }), true); assert.equal(precioConfirmado({ ...r, mercado: 1.4 }), false); assert.equal(precioConfirmado({ ...r, cuotaTomada: 1.5 }), true);
  const K = [[150.5, .7, .31], [154.5, .6, .41], [158.5, .5, .51]]; assert.ok(Math.abs(cuotaMas(K, 152.5) - 1 / (.65 + .07 * .65 * .35)) < .002); assert.equal(cuotaMas(K, 149), null); assert.equal(cuotaMas(undefined, 150.5), null);
  const f = (j) => async () => ({ ok: true, json: async () => j }), x = await resultado(r, f(J(72, 70)));
  assert.equal(x.estado, 'ganada'); assert.deepEqual(x.otras.map((e) => e.estado), ['ganada', 'perdida']); assert.equal((await resultado(r, f(J(60, 70)))).estado, 'perdida');
  assert.match(textoResultado({ ...r, ...x }), /GANADA/); const y = { ...r, ...x, mercado: 1.52 }; assert.match(textoDia('2027-01-10', [y], [y], [y]), /Descanso NCAAB desde el inicio:<\/b> 1 de 1/);
});
