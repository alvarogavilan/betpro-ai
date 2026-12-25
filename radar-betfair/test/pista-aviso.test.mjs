import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preparar, texto, ficha, avisar, ESCALERA, EST } from '../src/pista-aviso.mjs';
import { resultado, textoResultado, textoDia } from '../src/liquidador.mjs';
import { leer, precioConfirmado } from '../src/registro.mjs';
import { especialistaDe } from '../src/vigilante.mjs';
import { pausaManual } from '../src/plan.mjs';

const T = new Date('2027-03-10T15:00:00Z');
const P = (x = {}) => ({ id: '7', t: T / 1000, inicio: '2027-03-10T23:30Z', sede: '722', pista: 'Boardwalk <Hall>', ciudad: 'Atlantic City', memoria: -4.5, linea_pre: { total: 128.5 }, local: { nom: 'Merrimack' }, visitante: { nom: 'Siena & Co' }, ...x });
const J = (h, a) => ({ header: { competitions: [{ status: { type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } });
test('línea a ,5 y nunca más alta que la del mercado; mínimos con ganancia', () => {
  assert.equal(preparar(P()).base, 128.5); assert.equal(preparar(P({ linea_pre: { total: 129 } })).base, 128.5); assert.equal(preparar(P({ linea_pre: null })), null);
  for (const e of ESCALERA) assert.ok(e.cuotaMin * e.acierto / 100 > 1.05);
});
test('texto claro, con fecha española y escapado', () => {
  const t = texto(preparar(P()), 50, 2);
  for (const x of ['MENOS de 132,5', '1,55', 'Jueves, 11 de marzo', '00:30', 'Siena &amp; Co', 'Boardwalk &lt;Hall&gt;', 'nº 2', 'Solo una']) assert.ok(t.includes(x), x + '\n' + t);
  assert.ok(!/undefined|NaN|null/.test(t));
});
test('en pausa solo papel; con permiso avisa una vez y se liquida', async () => {
  assert.match(pausaManual(EST, {}), /permiso/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pista-')), l1 = path.join(d, 'l1'), l2 = path.join(d, 'l2'); fs.mkdirSync(l1); fs.mkdirSync(l2); fs.writeFileSync(path.join(d, 'picks_pista.jsonl'), JSON.stringify(P()) + '\n');
  let env = 0; const o = { ahora: T, enviar: async () => { env++; return true; }, id: () => 5, sinc: () => {}, log: () => {} };
  assert.equal(await avisar(d, l1, { ...o, pausa: 'x' }), 0); assert.equal(env, 0); assert.equal(leer(l1, 3000)[0].papel, true);
  assert.equal(await avisar(d, l2, { ...o, pausa: null }), 1); assert.equal(await avisar(d, l2, { ...o, pausa: null }), 0); assert.equal(env, 1);
  assert.equal(await avisar(d, l2, { ...o, ahora: new Date('2027-03-11T00:00:00Z'), pausa: null }), 0);
  const r = leer(l2, 3000)[0]; assert.equal(especialistaDe(r), EST); assert.equal(precioConfirmado(r), true); assert.ok(r.importe > 0);
  const f = (j) => async () => ({ ok: true, json: async () => j }), x = await resultado(r, f(J(66, 64)));
  assert.equal(x.estado, 'ganada'); assert.equal((await resultado(r, f(J(70, 70)))).estado, 'perdida'); assert.match(textoResultado({ ...r, ...x }), /GANADA/); assert.match(textoDia('2027-03-10', [{ ...r, ...x }], [{ ...r, ...x }], [{ ...r, ...x }]), /Pista NCAAB desde el inicio:<\/b> 1 de 1/);
  assert.equal(ficha(preparar(P()), 50, T).id, 'ncaab-7-pista');
});
