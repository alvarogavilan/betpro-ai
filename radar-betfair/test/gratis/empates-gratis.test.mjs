// estos tests miden el importe base del especialista; el multiplicador del árbitro se prueba en arbitro.test.mjs
process.env.ESTRELLA_X = "1"; process.env.DOBLE_X = "1";
// node --test picks_gratis_borrador.test.mjs   (sin red)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCsv, devig, diaNum, temporada, construirEstado, rasgosPartido, probCierre, seleccionarPicks, textoTelegram,
  estadoVacio, evalArbol,
} from "../../src/gratis/modelo-empates.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const modelo = JSON.parse(fs.readFileSync(path.join(DIR, "../../src/gratis/modelo_gratis.json"), "utf8"));
const ref = JSON.parse(fs.readFileSync(path.join(DIR, "referencia_autotest.json"), "utf8"));
const hs = JSON.parse(fs.readFileSync(path.join(DIR, "historia_sintetica.json"), "utf8"));
const params = { elo: modelo.elo, ew: modelo.ew };
const close = (a, b, tol) => (a === null || Number.isNaN(a)) ? (b === null || Number.isNaN(b)) : Math.abs(a - b) <= tol;

test("parseCsv quita BOM y lee columnas con '>'", () => {
  const r = parseCsv("﻿Div,Date,B365>2.5\r\nE0,01/12/2026,1.73\r\n");
  assert.equal(r.length, 1); assert.equal(r[0].Div, "E0"); assert.equal(r[0]["B365>2.5"], "1.73");
});

test("devig, fechas y temporada", () => {
  const d = devig(2, 4, 4); assert.ok(Math.abs(d.p[0] - 0.5) < 1e-12); assert.ok(Math.abs(d.or - 1) < 1e-12);
  assert.ok(Number.isNaN(devig(2, "", 3).or));
  assert.equal(diaNum("01/12/2026"), diaNum("01/12/26"));
  assert.equal(temporada(diaNum("01/12/2026")), "2026-2027");
  assert.equal(temporada(diaNum("15/03/2026")), "2025-2026");
});

test("Elo y forma idénticos a Python (historia sintética)", () => {
  const rows = hs.map((h) => ({ ...h.partido, Season: "2025-2026" }));
  const { rasgos } = construirEstado(rows, params, { conRasgos: true });
  assert.equal(rasgos.length, hs.length);
  // historia_sintetica.json ya viene ordenada como Python (fecha, hora, liga, local); el orden JS es el mismo (sort estable)
  hs.forEach((h, i) => {
    for (const [k, v] of Object.entries(h.esperado)) assert.ok(close(rasgos[i][k], v, 1e-9), `${k}: ${rasgos[i][k]} vs ${v} (fila ${i})`);
  });
});

test("modelo exportado reproduce las predicciones de Python (50 filas reales del ciego)", () => {
  let maxErr = 0;
  for (const r of ref) {
    const X = Object.fromEntries(Object.entries(r.X).map(([k, v]) => [k, v === null ? NaN : v]));
    const pl = probCierre(modelo, X, r.qavg, r.div, "lgb");
    const pr = probCierre(modelo, X, r.qavg, r.div, "ridge");
    for (let i = 0; i < 3; i++) {
      maxErr = Math.max(maxErr, Math.abs(pl[i] - r.p_lgb[i]), Math.abs(pr[i] - r.p_ridge[i]));
    }
  }
  assert.ok(maxErr < 2e-5, `error máximo ${maxErr}`);
});

test("evalArbol: NaN va por defecto, categórica por pertenencia", () => {
  const t = [0, 1.5, 1, "NaN", 10, 20];
  assert.equal(evalArbol(t, [NaN]), 10); assert.equal(evalArbol(t, [2]), 20); assert.equal(evalArbol(t, [1]), 10);
  const c = [0, [1, 3], 0, "None", 5, 6];
  assert.equal(evalArbol(c, [3]), 5); assert.equal(evalArbol(c, [2]), 6); assert.equal(evalArbol(c, [NaN]), 6);
});

test("rasgosPartido de una fila de fixtures.csv tiene todas las columnas del modelo", () => {
  const fx = parseCsv(fs.readFileSync(path.join(DIR, "test_fixtures_muestra.csv"), "utf8"));
  const E = estadoVacio(params);
  const { X } = rasgosPartido(fx[0], E);
  for (const f of modelo.lados.D.lgb.features) if (f !== "div") assert.ok(f in X, f);
  assert.equal(X.dow, 1); // 01/12/2026 es martes
  assert.equal(X.hour, 20);
});

test("seleccionarPicks + texto Telegram (fixture de muestra, sin red)", () => {
  const fx = parseCsv(fs.readFileSync(path.join(DIR, "test_fixtures_muestra.csv"), "utf8"));
  const E = estadoVacio(params);
  const picks = seleccionarPicks(fx, E, modelo, { umbral: -1 });   // umbral -1: todos los partidos válidos
  assert.ok(picks.length >= 1);
  for (const p of picks) { assert.equal(p.seleccion, "Empate"); assert.ok(p.pCierre > 0.1 && p.pCierre < 0.5); }
  const txt = textoTelegram(picks.slice(0, 2));
  assert.match(txt, /EMPATE @/);
  assert.match(textoTelegram([]), /no hay ninguno/);
  // con umbral alto no hay picks
  assert.equal(seleccionarPicks(fx, E, modelo, { umbral: 5 }).length, 0);
});

test("mensaje y no repetir picks ya enviados", async () => {
  const { mensajePick, nuevos } = await import("../../src/picks-gratis.mjs");
  const p = { fecha: "2026-12-05", hora: "15:00", liga: "E1", local: "Leeds", visitante: "Hull", cuota: 3.6, cuotaMinima: 3.4, valor: 0.059 };
  assert.match(mensajePick(p), /EMPATE/); assert.match(mensajePick(p), /3\.40/);
  assert.equal(nuevos([p], { "2026-12-05|Leeds|Hull": 1 }).length, 0);
  assert.equal(nuevos([p], {}).length, 1);
});

// ---- plan del comité, liquidación y parte del día
import { stakeEur, textoParte, PESOS } from "../../src/plan.mjs";
import { liquidarPicks, mensajePick, hoyMadrid } from "../../src/picks-gratis.mjs";
test("plan: € por estrategia con banca 400 y 20.000", () => {
  assert.equal(stakeEur("GRATIS_EMPATE", 400), 1);
  assert.equal(stakeEur("NBA2_K2", 400), 2);
  assert.equal(stakeEur("P1T_2GOLES", 400), 3);
  assert.equal(stakeEur("NBA1", 20000), 150);
  assert.equal(stakeEur("desconocida", 100), 0.5);
  assert.ok(Object.values(PESOS).every((w) => w > 0 && w <= 2));
});
test("liquidar empates con resultados de football-data", () => {
  const act = [{ fecha: "2026-12-01", hora: "19:45", local: "Leeds", visitante: "Hull", cuota: 3.4, cuotaMinima: 3.3 },
    { fecha: "2026-12-01", hora: "20:00", local: "Bolton", visitante: "Wigan", cuota: 3.2, cuotaMinima: 3.1 },
    { fecha: "2026-12-05", hora: "15:00", local: "A", visitante: "B", cuota: 3.3, cuotaMinima: 3.2 }];
  const hist = [{ Date: "01/12/2026", HomeTeam: "Leeds", AwayTeam: "Hull", FTHG: "1", FTAG: "1" }, { Date: "01/12/26", HomeTeam: "Bolton", AwayTeam: "Wigan", FTHG: "2", FTAG: "0" }];
  const { quedan, cerrados } = liquidarPicks(act, hist, "2026-12-03", 1);
  assert.equal(quedan.length, 1); assert.equal(cerrados.length, 2);
  assert.deepEqual(cerrados.map((c) => [c.gano, c.pnl]), [[true, 2.4], [false, -1]]);
});
test("textos con € y parte del día", () => {
  const p = { fecha: "2026-12-05", hora: "15:00", liga: "E1", local: "Leeds", visitante: "Hull", cuota: 3.4, cuotaMinima: 3.3, valor: 0.02 };
  assert.match(mensajePick(p), /Apuesta: <b>1,50 €<\/b>\./); assert.doesNotMatch(mensajePick(p), /banca/);
  const t = textoParte({ fecha: "03/12/2026", activos: [p], bal: { ayer: [{ local: "Leeds", visitante: "Hull", goles: "1-1", gano: true, pnl: 2.4 }], n: 3, ganadas: 1, eur: 0.4 }, b: 400 });
  assert.match(t, /PARTE DEL DÍA/); assert.match(t, /empate ≥ <b>3,30<\/b>/); assert.doesNotMatch(t, /banca|min 20/); assert.match(t, /Acumulado: 1\/3/);
  assert.match(textoParte({ fecha: "x" }), /Hoy no hay empates con valor/);
  const h = hoyMadrid(new Date("2026-12-02T23:30:00Z")); assert.equal(h.iso, "2026-12-03"); assert.equal(h.hora, 0);
});
import { aprender, clvCierre } from "../../src/picks-gratis.mjs";
test("CLV frente al cierre de Pinnacle (o Betfair) y aprendizaje", () => {
  assert.equal(clvCierre(3.7, { PSCH: "2.0", PSCD: "3.4", PSCA: "4.0" }) > 0, true);
  assert.equal(clvCierre(3.4, { PSCH: "2.0", PSCD: "3.4", PSCA: "4.0" }) < 0, true);
  assert.equal(clvCierre(3.5, { BFECH: "2.1", BFECD: "3.6", BFECA: "3.9" }) != null, true);
  assert.equal(clvCierre(3.5, {}), null);
  const malo = Array.from({ length: 40 }, (_, i) => ({ liga: i % 2 ? "E1" : "SP2", clv: -0.03 + (i % 3) * 0.001 }));
  const a = aprender(malo); assert.equal(a.pausa, true); assert.deepEqual(a.ligasFuera, ["E1", "SP2"]);
  const bueno = Array.from({ length: 40 }, (_, i) => ({ liga: "E1", clv: i % 2 ? 0.04 : -0.01 }));
  const b = aprender(bueno); assert.equal(b.pausa, false); assert.deepEqual(b.ligasFuera, []);
  assert.match(textoParte({ fecha: "x", aprendizaje: a }), /EN PAUSA/);
  assert.match(textoParte({ fecha: "x", aprendizaje: b }), /→ activo/);
});

test('resumen único de la mañana: NBA + empates con pasos, cuota mínima e importe', async () => {
  const { textoResumen, ukAEspana } = await import('../../src/resumen.mjs');
  assert.equal(ukAEspana('05/12/2026', '15:00'), 'sáb 05/12 16:00');
  const t = textoResumen({ fecha: 'mié 02/12', b: 400,
    nba: [{ home_team: 'Lakers', away_team: 'Suns', start_time_utc: '2026-12-03T03:00:00Z', mercado: 'spread', lado: 'VISITANTE', linea: -4.5 }],
    empates: [{ fecha: '05/12/2026', hora: '15:00', liga: 'E1', local: 'Hull', visitante: 'Millwall', cuota: 3.5, cuotaMinima: 3.3 }],
    parte: { enJuego: 2, bal: { ayer: [], n: 0 }, aprendizaje: { n: 40, media: 0.02, pausa: false, ligasFuera: [] } } });
  assert.match(t, /<b>2 apuestas<\/b> \(6,50 € en total\)/);
  assert.doesNotMatch(t, /banca|Tope|min 20/);
  assert.match(t, /Suns \+4,5/);
  assert.match(t, /Hull – Millwall/);
  assert.match(t, /cuota ≥ <b>3,30<\/b>/);
  assert.match(t, /Championship/);
  assert.doesNotMatch(t, /Aprendizaje|papel|Esports liquidados/);
  const v = textoResumen({ fecha: 'x', b: 400, sinClaveNba: true });
  assert.match(v, /no hay apuestas antes del partido/);
  assert.doesNotMatch(v, /ESPN|banca/, 'sin picks de NBA no hace falta la nota de la línea pública');
});

test('el resumen se queda solo con las mejores apuestas por euros esperados', async () => {
  const { elegirMejores } = await import('../../src/resumen.mjs');
  const nba = [{ ev_prev: 0.05 }, { ev_prev: 0.01 }];
  const emp = [{ valor: 0.12 }, { valor: 0.02 }, { valor: 0.2 }];
  const r = elegirMejores(nba, emp, 3, 400);   // € esperados: nba 0,10 / 0,02 ; empates 0,12 / 0,02 / 0,20
  assert.deepEqual(r.empates.map((p) => p.valor), [0.2, 0.12]);
  assert.deepEqual(r.nba.map((p) => p.ev_prev), [0.05]);
  assert.equal(r.descartadas, 2);
});

test('importe según ventaja: más ventaja y menos cuota → más euros, con tope y mínimo', async () => {
  const { stakeValor } = await import('../../src/plan.mjs');
  assert.equal(stakeValor('NBA2_K2', 0.03, 1.87, 400), 4.5);
  assert.equal(stakeValor('NBA2_K2', 0.2, 1.87, 400), 8);          // tope 2 % de la banca
  assert.equal(stakeValor('GRATIS_EMPATE', 0.016, 3.6, 400), 1);
  assert.equal(stakeValor('GRATIS_EMPATE', 0.001, 5, 400), 0.5);    // mínimo
  assert.equal(stakeValor('NBA2_K2', 0.03, 1.87, 800), 9);          // escala con la banca
});

test('política definitiva: fuera los picks cuyo importe según ventaja no llega a 1 €', async () => {
  const { elegirMejores } = await import('../../src/resumen.mjs');
  const r = elegirMejores([], [{ valor: 0.002, cuota: 4.5 }, { valor: 0.03, cuota: 3.3 }], 99, 400);
  assert.equal(r.empates.length, 1); assert.equal(r.empates[0].valor, 0.03);
});

test('horquilla 50-100 €: base 1 € → 50, base 8 € → 100, reparto de la cartera, aviso de banca mínima', async () => {
  const { deBase, stakeValor, stakeDirecto, bancaMinima, fijarSalud } = await import('../../src/plan.mjs');
  const h = [50, 100];
  assert.equal(deBase(1, 5000, h), 50); assert.equal(deBase(8, 5000, h), 100); assert.equal(deBase(4.5, 5000, h), 75);
  // 22/12/2026: solo 50 o 100 € según la confianza; ALTA solo el viento NFL
  for (const e of ['NBA2_K2', 'TENIS_ATP', 'GRATIS_EMPATE', 'ESPORTS']) assert.equal(stakeValor(e, 0.2, 1.87, 5000, h), 50);
  assert.equal(stakeDirecto(5000, h), 50); assert.equal(stakeDirecto(5000, [100, 100]), 50); assert.equal(stakeValor('NFL_VIENTO', 0, 1.91, 5000, h), 100);
  fijarSalud({ NFL_VIENTO: { decision: 'reducir', factor: 0.5 }, P1T_2GOLES: { decision: 'pausar', factor: 0 } });
  assert.equal(stakeValor('NFL_VIENTO', 0, 1.91, 5000, h), 50); assert.equal(stakeDirecto(5000, h), 0); fijarSalud({});
  assert.equal(bancaMinima(h), 5000); assert.equal(bancaMinima(null), null);
  assert.equal(stakeValor('NBA2_K2', 0.03, 1.87, 400, null), 4.5);   // sin horquilla, como antes
});
