import test from 'node:test';
import assert from 'node:assert/strict';
import { enviarTelegram, trocear } from '../src/envio.mjs';

const env = { TELEGRAM_BOT_TOKEN: '1234567:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc', TELEGRAM_CHAT_ID: '123456' };
const resp = (j) => ({ status: j.ok ? 200 : j.error_code, json: async () => j });
const opts = (f) => ({ env, fetchFn: f, espera: 1, log: () => {} });

test('envío: reintenta errores pasajeros y llega', async () => {
  let n = 0; const f = async () => (++n < 3 ? resp({ ok: false, error_code: 502 }) : resp({ ok: true }));
  assert.equal(await enviarTelegram('<b>hola</b>', opts(f)), true); assert.equal(n, 3);
});
test('envío: si el HTML falla, lo manda en texto plano', async () => {
  const bodies = []; const f = async (_, o) => { const b = JSON.parse(o.body); bodies.push(b); return b.parse_mode ? resp({ ok: false, error_code: 400, description: "Bad Request: can't parse entities" }) : resp({ ok: true }); };
  assert.equal(await enviarTelegram('<b>a & b</b>', opts(f)), true);
  assert.equal(bodies.at(-1).text, 'a & b');
});
test('envío: red caída → false tras reintentos; token malo → false sin insistir', async () => {
  let n = 0; assert.equal(await enviarTelegram('x', opts(async () => { n++; throw new Error('ECONNRESET'); })), false); assert.equal(n, 4);
  n = 0; assert.equal(await enviarTelegram('x', opts(async () => { n++; return resp({ ok: false, error_code: 401, description: 'Unauthorized' }); })), false); assert.equal(n, 1);
  assert.equal(await enviarTelegram('x', { env: {}, log: () => {} }), false);
});
test('trocear respeta el límite de Telegram', () => {
  const t = Array.from({ length: 50 }, (_, i) => `bloque ${i} ` + 'x'.repeat(200)).join('\n\n');
  const tr = trocear(t); assert.ok(tr.length > 1 && tr.every((x) => x.length <= 3900)); assert.equal(tr.join('\n\n'), t);
});
