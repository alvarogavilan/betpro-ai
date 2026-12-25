import test from 'node:test';
import assert from 'node:assert/strict';
process.env.QUITAR_PAUSA_MANUAL = '0'; // las demás pruebas corren sin la pausa manual (package.json)
import { enPausa, factorSalud, pausaManual } from '../src/plan.mjs';
import { saludEspecialistas } from '../src/vigilante.mjs';

test('NBA en pausa manual: papel, importe 0', () => {
  assert.ok(pausaManual('NBA2_K2'));
  assert.equal(enPausa('NBA2_K2'), true);
  assert.equal(factorSalud('NBA2_K2'), 0);
  assert.equal(enPausa('GRATIS_EMPATE'), true);   // 25/12: nada en prueba en Telegram
  assert.equal(enPausa('NFL_VIENTO'), false);
  assert.equal(enPausa('P1T_2GOLES'), true);     // 25/12: a precios reales pierde
  const s = saludEspecialistas([]);
  assert.equal(s.NBA2_K2.decision, 'pausar');
  assert.equal(s.NBA2_K2.factor, 0);
  assert.equal(s.P1T_2GOLES.decision, 'pausar');
  assert.equal(s.NFL_VIENTO.decision, 'normal');
});

test('QUITAR_PAUSA_MANUAL=1 la desactiva', () => {
  assert.equal(pausaManual('NBA2_K2', { QUITAR_PAUSA_MANUAL: '1' }), null);
});

test('sin nada que apostar no hay mensaje por la mañana', async () => {
  const { hayQueMandar, textoResumen } = await import('../src/resumen.mjs');
  assert.equal(hayQueMandar({ sel: { nba: [], empates: [] } }), false);
  assert.equal(hayQueMandar({ sel: {}, previas: [{}] }), true);
  assert.equal(hayQueMandar({ sel: {}, fallos: ['NFL'] }), true);
  assert.equal(hayQueMandar({ sel: { nba: [{}] } }), true);
  assert.doesNotMatch(textoResumen({ fecha: 'hoy' }), /directo/);
});

test('un día sin picks con dinero se cierra sin mensaje', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { ciclo } = await import('../src/liquidador.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-')); const mandados = [];
  const o = { enviar: async (t) => { mandados.push(t); return true; }, fetchFn: async () => { throw new Error('x'); }, log: () => {} };
  await ciclo(dir, { ...o, ahora: new Date('2026-12-26T22:50:00Z') });
  assert.equal(mandados.length, 0);
  assert.ok(fs.existsSync(path.join(dir, 'resumenes', '2026-12-26.json')));
});

test('el directo en pausa no manda nada: apunta en papel antes de llegar al envío', async () => {
  const fs = await import('node:fs'); const s = fs.readFileSync(new URL('../src/directo-espn.mjs', import.meta.url), 'utf8');
  const pausa = s.indexOf("if (enPausa('P1T_2GOLES')) {"), envio = s.indexOf('await enviarTelegram(t)');
  assert.ok(pausa > 0 && pausa < envio); assert.match(s.slice(pausa, envio), /papel: true, importe: 0[\s\S]*continue;/);
});

test('pago anticipado cubierto en pausa: no manda ni apunta nada', async () => {
  const { avisar } = await import('../src/cubierto-aviso.mjs'); let n = 0;
  assert.equal(await avisar('/no/existe', '/no/existe', { enviar: async () => { n++; return true; }, sinc: () => { n++; }, log: () => {} }), 0);
  assert.equal(n, 0);
});

test('las cubiertas ya enviadas pasan a papel: sin mensaje y fuera del balance', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { ciclo } = await import('../src/liquidador.mjs'), { anotar, leer, esReal } = await import('../src/registro.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-')); let n = 0;
  anotar(dir, [{ id: 'cub-x', tipo: 'cubierto', enviado: '2026-12-25T21:17:00Z', inicio: '2026-12-26T20:00:00Z', partido: 'A – B', seleccion: 'x', cuota: 3.9, importe: 100, estado: 'pendiente', resolver: {} }]);
  await ciclo(dir, { enviar: async () => { n++; return true; }, fetchFn: async () => { throw new Error('x'); }, log: () => {}, ahora: new Date('2026-12-25T21:30:00Z') });
  const [r] = leer(dir); assert.equal(r.papel, true); assert.equal(r.importe, 100); assert.equal(esReal(r), false); assert.equal(n, 0);
});
