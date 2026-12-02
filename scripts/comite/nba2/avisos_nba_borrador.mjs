// avisos_nba_borrador.mjs — BORRADOR (no ejecutado contra la red, sin clave).
// Sistema de avisos NBA: captura la línea de APERTURA (total y hándicap) poco después de publicarse, calcula con el modelo
// exportado (modelo_nba_final.json, Ridge, sin Python) el movimiento previsto hasta el cierre y avisa de las 2 mejores
// apuestas del día en Bet365 si su línea/cuota sigue igual o mejor que la de apertura en la dirección prevista.
// Además registra (forward-test, sin apostar) el valor Bet365 vs Pinnacle justo antes del inicio.
//
// Uso:
//   node avisos_nba_borrador.mjs --autotest          (offline: recalcula features/predicciones y las compara con Python)
//   APISPORTS_KEY=... node avisos_nba_borrador.mjs --apertura   (sondeo de aperturas para la jornada de mañana, hora ET)
//   APISPORTS_KEY=... node avisos_nba_borrador.mjs --cierre     (foto pre-partido: CLV y Bet365 vs Pinnacle, forward-test)
//   APISPORTS_KEY=... node avisos_nba_borrador.mjs --resultados (añade resultados de ayer al historial)
// Presupuesto API-Basketball gratis: 100 peticiones/día. Plan: --apertura cada 30 min de 00:00 a 12:00 (hora España) ≈ 24-48
// peticiones; --cierre cada 30 min en la franja de inicios (00:00-04:30) ≈ 10-20; --resultados 1-2. Total < 80.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const F_MODELO = path.join(DIR, "modelo_nba_final.json");
const F_HIST = path.join(DIR, "historial_semilla_nba.json");      // historial de partidos con apertura/cierre/resultado
const F_ESTADO = path.join(DIR, "estado_avisos_nba.json");        // primeras líneas vistas, avisos enviados, forward-test
const API = "https://v1.basketball.api-sports.io";
const LIGA_NBA = 12;

// ---------------------------------------------------------------- utilidades puras
export function normCdf(x) {
  // Abramowitz-Stegun 7.1.26 (error < 1.5e-7)
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
export function km(geo, a, b) {
  const [la1, lo1] = geo[a], [la2, lo2] = geo[b], p = Math.PI / 180;
  const h = Math.sin((la2 - la1) * p / 2) ** 2 + Math.cos(la1 * p) * Math.cos(la2 * p) * Math.sin((lo2 - lo1) * p / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const DAY = 86400000;
const dayNum = (s) => Math.round(Date.parse(s.slice(0, 10) + "T00:00:00Z") / DAY);   // fecha ET "YYYY-MM-DD" -> nº de día
export function fechaET(isoUtc) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(isoUtc));
}
function solve(A, b) {               // eliminación gaussiana con pivoteo parcial (matrices ~31x31)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
// ratings ponderados: modo "diff" y = c + r_local - r_visitante ; modo "sum" y = c + r_local + r_visitante
export function ridgeRatings(games, w, y, lam, teams, modo) {
  const k = teams.length, idx = Object.fromEntries(teams.map((t, i) => [t, i]));
  const A = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0)), b = new Array(k + 1).fill(0);
  games.forEach((g, n) => {
    const x = new Map(); const h = idx[g.home_team], a = idx[g.away_team];
    x.set(h, (x.get(h) || 0) + 1); x.set(a, (x.get(a) || 0) + (modo === "diff" ? -1 : 1)); x.set(k, 1);
    for (const [i, vi] of x) { b[i] += w[n] * vi * y[n]; for (const [j, vj] of x) A[i][j] += w[n] * vi * vj; }
  });
  for (let i = 0; i < k; i++) A[i][i] += lam;
  const s = solve(A, b); return { r: Object.fromEntries(teams.map((t, i) => [t, s[i]])), c: s[k] };
}

// ---------------------------------------------------------------- features (réplica exacta de features.py + portafolio.py)
// hist: partidos JUGADOS (con marcador y líneas de apertura/cierre) ordenados por start_time_utc.
// g: partido objetivo con home_team, away_team, start_time_utc, date_et, season, open_spread_home, open_total.
export function calcularFeatures(g, hist, modelo) {
  const H = modelo.hiper, geo = modelo.geo, teams = Object.keys(geo).sort();
  const dt = dayNum(g.date_et), tg = Date.parse(g.start_time_utc);
  const past = hist.filter((p) => dayNum(p.date_et) < dt);
  const w = past.map((p) => 0.5 ** ((dt - dayNum(p.date_et)) / H.vida_media_dias) * (p.season !== g.season ? H.peso_temporada_previa : 1));
  const margin = (p) => p.home_score - p.away_score, pts = (p) => p.home_score + p.away_score;
  const mk = ridgeRatings(past, w, past.map((p) => -p.close_spread_home), H.lam_mercado, teams, "diff");
  const mo = ridgeRatings(past, w, past.map((p) => -p.open_spread_home), H.lam_mercado, teams, "diff");
  const pf = ridgeRatings(past, w, past.map(margin), H.lam_rendimiento, teams, "diff");
  const tk = ridgeRatings(past, w, past.map((p) => p.close_total), H.lam_mercado, teams, "sum");
  const tp = ridgeRatings(past, w, past.map(pts), H.lam_rendimiento, teams, "sum");
  const h = g.home_team, a = g.away_team;
  const mk_diff = mk.c + mk.r[h] - mk.r[a], mo_diff = mo.c + mo.r[h] - mo.r[a], pf_diff = pf.c + pf.r[h] - pf.r[a];
  const tk_sum = tk.c + tk.r[h] + tk.r[a], tp_sum = tp.c + tp.r[h] + tp.r[a];
  // Elo con margen (partidos anteriores en el tiempo)
  const elo = Object.fromEntries(teams.map((t) => [t, 1500])); let cur = null;
  const roll = (s) => { if (s !== cur) { for (const t of teams) elo[t] = 1500 + H.elo_regresion * (elo[t] - 1500); cur = s; } };
  for (const p of hist) {
    if (Date.parse(p.start_time_utc) >= tg) break;
    roll(p.season); const m = margin(p), d = elo[p.home_team] + H.elo_ventaja_local - elo[p.away_team];
    const ex = 1 / (1 + 10 ** (-d / 400)), mov = ((Math.abs(m) + 3) ** 0.8) / (7.5 + 0.006 * (m > 0 ? d : -d));
    const kk = H.elo_k * mov * ((m > 0 ? 1 : 0) - ex); elo[p.home_team] += kk; elo[p.away_team] -= kk;
  }
  roll(g.season); const elo_diff = elo[h] + H.elo_ventaja_local - elo[a];
  // por equipo: calendario y medias móviles (dentro de temporada)
  const equipo = (t) => {
    const gs = hist.filter((p) => (p.home_team === t || p.away_team === t) && Date.parse(p.start_time_utc) < tg);
    const prev = gs[gs.length - 1];
    const rest = prev && prev.season === g.season ? Math.min(dt - dayNum(prev.date_et), H.descanso_max) : H.descanso_max;
    const g4 = gs.filter((p) => dayNum(p.date_et) >= dt - 3).length, g7 = gs.filter((p) => dayNum(p.date_et) >= dt - 6).length;
    const travel = prev ? km(geo, prev.home_team, h) : 0, tz = prev ? Math.abs(geo[h][2] - geo[prev.home_team][2]) : 0;
    let rt = 0; for (const p of gs) rt = p.home_team === t ? 0 : rt + 1; rt = t === h ? 0 : rt + 1;
    const ses = gs.filter((p) => p.season === g.season);
    const v = (p) => { const hm = p.home_team === t, mv_sp = p.close_spread_home - p.open_spread_home, m = margin(p);
      return { mar: hm ? m : -m, ats_close: hm ? m + p.close_spread_home : -(m + p.close_spread_home), mvf: hm ? -mv_sp : mv_sp,
        mvt: p.close_total - p.open_total, totm: pts(p) - p.close_total, pf: hm ? p.home_score : p.away_score, pa: hm ? p.away_score : p.home_score }; };
    const vals = ses.map(v);
    const mean = (key, n, mn) => { const s = vals.slice(-n); return s.length >= mn ? s.reduce((q, x) => q + x[key], 0) / s.length : NaN; };
    const o = { rest, b2b: rest === 1 ? 1 : 0, g7, three_in_four: g4 >= 2 ? 1 : 0, travel, tz_shift: tz, road_trip: rt };
    for (const key of ["mar", "ats_close", "mvf", "mvt", "totm", "pf", "pa"]) o[`${key}_r10`] = mean(key, H.rolling_n, H.rolling_min);
    o.mvf_r30 = mean("mvf", 30, H.mvf_r30_min); return o;
  };
  const E = equipo(h), A = equipo(a);
  const z = (x) => (Number.isFinite(x) ? x : 0);
  const seasonStart = Math.min(...hist.filter((p) => p.season === g.season).map((p) => dayNum(p.date_et)), dt);
  const f = {
    gap_mk: -mk_diff - g.open_spread_home, gap_pf: -pf_diff - g.open_spread_home, gap_elo: -elo_diff / H.elo_div_puntos - g.open_spread_home,
    gap_mo: mk_diff - mo_diff, tgap_mk: tk_sum - g.open_total, tgap_pf: tp_sum - g.open_total,
    abs_open: Math.abs(g.open_spread_home), day_of_season: dt - seasonStart, open_total: g.open_total,
    b2b_any: E.b2b + A.b2b, h_rest: E.rest, a_rest: A.rest, h_travel: E.travel, a_travel: A.travel,
    mvt_r10_s: z(E.mvt_r10 + A.mvt_r10), totm_r10_s: z(E.totm_r10 + A.totm_r10),
    tgap_r10: z((E.pf_r10 + E.pa_r10 + A.pf_r10 + A.pa_r10) / 2 - g.open_total),
  };
  for (const c of ["mar_r10", "ats_close_r10", "mvf_r10", "mvf_r30", "travel", "tz_shift", "road_trip", "g7", "three_in_four", "b2b", "rest"])
    f[`${c}_d`] = z(E[c] - A[c]);
  return f;
}
export function predecir(f, m) { return m.intercepto + Object.entries(m.coef).reduce((s, [k, c]) => s + c * f[k], 0); }

// ---------------------------------------------------------------- regla de selección
// Devuelve el candidato de mayor EV del partido (total u hándicap), con la línea de apertura de referencia.
export function candidato(g, f, modelo) {
  const pt = predecir(f, modelo.mercados.total), ps = predecir(f, modelo.mercados.spread), q = modelo.cuota_supuesta;
  const evT = normCdf(Math.abs(pt) / modelo.sigma_total) * q - 1, evS = normCdf(Math.abs(ps) / modelo.sigma_spread) * q - 1;
  const base = { game: g, pred_total: pt, pred_spread: ps };
  if (evT >= evS) return { ...base, mercado: "total", lado: pt >= 0 ? "OVER" : "UNDER", linea_ref: g.open_total, cierre_previsto: g.open_total + pt, ev_prev: evT };
  // ps > 0: la línea se moverá a favor del local (el local se hará más favorito) -> apostar LOCAL a la apertura
  return { ...base, mercado: "spread", lado: ps >= 0 ? "LOCAL" : "VISITANTE", linea_ref: g.open_spread_home, cierre_previsto: g.open_spread_home - ps, ev_prev: evS };
}
// Probabilidad de acierto con la línea concreta de Bet365, suponiendo que el cierre previsto es la mediana del resultado.
export function probConLinea(c, linea, modelo) {
  if (c.mercado === "total") { const zz = (c.cierre_previsto - linea) / modelo.sigma_total; return c.lado === "OVER" ? normCdf(zz) : normCdf(-zz); }
  const zz = (linea - c.cierre_previsto) / modelo.sigma_spread;         // linea = hándicap del LOCAL
  return c.lado === "LOCAL" ? normCdf(zz) : normCdf(-zz);
}
// Top-K del día (forzado: siempre 1-2 por jornada) + comprobación de que Bet365 aún ofrece la apertura.
export function seleccionarDia(cands, bet365, pinnacleActual, modelo) {
  const K = modelo.top_k_por_dia, out = [];
  for (const c of [...cands].sort((x, y) => y.ev_prev - x.ev_prev)) {
    if (out.length >= K) break;
    const b = bet365[c.game.game_id]?.[c.mercado]; if (!b) continue;               // Bet365 aún no ha publicado
    const lineaB = c.mercado === "total" ? b.linea : b.linea_local;
    const cuota = c.mercado === "total" ? (c.lado === "OVER" ? b.over : b.under) : (c.lado === "LOCAL" ? b.local : b.visitante);
    // ¿el mercado ya se ha movido en la dirección prevista? (Pinnacle actual vs apertura de referencia)
    const pin = pinnacleActual[c.game.game_id]?.[c.mercado];
    const yaMovido = pin == null ? 0 : c.mercado === "total" ? (c.lado === "OVER" ? 1 : -1) * (pin.linea - c.linea_ref)
      : (c.lado === "LOCAL" ? -1 : 1) * (pin.linea_local - c.linea_ref);
    const p = probConLinea(c, lineaB, modelo), ev = p * cuota - 1;
    const ok = ev >= modelo.ev_minimo_alerta && cuota >= modelo.cuota_minima_bet365 && yaMovido <= modelo.max_mov_ya_producido_pts;
    out.push({ ...c, linea_bet365: lineaB, cuota_bet365: cuota, prob: p, ev_bet365: ev, ya_movido: yaMovido, apostar: ok });
  }
  return out;
}
export function textoAviso(s) {
  const g = s.game, lin = s.mercado === "total" ? `${s.lado} ${s.linea_bet365}` :
    `${s.lado === "LOCAL" ? g.home_team : g.away_team} ${s.lado === "LOCAL" ? fmt(s.linea_bet365) : fmt(-s.linea_bet365)}`;
  return `${s.apostar ? "APOSTAR" : "NO (línea/cuota ya peor)"} · ${g.away_team} @ ${g.home_team} (${g.start_time_utc}) · ${s.mercado.toUpperCase()} ${lin} ` +
    `a ${s.cuota_bet365} · cierre previsto ${s.cierre_previsto.toFixed(1)} · p=${(100 * s.prob).toFixed(1)}% EV=${(100 * s.ev_bet365).toFixed(1)}%`;
}
const fmt = (x) => (x > 0 ? `+${x}` : `${x}`);
// Forward-test 'Bet365 vs Pinnacle justo antes del inicio': EV de la cuota Bet365 frente a la prob. justa de Pinnacle (sin margen).
export function valorVsPinnacle(cuotaB365, cuotaPinA, cuotaPinB) {
  const ia = 1 / cuotaPinA, ib = 1 / cuotaPinB, pJusta = ia / (ia + ib);
  return { p_justa_pinnacle: pJusta, ev: pJusta * cuotaB365 - 1 };
}

// ---------------------------------------------------------------- parsing de la API (VERIFICAR nombres reales con una respuesta)
const ALIAS = { "LA Clippers": "Los Angeles Clippers", "L.A. Clippers": "Los Angeles Clippers", "L.A. Lakers": "Los Angeles Lakers" };
const equipoStd = (n) => ALIAS[n] || n;
export function parsearJuegos(resp) {
  return (resp.response || []).map((x) => ({
    api_id: x.id, start_time_utc: new Date(x.date).toISOString(), date_et: fechaET(x.date),
    home_team: equipoStd(x.teams.home.name), away_team: equipoStd(x.teams.away.name),
    home_score: x.scores?.home?.total ?? null, away_score: x.scores?.away?.total ?? null, estado: x.status?.short,
  }));
}
// Devuelve {api_game_id: {casa: {total:{linea,over,under}, spread:{linea_local,local,visitante}, ml:{local,visitante}}}}
// Si hay varias líneas alternativas se elige la principal (cuotas más equilibradas).
export function parsearOdds(resp, casas = ["Bet365", "Pinnacle"]) {
  const out = {};
  for (const o of resp.response || []) {
    const gid = o.game?.id; out[gid] = out[gid] || {};
    for (const bk of o.bookmakers || []) {
      const casa = casas.find((c) => bk.name?.toLowerCase().includes(c.toLowerCase())); if (!casa) continue;
      const r = (out[gid][casa] = out[gid][casa] || {});
      for (const bet of bk.bets || []) {
        const n = (bet.name || "").toLowerCase(), vals = bet.values || [];
        if (/^(over\/under|total)/.test(n) && !/(quarter|half|1st|2nd|3rd|4th)/.test(n)) {
          const pares = {}; for (const v of vals) { const m = /^(Over|Under)\s+([\d.]+)/i.exec(v.value); if (m) (pares[m[2]] = pares[m[2]] || {})[m[1].toLowerCase()] = +v.odd; }
          const best = Object.entries(pares).filter(([, p]) => p.over && p.under).sort((a, b) => Math.abs(a[1].over - a[1].under) - Math.abs(b[1].over - b[1].under))[0];
          if (best) r.total = { linea: +best[0], over: best[1].over, under: best[1].under };
        } else if (/(asian handicap|^handicap|point spread|spread)/.test(n) && !/(quarter|half|1st|2nd|3rd|4th)/.test(n)) {
          const pares = {}; for (const v of vals) { const m = /^(Home|Away)\s*([+-]?[\d.]+)/i.exec(v.value); if (!m) continue;
            const lh = m[1].toLowerCase() === "home" ? +m[2] : -m[2]; (pares[lh] = pares[lh] || {})[m[1].toLowerCase()] = +v.odd; }
          const best = Object.entries(pares).filter(([, p]) => p.home && p.away).sort((a, b) => Math.abs(a[1].home - a[1].away) - Math.abs(b[1].home - b[1].away))[0];
          if (best) r.spread = { linea_local: +best[0], local: best[1].home, visitante: best[1].away };
        } else if (/^(home\/away|moneyline|3way result)/.test(n)) {
          const hv = vals.find((v) => /^home$/i.test(v.value)), av = vals.find((v) => /^away$/i.test(v.value));
          if (hv && av) r.ml = { local: +hv.odd, visitante: +av.odd };
        }
      }
    }
  }
  return out;
}
const probJusta = (oh, oa) => (1 / oh) / (1 / oh + 1 / oa);

// ---------------------------------------------------------------- E/S (solo en main)
async function api(pathq, key) {
  const r = await fetch(`${API}${pathq}`, { headers: { "x-apisports-key": key } });
  if (!r.ok) throw new Error(`API ${r.status} ${pathq}`); return r.json();
}
async function apiPaginado(pathq, key) {               // /odds está paginado
  const first = await api(pathq, key), all = [...(first.response || [])];
  for (let p = 2; p <= (first.paging?.total || 1); p++) all.push(...((await api(`${pathq}&page=${p}`, key)).response || []));
  return { response: all };
}
const leer = (f, def) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : def);
const temporadaApi = (fecha) => { const y = +fecha.slice(0, 4), m = +fecha.slice(5, 7); return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`; };
const temporadaHist = (fecha) => { const s = temporadaApi(fecha); return `${s.slice(0, 4)}-${s.slice(7, 9)}`; };

async function modoApertura(key, modelo) {
  // Jornada objetivo: la de "mañana" en hora ET (las líneas NBA suelen aparecer ~20-24 h antes del salto inicial,
  // es decir de madrugada/primera hora de la mañana en España). Se repite cada 30 min hasta 12:00 (España).
  const est = leer(F_ESTADO, { primeras_lineas: {}, avisos: {}, forward: [] }), hist = leer(F_HIST, []);
  const hoyET = fechaET(new Date().toISOString()), objetivo = fechaET(new Date(Date.now() + DAY).toISOString());
  const out = [];
  for (const fecha of [hoyET, objetivo]) {
    const juegos = parsearJuegos(await api(`/games?league=${LIGA_NBA}&season=${temporadaApi(fecha)}&date=${fecha}&timezone=America/New_York`, key));
    const odds = parsearOdds(await apiPaginado(`/odds?league=${LIGA_NBA}&season=${temporadaApi(fecha)}&date=${fecha}`, key));
    const cands = [], b365 = {}, pinAct = {};
    for (const j of juegos) {
      const o = odds[j.api_id] || {}, ref = o.Pinnacle || o.Bet365; if (!ref?.total || !ref?.spread) continue;
      const id = String(j.api_id);
      // "apertura" = primera línea vista (Pinnacle si está; si no, Bet365). Se congela la primera vez.
      if (!est.primeras_lineas[id]) est.primeras_lineas[id] = { visto: new Date().toISOString(), casa: o.Pinnacle ? "Pinnacle" : "Bet365",
        open_total: ref.total.linea, open_spread_home: ref.spread.linea_local, open_home_win_prob: ref.ml ? probJusta(ref.ml.local, ref.ml.visitante) : null };
      const pl = est.primeras_lineas[id];
      const g = { game_id: id, ...j, season: temporadaHist(fecha), open_total: pl.open_total, open_spread_home: pl.open_spread_home };
      cands.push(candidato(g, calcularFeatures(g, hist, modelo), modelo));
      if (o.Bet365) b365[id] = o.Bet365; if (o.Pinnacle) pinAct[id] = o.Pinnacle;
    }
    for (const s of seleccionarDia(cands, b365, pinAct, modelo)) {
      const k = `${s.game.game_id}:${s.mercado}`; if (est.avisos[k]) continue;
      est.avisos[k] = { cuando: new Date().toISOString(), texto: textoAviso(s), linea: s.linea_bet365, cuota: s.cuota_bet365, lado: s.lado, apostar: s.apostar };
      out.push(textoAviso(s));
    }
  }
  fs.writeFileSync(F_ESTADO, JSON.stringify(est, null, 1));
  return out;   // enviar por Telegram/correo/notificación según la infraestructura existente
}
async function modoCierre(key) {
  // Foto pre-partido (≈30 min antes): (a) línea de cierre para medir CLV de los avisos; (b) FORWARD-TEST Bet365 vs Pinnacle.
  const est = leer(F_ESTADO, { primeras_lineas: {}, avisos: {}, forward: [] }), fecha = fechaET(new Date().toISOString());
  const juegos = parsearJuegos(await api(`/games?league=${LIGA_NBA}&season=${temporadaApi(fecha)}&date=${fecha}&timezone=America/New_York`, key));
  const odds = parsearOdds(await apiPaginado(`/odds?league=${LIGA_NBA}&season=${temporadaApi(fecha)}&date=${fecha}`, key));
  const ahora = Date.now();
  for (const j of juegos) {
    const min = (Date.parse(j.start_time_utc) - ahora) / 60000; if (min < 0 || min > 45) continue;
    const o = odds[j.api_id] || {}; if (!o.Bet365 || !o.Pinnacle) continue;
    const reg = { game: j.api_id, cuando: new Date().toISOString(), minutos_antes: Math.round(min), pin: o.Pinnacle, b365: o.Bet365, valor: {} };
    if (o.Bet365.ml && o.Pinnacle.ml) { reg.valor.ml_local = valorVsPinnacle(o.Bet365.ml.local, o.Pinnacle.ml.local, o.Pinnacle.ml.visitante);
      reg.valor.ml_visit = valorVsPinnacle(o.Bet365.ml.visitante, o.Pinnacle.ml.visitante, o.Pinnacle.ml.local); }
    if (o.Bet365.total && o.Pinnacle.total && o.Bet365.total.linea === o.Pinnacle.total.linea) {
      reg.valor.over = valorVsPinnacle(o.Bet365.total.over, o.Pinnacle.total.over, o.Pinnacle.total.under);
      reg.valor.under = valorVsPinnacle(o.Bet365.total.under, o.Pinnacle.total.under, o.Pinnacle.total.over); }
    est.forward.push(reg);
  }
  fs.writeFileSync(F_ESTADO, JSON.stringify(est, null, 1));
}
async function modoResultados(key) {
  // Añade al historial los partidos de ayer con apertura (primera línea vista) y cierre (última foto pre-partido de Pinnacle).
  const est = leer(F_ESTADO, { primeras_lineas: {}, avisos: {}, forward: [] }), hist = leer(F_HIST, []);
  const ayer = fechaET(new Date(Date.now() - DAY).toISOString());
  for (const j of parsearJuegos(await api(`/games?league=${LIGA_NBA}&season=${temporadaApi(ayer)}&date=${ayer}&timezone=America/New_York`, key))) {
    if (j.home_score == null || hist.some((h) => h.game_id === String(j.api_id))) continue;
    const pl = est.primeras_lineas[String(j.api_id)], cl = [...est.forward].reverse().find((f) => f.game === j.api_id)?.pin;
    if (!pl || !cl?.total || !cl?.spread) continue;
    hist.push({ game_id: String(j.api_id), date_et: j.date_et, start_time_utc: j.start_time_utc, season: temporadaHist(ayer), season_type: "regular",
      home_team: j.home_team, away_team: j.away_team, home_score: j.home_score, away_score: j.away_score,
      open_home_win_prob: pl.open_home_win_prob, close_home_win_prob: cl.ml ? probJusta(cl.ml.local, cl.ml.visitante) : null,
      open_spread_home: pl.open_spread_home, close_spread_home: cl.spread.linea_local, open_total: pl.open_total, close_total: cl.total.linea });
  }
  hist.sort((a, b) => a.start_time_utc.localeCompare(b.start_time_utc));
  fs.writeFileSync(F_HIST, JSON.stringify(hist));
}

// ---------------------------------------------------------------- autotest offline (sin red)
function autotest(modelo) {
  const hist = leer(F_HIST, []), ref = leer(path.join(DIR, "referencia_autotest.json"), []);
  const byId = Object.fromEntries(hist.map((h) => [h.game_id, h])); let maxF = 0, maxP = 0, peor = "";
  for (const r of ref) {
    const g = byId[r.game_id], f = calcularFeatures(g, hist, modelo);
    for (const [k, v] of Object.entries(r.feats)) { const e = Math.abs(f[k] - v); if (e > maxF) { maxF = e; peor = k; } }
    maxP = Math.max(maxP, Math.abs(predecir(f, modelo.mercados.total) - r.pred_total), Math.abs(predecir(f, modelo.mercados.spread) - r.pred_spread));
  }
  console.log(`autotest: ${ref.length} partidos · error máx. feature=${maxF.toExponential(2)} (${peor}) · error máx. predicción=${maxP.toExponential(2)} pts`);
  return maxP < 1e-3;
}

// ---------------------------------------------------------------- main
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const modelo = leer(F_MODELO, null), modo = process.argv[2];
  if (modo === "--autotest") process.exit(autotest(modelo) ? 0 : 1);
  const key = process.env.APISPORTS_KEY;
  if (!key) { console.log("Falta APISPORTS_KEY (no se incluye ninguna clave). Modos: --autotest | --apertura | --cierre | --resultados"); process.exit(0); }
  const run = { "--apertura": () => modoApertura(key, modelo), "--cierre": () => modoCierre(key), "--resultados": () => modoResultados(key) }[modo];
  if (!run) { console.log("Modo desconocido"); process.exit(1); }
  run().then((r) => r && r.forEach((t) => console.log(t))).catch((e) => { console.error(e.message); process.exit(1); });
}
