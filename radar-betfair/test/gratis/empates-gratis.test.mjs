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
