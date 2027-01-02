import test from 'node:test';
import assert from 'node:assert/strict';
import { saludEspecialistas, aplicarSalud, textoSalud, zFrente, especialistaDe, ROI_ESPERADO } from '../src/vigilante.mjs';
import { stakeValor, stakeDirecto, fijarSalud, enPausa, CARTERA } from '../src/plan.mjs';
import { rachaMala } from '../src/registro.mjs';
import { apartarPausados } from '../src/resumen.mjs';

// picks sintéticos: g ganadas y p perdidas a cuota q (más extras opcionales, p. ej. CLV)
const picks = (tipo, g, p, q = 2, extra = {}) => [
  ...Array.from({ length: g }, (_, i) => ({ tipo, estado: 'ganada', cuota: q, importe: 5, enviado: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}Z`, ...extra })),
  ...Array.from({ length: p }, (_, i) => ({ tipo, estado: 'perdida', cuota: q, importe: 5, enviado: `2026-12-02T00:00:${String(i % 60).padStart(2, '0')}Z`, ...extra }))];

test('especialista por tipo de ficha o por campo propio', () => {
  assert.equal(especialistaDe({ tipo: 'directo' }), 'P1T_2GOLES');
  assert.equal(especialistaDe({ tipo: 'valor' }), 'GRATIS_EMPATE');
  assert.equal(especialistaDe({ tipo: 'nba', especialista: 'NBA1' }), 'NBA1');
  assert.equal(especialistaDe({ tipo: 'raro' }), null);
});

test('z: CUSUM normalizada con la varianza binomial del modelo', () => {
  // 10 ganadas y 10 perdidas a cuota 2: beneficio 0 → z frente a 0 = 0
  const xs = Array.from({ length: 20 }, (_, i) => ({ q: 2, b: i % 2 ? 1 : -1 }));
  assert.equal(zFrente(xs, 0), 0);
  assert.ok(zFrente(xs, 0.05) < 0);
  // todo perdido con pocos picks: z finita (no se dispara por desviación de la muestra 0)
  assert.ok(Number.isFinite(zFrente([{ q: 2, b: -1 }, { q: 2, b: -1 }], 0)));
});

test('normal: pocos picks, aunque pierda, no se toca nada', () => {
  const s = saludEspecialistas(picks('directo', 2, 8, 1.8));
  assert.equal(s.P1T_2GOLES.n, 10); assert.equal(s.P1T_2GOLES.decision, 'normal'); assert.equal(s.P1T_2GOLES.factor, 1);
  // todos los de la cartera aparecen aunque no tengan picks
  for (const k of Object.keys(CARTERA)) assert.ok(s[k]);
  assert.equal(s.NFL_VIENTO.n, 0); assert.equal(s.NFL_VIENTO.roi, null);
});

test('normal: rinde como se esperaba', () => {
  const s = saludEspecialistas(picks('directo', 30, 30, 2.04));
  assert.equal(s.P1T_2GOLES.decision, 'normal'); assert.ok(Math.abs(s.P1T_2GOLES.roi - 0.02) < 1e-9);
});

test('nulas, pendientes y sin resultado no cuentan', () => {
  const s = saludEspecialistas([...picks('tenis', 1, 1, 2), { tipo: 'tenis', estado: 'nula', cuota: 2 }, { tipo: 'tenis', estado: 'pendiente', cuota: 2 }, { tipo: 'tenis', estado: 'sin_resultado', cuota: 2 }]);
  assert.equal(s.TENIS_ATP.n, 2);
});

test('reducir: 35 picks claramente por debajo del estudio (pero sin llegar a pausa)', () => {
  const s = saludEspecialistas(picks('nba', 12, 23, 1.87)).NBA2_K2;
  assert.equal(s.n, 35); assert.ok(s.zE < -1.5, `zE ${s.zE}`);
  assert.equal(s.decision, 'reducir'); assert.equal(s.factor, 0.5);
});

test('reducir: CLV medio por debajo de −2 % con 20 picks aunque el balance vaya bien', () => {
  const s = saludEspecialistas(picks('esports', 12, 10, 2, { clv_sm: -0.04 })).ESPORTS;
  assert.equal(s.nClv, 22); assert.ok(s.clv < -0.02); assert.equal(s.decision, 'reducir'); assert.match(s.motivo, /cierre/);
  // con menos de 20 CLV no actúa
  assert.equal(saludEspecialistas(picks('esports', 10, 8, 2, { clv_sm: -0.04 })).ESPORTS.decision, 'normal');
  // el CLV de Pinnacle de los empates también cuenta
  assert.equal(saludEspecialistas(picks('empate', 6, 16, 3.5, { clv: -0.05 })).GRATIS_EMPATE.decision, 'reducir');
});

test('pausar: 60 picks perdiendo de forma clara', () => {
  const s = saludEspecialistas(picks('directo', 20, 40, 1.8)).P1T_2GOLES;
  assert.ok(s.z0 < -2); assert.equal(s.decision, 'pausar'); assert.equal(s.factor, 0);
  // los picks en papel siguen contando (vuelve a normal cuando mejora)
  const mejor = saludEspecialistas([...picks('directo', 20, 40, 1.8), ...picks('directo', 45, 15, 1.8, { papel: true, importe: 0 })]).P1T_2GOLES;
  assert.equal(mejor.decision, 'normal');
});

test('árbitros: los avisos de antes de la lista no juzgan la regla nueva', () => {
  const xs = (enviado) => picks('ncaab', 5, 40, 1.6, { mercado: 1.7, enviado });
  assert.equal(saludEspecialistas(xs('2026-12-30T20:00:00Z')).NCAAB_ARBITROS.n, 0); assert.equal(saludEspecialistas(xs('2027-01-03T20:00:00Z')).NCAAB_ARBITROS.n, 45);
});

test('subir: 40 picks reales con z de 1 o más, y el importe pasa de 50 a 100 €', async () => {
  const M = { mercado: 1.7 };   // precio de mercado al avisar: llega a la mínima
  assert.equal(saludEspecialistas(picks('descanso', 32, 12, 1.6, { mercado: 1.4 })).NCAAB_DESCANSO.decision, 'normal');   // no pagaba la mínima: no cuenta para subir
  const s = saludEspecialistas(picks('descanso', 32, 12, 1.6, M)).NCAAB_DESCANSO;
  assert.ok(s.z0 >= 1); assert.equal(s.decision, 'subir'); assert.equal(s.factor, 1);
  assert.equal(saludEspecialistas(picks('descanso', 29, 10, 1.6, M)).NCAAB_DESCANSO.decision, 'normal');      // 39 picks: aún no
  assert.equal(saludEspecialistas(picks('descanso', 27, 17, 1.6, M)).NCAAB_DESCANSO.decision, 'normal');      // 44 picks sin ganar claro: no
  assert.equal(saludEspecialistas(picks('descanso', 32, 12, 1.6, { ...M, clv_sm: -0.01 })).NCAAB_DESCANSO.decision, 'normal');   // pierde contra el cierre: no
  assert.equal(saludEspecialistas(picks('descanso', 32, 12, 1.6, { ...M, papel: true, importe: 0 })).NCAAB_DESCANSO.decision, 'normal');   // en papel no cuenta para subir
  assert.equal(saludEspecialistas([...picks('descanso', 20, 10, 1.6, M), ...picks('descanso', 20, 2, 1.6, { ...M, papel: true, importe: 0 })]).NCAAB_DESCANSO.decision, 'normal');
  const { confianza, stakeValor } = await import('../src/plan.mjs'), ant = [process.env.APUESTA_MIN, process.env.APUESTA_MAX]; process.env.APUESTA_MIN = '50'; process.env.APUESTA_MAX = '100';
  try {
    fijarSalud({}); assert.equal(confianza('NCAAB_DESCANSO'), 'NORMAL'); assert.equal(stakeValor('NCAAB_DESCANSO', 0.05, 1.6), 50);
    aplicarSalud({ NCAAB_DESCANSO: s }); assert.equal(confianza('NCAAB_DESCANSO'), 'ALTA'); assert.equal(stakeValor('NCAAB_DESCANSO', 0.05, 1.6), 100);
    assert.equal(textoSalud({ NFL_VIENTO: { ...s, especialista: 'NFL_VIENTO' } }), '');      // no se anuncia en Telegram
  } finally { fijarSalud({}); for (const [k, v] of [['APUESTA_MIN', ant[0]], ['APUESTA_MAX', ant[1]]]) { if (v == null) delete process.env[k]; else process.env[k] = v; } }
});

test('el multiplicador llega a los importes: reducir = mitad, pausar = 0', () => {
  const env = { ...process.env }; delete process.env.APUESTA_MIN; delete process.env.APUESTA_MAX;
  try {
    fijarSalud({});
    const base = stakeValor('NBA2_K2', 0.03, 1.87, 400), dir = stakeDirecto(400);
    aplicarSalud(saludEspecialistas([...picks('nba', 12, 23, 1.87), ...picks('directo', 20, 40, 1.8)]));
    assert.equal(stakeValor('NBA2_K2', 0.03, 1.87, 400), Math.max(0.5, Math.round(base * 0.5 * 2) / 2));
    assert.equal(stakeDirecto(400), 0); assert.ok(enPausa('P1T_2GOLES'));
    assert.equal(stakeValor('TENIS_ATP', 0.05, 2.5, 400) > 0, true);
    // con horquilla 50-100: nunca menos del mínimo (50 €)
    process.env.APUESTA_MIN = '50'; process.env.APUESTA_MAX = '100';
    fijarSalud({}); const h = stakeValor('NBA2_K2', 0.03, 1.87, 20000);
    aplicarSalud(saludEspecialistas(picks('nba', 12, 23, 1.87)));
    assert.equal(stakeValor('NBA2_K2', 0.03, 1.87, 20000), 50); assert.equal(h, 50);
  } finally { fijarSalud({}); process.env.APUESTA_MIN = env.APUESTA_MIN; process.env.APUESTA_MAX = env.APUESTA_MAX; if (env.APUESTA_MIN === undefined) delete process.env.APUESTA_MIN; if (env.APUESTA_MAX === undefined) delete process.env.APUESTA_MAX; }
});

test('resumen: los picks de un especialista en pausa se apartan a papel', () => {
  try {
    aplicarSalud(saludEspecialistas(picks('tenis', 20, 40, 2)));
    const r = apartarPausados({ nba: [{ id: 1 }], empates: [], esports: [], tenis: [{ id: 2 }, { id: 3 }], descartadas: 0 });
    assert.deepEqual(r.sel.tenis, []); assert.equal(r.papel.tenis.length, 2); assert.equal(r.sel.nba.length, 1); assert.equal(r.nPapel, 2);
  } finally { fijarSalud({}); }
});

test('texto de la mañana: línea por especialista no normal y línea compacta', () => {
  const s = saludEspecialistas([...picks('directo', 20, 40, 1.8), ...picks('nba', 12, 23, 1.87), ...picks('tenis', 3, 2, 2)]);
  // a Telegram solo va el método con dinero que no está normal (el directo), sin NBA, tenis ni línea de salud
  const tg = textoSalud(s);
  assert.match(tg, /EN PAUSA/); assert.doesNotMatch(tg, /NBA|Tenis|Salud|Lab/); assert.equal(tg.split('\n').length, 1);
  assert.equal(textoSalud(saludEspecialistas([])), '');
  const t = textoSalud(s, true);
  assert.match(t, /EN PAUSA/); assert.match(t, /vuelve a 50 €/);
  assert.match(t, /Salud: P1T ⏸️ 60 · NBA ⚠️ 35 · Tenis ✅ 5 · Empates ✅ · Esports ✅ · NFL ✅/);
  assert.equal(t.split('\n').length, 3);
  // todo normal: solo la línea compacta
  assert.equal(textoSalud(saludEspecialistas([]), true).split('\n').length, 1);
});

test('la racha mala no cuenta los picks en papel', () => {
  const recs = picks('directo', 0, 12, 2, { papel: true, importe: 0 });
  assert.equal(rachaMala(recs), null);
});

test('ventaja esperada definida para toda la cartera', () => {
  for (const k of Object.keys(CARTERA)) assert.ok(Number.isFinite(ROI_ESPERADO[k]));
});
