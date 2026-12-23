import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as E from '../src/envio.mjs';
import { anotar, leer, marcarMensaje, siguienteNumero } from '../src/registro.mjs';
import { textoDia, textoResultado } from '../src/liquidador.mjs';

const env = { TELEGRAM_BOT_TOKEN: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ', TELEGRAM_CHAT_ID: '123456' };

test('el resultado se manda como respuesta al aviso y se guarda el message_id', async () => {
  let body = null;
  const f = async (_u, o) => { body = JSON.parse(o.body); return { json: async () => ({ ok: true, result: { message_id: 777 } }) }; };
  assert.equal(await E.enviarTelegram('hola', { env, fetchFn: f, log: () => {}, responder: 55 }), true);
  assert.deepEqual(body.reply_parameters, { message_id: 55, allow_sending_without_reply: true });
  assert.equal(E.ultimoId, 777);
});

test('solo los picks con dinero se numeran por día; el papel no', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'));
  const t = '2026-12-20T12:00:00Z', base = { estado: 'pendiente', enviado: t, inicio: t, cuota: 1.87, importe: 10, partido: 'A @ B', seleccion: 'Menos' };
  anotar(dir, [{ ...base, id: 'lab1', tipo: 'directo_lab', papel: true, importe: 0 }, { ...base, id: 'n1', tipo: 'nfl' }, { ...base, id: 'p1', tipo: 'nba', papel: true, importe: 0 }, { ...base, id: 'n2', tipo: 'nfl' }]);
  const rs = Object.fromEntries(leer(dir).map((r) => [r.id, r]));
  assert.equal(rs.n1.num, 1); assert.equal(rs.n2.num, 2); assert.equal(rs.lab1.num, undefined); assert.equal(rs.p1.num, undefined);
  assert.equal(siguienteNumero(dir, new Date(t)), 3);
  marcarMensaje(dir, 'n2', 99); assert.equal(leer(dir).find((r) => r.id === 'n2').msg, 99);
});

test('el resumen del día separa el viento y no lista las pruebas en papel', () => {
  const r = (id, tipo, num, extra = {}) => ({ id, tipo, num, estado: 'ganada', enviado: '2026-12-20T12:00:00Z', inicio: '2026-12-20T18:00:00Z', partido: id, seleccion: 'Menos', cuota: 1.87, importe: 10, marcador: '20-14', ...extra });
  const recs = [r('Ravens @ Steelers', 'nfl', 1), r('Osasuna – Villarreal', 'directo', 2), ...Array.from({ length: 50 }, (_, i) => r(`lab${i}`, 'directo_lab', undefined, { papel: true, importe: 0 }))];
  const t = textoDia('2026-12-20', recs, recs, recs);
  assert.match(t, /MÉTODO VIENTO NFL/); assert.match(t, /<b>1\.<\/b>/); assert.doesNotMatch(t, /papel|laboratorio/i);
  assert.doesNotMatch(t, /lab3/); assert.ok(t.length < 2000);
  assert.match(t, /Viento NFL desde el inicio:<\/b> 1 ganadas/);
  assert.match(textoResultado(recs[0]), /nº 1.*VIENTO NFL/);
});
