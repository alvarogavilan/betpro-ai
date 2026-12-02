// picks_gratis_borrador.mjs — BORRADOR (destino previsto: radar-betfair/src/picks-gratis.mjs). Sin API de pago.
//
// Qué hace: lee el fixtures.csv gratuito de football-data.co.uk (cuotas "de apertura" del martes/viernes),
// calcula rasgos con un historial LOCAL de resultados (CSV de temporada de football-data: mmz4281/<temp>/<div>.csv),
// aplica el modelo exportado (modelo_gratis.json: LightGBM + ridge que predicen el CIERRE justo 1X2) y selecciona
// EMPATES en Bet365 a la cuota de apertura cuando  valor = B365D × p_cierre_pred(D) − 1 ≥ umbral (0 por defecto).
//
// Todas las funciones exportadas son puras (sin red ni disco). La CLI sólo lee ficheros locales:
//   node picks_gratis_borrador.mjs --fixtures fixtures.csv --historial dir_con_csv [--modelo modelo_gratis.json] [--union] [--umbral 0]
// Descarga (fuera de este script, p. ej. cron martes y viernes 18:00 UK):
//   curl -sO https://www.football-data.co.uk/fixtures.csv
//   curl -s https://www.football-data.co.uk/mmz4281/2627/E0.csv -o hist/E0_2627.csv   (una por liga y temporada; las pasadas no cambian)
// Tests: node --test picks_gratis_borrador.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ------------------------------------------------------------------ utilidades
export const lg = (p) => {
  if (p === null || p === undefined || Number.isNaN(p)) return NaN;
  const q = Math.min(Math.max(p, 1e-4), 1 - 1e-4);
  return Math.log(q / (1 - q));
};
export const sg = (x) => 1 / (1 + Math.exp(-x));
const num = (v) => {
  if (v === null || v === undefined) return NaN;
  if (typeof v === "number") return v;
  const s = String(v).trim();
  if (s === "") return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
/** de-vig proporcional: devuelve {p:[...], or} (NaN si falta alguna cuota) */
export function devig(...odds) {
  const o = odds.map(num);
  if (o.some((x) => !(x > 0))) return { p: o.map(() => NaN), or: NaN };
  const inv = o.map((x) => 1 / x);
  const s = inv.reduce((a, b) => a + b, 0);
  return { p: inv.map((x) => x / s), or: s };
}

/** CSV simple (football-data no usa comillas con comas internas, pero se toleran comillas). Quita BOM. */
export function parseCsv(text) {
  const t = text.replace(/^﻿/, "").replace(/\r/g, "");
  const lines = t.split("\n").filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const split = (l) => {
    const out = []; let cur = ""; let q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const c = split(l); const o = {};
    head.forEach((h, i) => { if (h) o[h] = c[i] === undefined ? "" : c[i].trim(); });
    return o;
  });
}

/** "dd/mm/yyyy" o "dd/mm/yy" -> número de día UTC */
const DAY = 86400000;
export function diaNum(s) {
  const m = String(s).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return NaN;
  let y = +m[3]; if (y < 100) y += 2000;
  return Math.round(Date.UTC(y, +m[2] - 1, +m[1]) / DAY);
}
const fechaDeDia = (d) => new Date(d * DAY);
export function temporada(dia) {
  const f = fechaDeDia(dia); const y = f.getUTCFullYear();
  return f.getUTCMonth() + 1 >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}
const isoDia = (d) => fechaDeDia(d).toISOString().slice(0, 10);

// ------------------------------------------------------------------ historial: Elo + forma (réplica de construir.historia)
export function estadoVacio(params) {
  return { p: params, elo: new Map(), ew: new Map(), last: new Map(), nseas: new Map(), seasOf: new Map() };
}
const eloDe = (E, t) => (E.elo.has(t) ? E.elo.get(t) : (E.elo.size ? E.p.elo.NEW : E.p.elo.INIT));

/** rasgos pre-partido de un equipo (lado 'h' o 'a') */
export function rasgosEquipo(E, t, dia, seas, side) {
  const o = {};
  o[`elo_${side}`] = eloDe(E, t);
  o[`rest_${side}`] = E.last.has(t) ? dia - E.last.get(t) : NaN;
  o[`np_${side}`] = E.seasOf.get(t) === seas ? (E.nseas.get(t) || 0) : 0;
  const w = E.ew.get(t);
  for (const k of ["gf", "ga", "sf", "sa", "pts", "drift"]) {
    o[`${k}_${side}`] = w && w[k] !== null && w[k] !== undefined ? w[k] : NaN;
  }
  return o;
}

/** actualiza el estado con un partido jugado (fila de CSV de football-data) */
export function actualizar(E, r) {
  const gh = num(r.FTHG), ga = num(r.FTAG);
  if (Number.isNaN(gh) || Number.isNaN(ga)) return;
  const h = r.HomeTeam, a = r.AwayTeam, dia = r._dia, seas = r._seas;
  const { K, HFA } = E.p.elo;
  const eh = eloDe(E, h), ea = eloDe(E, a);
  const expH = 1 / (1 + 10 ** (-(eh + HFA - ea) / 400));
  const sH = gh > ga ? 1 : gh === ga ? 0.5 : 0;
  const mult = gh !== ga ? Math.log(Math.abs(gh - ga) + 1) + 1 : 1;
  const delta = K * mult * (sH - expH);
  E.elo.set(h, eh + delta); E.elo.set(a, ea - delta);
  let drH = null, drA = null;
  const op = devig(r.AvgH, r.AvgD, r.AvgA), cl = devig(r.AvgCH, r.AvgCD, r.AvgCA);
  if (!Number.isNaN(op.or) && !Number.isNaN(cl.or)) {
    drH = lg(cl.p[0]) - lg(op.p[0]); drA = lg(cl.p[2]) - lg(op.p[2]);
  }
  const sh = Number.isNaN(num(r.HST)) ? null : num(r.HST);
  const sa = Number.isNaN(num(r.AST)) ? null : num(r.AST);
  const ewk = E.p.ew;
  for (const [t, gf, gA, sf, sA, pts, dr] of [
    [h, gh, ga, sh, sa, gh > ga ? 3 : gh === ga ? 1 : 0, drH],
    [a, ga, gh, sa, sh, ga > gh ? 3 : gh === ga ? 1 : 0, drA]]) {
    const nw = { gf, ga: gA, sf, sa: sA, pts, drift: dr };
    const w = E.ew.get(t);
    if (!w) E.ew.set(t, { ...nw });
    else for (const [k, v] of Object.entries(nw)) {
      if (v === null) continue;
      w[k] = w[k] === null || w[k] === undefined ? v : (1 - ewk) * w[k] + ewk * v;
    }
    E.last.set(t, dia);
    if (E.seasOf.get(t) !== seas) { E.seasOf.set(t, seas); E.nseas.set(t, 0); }
    E.nseas.set(t, E.nseas.get(t) + 1);
  }
}

const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
/** ordena como Python: fecha, hora, liga, local */
export function prepararHistorial(rows) {
  return rows
    .map((r) => ({ ...r, _dia: diaNum(r.Date), _seas: r.Season || temporada(diaNum(r.Date)) }))
    .filter((r) => Number.isFinite(r._dia) && r.HomeTeam && r.AwayTeam)
    .sort((x, y) => x._dia - y._dia || cmp(x.Time || "", y.Time || "") || cmp(x.Div || "", y.Div || "") || cmp(x.HomeTeam, y.HomeTeam));
}

/** recorre el historial; devuelve el estado final y (opcional) los rasgos pre-partido de cada fila */
export function construirEstado(rows, params, { conRasgos = false } = {}) {
  const E = estadoVacio(params);
  const rasgos = [];
  for (const r of prepararHistorial(rows)) {
    if (conRasgos) rasgos.push({ ...rasgosEquipo(E, r.HomeTeam, r._dia, r._seas, "h"), ...rasgosEquipo(E, r.AwayTeam, r._dia, r._seas, "a") });
    actualizar(E, r);
  }
  return { E, rasgos };
}

// ------------------------------------------------------------------ rasgos del partido (réplica de modelar.feats)
export function rasgosPartido(fx, E) {
  const dia = diaNum(fx.Date), seas = temporada(dia);
  const b = devig(fx.B365H, fx.B365D, fx.B365A), v = devig(fx.AvgH, fx.AvgD, fx.AvgA), m = devig(fx.MaxH, fx.MaxD, fx.MaxA);
  const X = {};
  ["H", "D", "A"].forEach((s, i) => {
    X[`lavg${s}`] = lg(v.p[i]); X[`d365${s}`] = lg(b.p[i]) - lg(v.p[i]); X[`dmax${s}`] = lg(m.p[i]) - lg(v.p[i]);
  });
  X.or365 = b.or; X.oravg = v.or; X.ormax = m.or;
  const bo = devig(fx["B365>2.5"], fx["B365<2.5"]), vo = devig(fx["Avg>2.5"], fx["Avg<2.5"]), mo = devig(fx["Max>2.5"], fx["Max<2.5"]);
  X.lavgO = lg(vo.p[0]); X.d365O = lg(bo.p[0]) - lg(vo.p[0]); X.dmaxO = lg(mo.p[0]) - lg(vo.p[0]); X.oravgou = vo.or;
  const bah = devig(fx.B365AHH, fx.B365AHA), vah = devig(fx.AvgAHH, fx.AvgAHA);
  X.ahl = num(fx.AHh); X.lavgAHH = lg(vah.p[0]); X.d365AHH = lg(bah.p[0]) - lg(vah.p[0]);
  const th = rasgosEquipo(E, fx.HomeTeam, dia, seas, "h"), ta = rasgosEquipo(E, fx.AwayTeam, dia, seas, "a");
  const pe = 1 / (1 + 10 ** (-(th.elo_h + E.p.elo.HFA - ta.elo_a) / 400));
  X.elo_d = (th.elo_h - ta.elo_a) / 100;
  X.elo_vs_mkt = lg(pe) - lg(v.p[0] + 0.5 * v.p[1]);
  for (const k of ["gf", "ga", "sf", "sa", "pts", "drift"]) { X[`${k}_h`] = th[`${k}_h`]; X[`${k}_a`] = ta[`${k}_a`]; }
  const clip = (x) => (Number.isNaN(x) ? NaN : Math.min(Math.max(x, 0), 30));
  X.rest_h = clip(th.rest_h); X.rest_a = clip(ta.rest_a);
  X.np_h = th.np_h; X.np_a = ta.np_a;
  const f = fechaDeDia(dia);
  X.dow = (f.getUTCDay() + 6) % 7; X.month = f.getUTCMonth() + 1;
  const hh = parseInt(String(fx.Time || "").slice(0, 2), 10); X.hour = Number.isFinite(hh) ? hh : NaN;
  X.mid = [0, 1, 2, 3].includes(X.dow) ? 1 : 0;
  return { X, qavg: v.p, q365: b.p, dia, seas };
}

// ------------------------------------------------------------------ modelos
/** evalúa un árbol compacto: hoja = número; nodo = [feat, umbral|cats, default_left, missing_type, izq, der] */
export function evalArbol(node, x) {
  while (Array.isArray(node)) {
    const [fi, thr, dl, mt, L, R] = node;
    let v = x[fi];
    let left;
    if (Array.isArray(thr)) { // categórica
      left = Number.isFinite(v) && v >= 0 && thr.includes(Math.trunc(v));
    } else {
      const isNan = v === null || v === undefined || Number.isNaN(v);
      if (mt === "NaN" && isNan) left = dl === 1;
      else if (mt === "Zero" && (isNan || v === 0)) left = dl === 1;
      else { if (isNan) v = 0; left = v <= thr; }
    }
    node = left ? L : R;
  }
  return node;
}
export function predLgb(m, X, div) {
  const x = m.features.map((f) => (f === "div" ? m.div_categorias.indexOf(div) : X[f]));
  const xx = x.map((v, i) => (m.features[i] === "div" && v < 0 ? NaN : v));
  let s = 0;
  for (const t of m.arboles) s += evalArbol(t, xx);
  return s;
}
export function predRidge(m, X) {
  let s = m.intercept;
  m.cols.forEach((c, i) => {
    let z;
    if (c.endsWith("_na") && !(c in X)) {
      const base = c.slice(0, -3); const v = X[base];
      z = v === null || v === undefined || Number.isNaN(v) ? 1 : 0;
    } else {
      let v = X[c];
      if (v === null || v === undefined || Number.isNaN(v)) v = m.med[c] === null || m.med[c] === undefined ? NaN : m.med[c];
      z = v;
    }
    let zs = (z - m.mu[i]) / m.sd[i];
    if (Number.isNaN(zs)) zs = 0;
    s += m.coef[i] * zs;
  });
  return s;
}
/** probabilidades de cierre justo previstas [H,D,A] para 'lgb' o 'ridge' */
export function probCierre(modelo, X, qavg, div, tipo = "lgb") {
  const raw = ["H", "D", "A"].map((s, i) => {
    const L = modelo.lados[s];
    const d = tipo === "lgb" ? predLgb(L.lgb, X, div) : predRidge(L.ridge, X);
    return sg(lg(qavg[i]) + d);
  });
  const t = raw[0] + raw[1] + raw[2];
  return raw.map((r) => r / t);
}

// ------------------------------------------------------------------ selección
/**
 * fixtures: filas de fixtures.csv; E: estado del historial; opts: {umbral=0, union=false, cuotaMax=Infinity}
 * Devuelve picks ordenados por fecha/hora.
 */
export function seleccionarPicks(fixtures, E, modelo, opts = {}) {
  const umbral = opts.umbral ?? modelo.regla.umbral ?? 0;
  const union = !!opts.union;
  const ligas = new Set(modelo.regla.ligas);
  const out = [];
  for (const fx of fixtures) {
    if (!ligas.has(fx.Div)) continue;
    const o = num(fx.B365D);
    if (!(o > 1)) continue;
    const { X, qavg, dia } = rasgosPartido(fx, E);
    if (qavg.some((p) => Number.isNaN(p))) continue;
    const pl = probCierre(modelo, X, qavg, fx.Div, "lgb")[1];
    const pr = union ? probCierre(modelo, X, qavg, fx.Div, "ridge")[1] : NaN;
    const p = union ? Math.max(pl, pr) : pl;
    const valor = o * p - 1;
    if (valor >= umbral) {
      out.push({ fecha: isoDia(dia), hora: fx.Time || "", liga: fx.Div, local: fx.HomeTeam, visitante: fx.AwayTeam,
                 mercado: "1X2", seleccion: "Empate", cuota: o, cuotaMinima: +(1 / p).toFixed(2),
                 pCierre: +p.toFixed(4), pApertura: +qavg[1].toFixed(4), valor: +valor.toFixed(4) });
    }
  }
  return out.sort((a, b) => cmp(a.fecha + a.hora, b.fecha + b.hora));
}

const NOMBRE_LIGA = { E0: "Premier", E1: "Championship", E2: "League One", E3: "League Two", EC: "National League",
  SC0: "Escocia 1", SC1: "Escocia 2", SC2: "Escocia 3", SC3: "Escocia 4", D1: "Bundesliga", D2: "2. Bundesliga",
  I1: "Serie A", I2: "Serie B", SP1: "LaLiga", SP2: "LaLiga 2", F1: "Ligue 1", F2: "Ligue 2", N1: "Eredivisie",
  B1: "Bélgica", P1: "Portugal", T1: "Turquía", G1: "Grecia" };

export function textoTelegram(picks, { stake = 100 } = {}) {
  if (!picks.length) return "⚽ Picks gratis (empates Bet365 apertura): hoy no hay ninguno con valor.";
  const l = [`⚽ Picks gratis — empate Bet365 a cuota de apertura (${picks.length})`, ""];
  for (const p of picks) {
    l.push(`• ${p.fecha} ${p.hora} · ${NOMBRE_LIGA[p.liga] || p.liga}`);
    l.push(`  ${p.local} – ${p.visitante}: EMPATE @ ${p.cuota.toFixed(2)} (mín. ${p.cuotaMinima.toFixed(2)}) · valor ${(100 * p.valor).toFixed(1)} % · ${stake} €`);
  }
  l.push("", "Regla: valor = cuota B365 × p(cierre previsto) − 1 ≥ 0. Si la cuota ya bajó de la mínima, no apostar.",
    "Aviso: ventaja histórica pequeña y en descenso (ver informe). Seguimiento con CLV.");
  return l.join("\n");
}

// ------------------------------------------------------------------ CLI (sólo ficheros locales)
function arg(name, def) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; }
async function main() {
  const DIR = path.dirname(fileURLToPath(import.meta.url));
  const modelo = JSON.parse(fs.readFileSync(arg("--modelo", path.join(DIR, "modelo_gratis.json")), "utf8"));
  const fixtures = parseCsv(fs.readFileSync(arg("--fixtures", "fixtures.csv"), "utf8"));
  const hdir = arg("--historial", null);
  let hist = [];
  if (hdir) for (const f of fs.readdirSync(hdir).filter((x) => x.endsWith(".csv"))) hist = hist.concat(parseCsv(fs.readFileSync(path.join(hdir, f), "latin1")));
  const params = { elo: modelo.elo, ew: modelo.ew };
  const { E } = construirEstado(hist, params);
  const picks = seleccionarPicks(fixtures, E, modelo, { union: process.argv.includes("--union"), umbral: arg("--umbral") ? +arg("--umbral") : undefined });
  if (process.argv.includes("--json")) console.log(JSON.stringify(picks, null, 1));
  else console.log(textoTelegram(picks));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
