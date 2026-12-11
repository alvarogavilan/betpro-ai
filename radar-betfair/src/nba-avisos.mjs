// nba-avisos.mjs — Avisos NBA gratis por Telegram. Fuente de líneas y resultados (abstracción ctx.api):
//   · CON clave THE_ODDS_API_KEY: The Odds API (plan gratis: 500 créditos/mes), consenso Pinnacle/mediana de casas.
//   · SIN clave (o FUENTE_NBA=espn): ESPN público (site.api.espn.com, sin clave ni límite): línea de la casa que publica
//     ESPN (DraftKings), con su APERTURA real y la línea actual. Es la más parecida a los datos con que se validó la regla
//     (aperturas y cierres de casas de EE. UU.). Smarkets/Polymarket tienen NBA, pero solo precio actual, sin apertura.
//
// Regla del modelo (scripts/comite/nba2): cada día se eligen los 2 partidos con mayor EV previsto (total u hándicap) y se
// apuesta a la línea de APERTURA en la dirección del movimiento previsto hasta el cierre.
//
// Modos (node src/nba-avisos.mjs <modo> [estado.json]):
//   resultados  marcadores de los últimos 3 días (2 créditos): amplía el historial, liquida los avisos y manda el balance
//   apertura    cuotas de hoy (2 créditos): congela la apertura de cada partido, calcula el modelo y avisa de los 2 mejores
//   ambos       resultados y después apertura (lo que se lanza cada mañana)
//   cierre      foto de las líneas justo antes de los partidos (2 créditos): CLV de los avisos y línea de cierre para el
//               historial. Implementado pero NO programado por defecto (ver el informe y el workflow)
//   prueba      solo comprueba la fuente (con clave: /v4/sports, gratis) y manda «✅ Avisos NBA conectados»
// SIN_TELEGRAM=1: prueba en seco, enseña en el log lo que mandaría y no manda nada ni apunta en el libro.
//   autotest    sin red: compara features y predicciones con las de Python (referencia_autotest.json)
// Entorno: THE_ODDS_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (se limpian espacios y texto pegado de más).

import fs from 'node:fs';
import { fichaNba } from './ficha.mjs';
import { enviarTelegram } from './envio.mjs';
import { fileURLToPath } from 'node:url';

import { stakeEur, stakeValor, eur as eurPlan, banca } from './plan.mjs';
import { crearApiEspn } from './espn.mjs';
const DATOS = new URL('./datos/nba/', import.meta.url);
export const API = 'https://api.the-odds-api.com';
export const DEPORTE = 'basketball_nba';
// ≤ 10 casas en el parámetro bookmakers = 1 «región» → 2 mercados × 1 = 2 créditos por llamada a /odds
export const CASAS = ['pinnacle', 'betonlineag', 'lowvig', 'bovada', 'draftkings', 'fanduel', 'betmgm', 'williamhill_us', 'betrivers', 'marathonbet'];
export const MIN_CREDITOS = 40;
export const CUOTA_MINIMA = 1.87;          // cuota mínima para entrar en Bet365 (y cuota con la que se liquida en papel)
const DAY = 86400000;

// ---------------------------------------------------------------- utilidades puras (réplica del borrador validado)
export function normCdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
export function km(geo, a, b) {
  const [la1, lo1] = geo[a], [la2, lo2] = geo[b], p = Math.PI / 180;
  const h = Math.sin((la2 - la1) * p / 2) ** 2 + Math.cos(la1 * p) * Math.cos(la2 * p) * Math.sin((lo2 - lo1) * p / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const dayNum = (s) => Math.round(Date.parse(s.slice(0, 10) + 'T00:00:00Z') / DAY);
export function fechaET(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
export function temporada(fecha) { const y = +fecha.slice(0, 4), m = +fecha.slice(5, 7), a = m >= 8 ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, '0')}`; }
function solve(A, b) {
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
export function ridgeRatings(games, w, y, lam, teams, modo) {
  const k = teams.length, idx = Object.fromEntries(teams.map((t, i) => [t, i]));
  const A = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0)), b = new Array(k + 1).fill(0);
  games.forEach((g, n) => {
    const x = new Map(); const h = idx[g.home_team], a = idx[g.away_team];
    x.set(h, (x.get(h) || 0) + 1); x.set(a, (x.get(a) || 0) + (modo === 'diff' ? -1 : 1)); x.set(k, 1);
    for (const [i, vi] of x) { b[i] += w[n] * vi * y[n]; for (const [j, vj] of x) A[i][j] += w[n] * vi * vj; }
  });
  for (let i = 0; i < k; i++) A[i][i] += lam;
  const s = solve(A, b); return { r: Object.fromEntries(teams.map((t, i) => [t, s[i]])), c: s[k] };
}
const fin = (x) => x != null && Number.isFinite(x);

// Features: réplica exacta de features.py + portafolio.py (autotest: error < 1e-9). Única extensión: los partidos añadidos
// en producción pueden no tener líneas (sin foto de cierre o sin apertura); cada rating/media usa solo los partidos que
// tienen el dato que necesita. Con el historial completo (todas las líneas) el resultado es idéntico al de Python.
export function calcularFeatures(g, hist, modelo) {
  const H = modelo.hiper, geo = modelo.geo, teams = Object.keys(geo).sort();
  const dt = dayNum(g.date_et), tg = Date.parse(g.start_time_utc);
  const past = hist.filter((p) => dayNum(p.date_et) < dt);
  const peso = (p) => 0.5 ** ((dt - dayNum(p.date_et)) / H.vida_media_dias) * (p.season !== g.season ? H.peso_temporada_previa : 1);
  const rat = (games, y, lam, modo) => ridgeRatings(games, games.map(peso), games.map(y), lam, teams, modo);
  const margin = (p) => p.home_score - p.away_score, pts = (p) => p.home_score + p.away_score;
  const conSpread = past.filter((p) => fin(p.open_spread_home) && fin(p.close_spread_home));
  const conTotal = past.filter((p) => fin(p.close_total));
  const mk = rat(conSpread, (p) => -p.close_spread_home, H.lam_mercado, 'diff');
  const mo = rat(conSpread, (p) => -p.open_spread_home, H.lam_mercado, 'diff');
  const pf = rat(past, margin, H.lam_rendimiento, 'diff');
  const tk = rat(conTotal, (p) => p.close_total, H.lam_mercado, 'sum');
  const tp = rat(past, pts, H.lam_rendimiento, 'sum');
  const h = g.home_team, a = g.away_team;
  const mk_diff = mk.c + mk.r[h] - mk.r[a], mo_diff = mo.c + mo.r[h] - mo.r[a], pf_diff = pf.c + pf.r[h] - pf.r[a];
  const tk_sum = tk.c + tk.r[h] + tk.r[a], tp_sum = tp.c + tp.r[h] + tp.r[a];
  const elo = Object.fromEntries(teams.map((t) => [t, 1500])); let cur = null;
  const roll = (s) => { if (s !== cur) { for (const t of teams) elo[t] = 1500 + H.elo_regresion * (elo[t] - 1500); cur = s; } };
  for (const p of hist) {
    if (Date.parse(p.start_time_utc) >= tg) break;
    roll(p.season); const m = margin(p), d = elo[p.home_team] + H.elo_ventaja_local - elo[p.away_team];
    const ex = 1 / (1 + 10 ** (-d / 400)), mov = ((Math.abs(m) + 3) ** 0.8) / (7.5 + 0.006 * (m > 0 ? d : -d));
    const kk = H.elo_k * mov * ((m > 0 ? 1 : 0) - ex); elo[p.home_team] += kk; elo[p.away_team] -= kk;
  }
  roll(g.season); const elo_diff = elo[h] + H.elo_ventaja_local - elo[a];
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
    // null - número = número en JS: se fuerza NaN cuando falta una línea para que esa media lo ignore
    const vals = ses.map((p) => { const o = v(p); for (const k of ['ats_close', 'mvf']) if (!fin(p.close_spread_home) || (k === 'mvf' && !fin(p.open_spread_home))) o[k] = NaN;
      if (!fin(p.close_total) || !fin(p.open_total)) o.mvt = NaN; if (!fin(p.close_total)) o.totm = NaN; return o; });
    const mean = (key, n, mn) => { const s = vals.filter((x) => Number.isFinite(x[key])).slice(-n); return s.length >= mn ? s.reduce((q, x) => q + x[key], 0) / s.length : NaN; };
    const o = { rest, b2b: rest === 1 ? 1 : 0, g7, three_in_four: g4 >= 2 ? 1 : 0, travel, tz_shift: tz, road_trip: rt };
    for (const key of ['mar', 'ats_close', 'mvf', 'mvt', 'totm', 'pf', 'pa']) o[`${key}_r10`] = mean(key, H.rolling_n, H.rolling_min);
    o.mvf_r30 = mean('mvf', 30, H.mvf_r30_min); return o;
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
  for (const c of ['mar_r10', 'ats_close_r10', 'mvf_r10', 'mvf_r30', 'travel', 'tz_shift', 'road_trip', 'g7', 'three_in_four', 'b2b', 'rest'])
    f[`${c}_d`] = z(E[c] - A[c]);
  // detalle para la ficha del pick (no enumerable: no cambia los rasgos del modelo)
  Object.defineProperty(f, 'det', { value: { E, A, tk_sum, tp_sum, mk_diff, pf_diff, elo_diff }, enumerable: false });
  return f;
}
export function predecir(f, m) { return m.intercepto + Object.entries(m.coef).reduce((s, [k, c]) => s + c * f[k], 0); }

// Mejor mercado del partido (total u hándicap) con su EV previsto apostando a la apertura.
export function candidato(g, f, modelo) {
  const pt = predecir(f, modelo.mercados.total), ps = predecir(f, modelo.mercados.spread), q = modelo.cuota_supuesta;
  const evT = normCdf(Math.abs(pt) / modelo.sigma_total) * q - 1, evS = normCdf(Math.abs(ps) / modelo.sigma_spread) * q - 1;
  const aporte = (m) => Object.fromEntries(Object.entries(m.coef).map(([k, c]) => [k, c * f[k]]));
  const base = { game: g, pred_total: pt, pred_spread: ps, det: f.det };
  base.contrib = evT >= evS ? aporte(modelo.mercados.total) : aporte(modelo.mercados.spread);
  if (evT >= evS) return { ...base, mercado: 'total', lado: pt >= 0 ? 'OVER' : 'UNDER', linea_ref: g.open_total, mov_previsto: pt, cierre_previsto: g.open_total + pt, ev_prev: evT };
  // ps > 0: el local se hará más favorito (su hándicap baja) -> LOCAL a la apertura
  return { ...base, mercado: 'spread', lado: ps >= 0 ? 'LOCAL' : 'VISITANTE', linea_ref: g.open_spread_home, mov_previsto: ps, cierre_previsto: g.open_spread_home - ps, ev_prev: evS };
}
// Cuánto se ha movido YA la línea (consenso actual vs apertura congelada) en la dirección prevista (pts, > 0 = a favor)
export function yaMovido(c, actual) {
  if (!actual) return 0;
  if (c.mercado === 'total') return fin(actual.total) ? (c.lado === 'OVER' ? 1 : -1) * (actual.total - c.linea_ref) : 0;
  return fin(actual.spread_home) ? (c.lado === 'LOCAL' ? -1 : 1) * (actual.spread_home - c.linea_ref) : 0;
}
// Top-K del día con EV > ev_minimo, descartando los que ya se han movido más de max_mov_ya_producido_pts.
export function seleccionarTop(cands, modelo, actuales = {}) {
  const K = modelo.top_k_por_dia ?? 2, out = [];
  for (const c of [...cands].sort((x, y) => y.ev_prev - x.ev_prev)) {
    if (out.length >= K) break;
    if (!(c.ev_prev > (modelo.ev_minimo_alerta ?? 0))) continue;
    const ym = yaMovido(c, actuales[c.game.game_id]);
    if (ym > (modelo.max_mov_ya_producido_pts ?? 1)) continue;
    out.push({ ...c, ya_movido: ym });
  }
  return out;
}

// ---------------------------------------------------------------- nombres de equipos (The Odds API -> modelo)
export const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Alias conocidos (The Odds API usa normalmente el nombre completo; se cubren variantes de otras casas/APIs)
export const ALIAS_EQUIPOS = {
  'LA Clippers': 'Los Angeles Clippers', 'L.A. Clippers': 'Los Angeles Clippers', 'LA Lakers': 'Los Angeles Lakers', 'L.A. Lakers': 'Los Angeles Lakers',
  'Philadelphia Sixers': 'Philadelphia 76ers', 'Philly 76ers': 'Philadelphia 76ers', 'Portland Trailblazers': 'Portland Trail Blazers',
  'OKC Thunder': 'Oklahoma City Thunder', 'GS Warriors': 'Golden State Warriors', 'Golden St. Warriors': 'Golden State Warriors',
  'NY Knicks': 'New York Knicks', 'NO Pelicans': 'New Orleans Pelicans', 'N.O. Pelicans': 'New Orleans Pelicans', 'SA Spurs': 'San Antonio Spurs',
  'Brooklyn': 'Brooklyn Nets', 'Utah': 'Utah Jazz',
  ATL: 'Atlanta Hawks', BOS: 'Boston Celtics', BKN: 'Brooklyn Nets', CHA: 'Charlotte Hornets', CHI: 'Chicago Bulls', CLE: 'Cleveland Cavaliers',
  DAL: 'Dallas Mavericks', DEN: 'Denver Nuggets', DET: 'Detroit Pistons', GSW: 'Golden State Warriors', HOU: 'Houston Rockets', IND: 'Indiana Pacers',
  LAC: 'Los Angeles Clippers', LAL: 'Los Angeles Lakers', MEM: 'Memphis Grizzlies', MIA: 'Miami Heat', MIL: 'Milwaukee Bucks', MIN: 'Minnesota Timberwolves',
  NOP: 'New Orleans Pelicans', NYK: 'New York Knicks', OKC: 'Oklahoma City Thunder', ORL: 'Orlando Magic', PHI: 'Philadelphia 76ers', PHX: 'Phoenix Suns',
  POR: 'Portland Trail Blazers', SAC: 'Sacramento Kings', SAS: 'San Antonio Spurs', TOR: 'Toronto Raptors', UTA: 'Utah Jazz', WAS: 'Washington Wizards',
};
const APODOS = { hawks: 'Atlanta Hawks', celtics: 'Boston Celtics', nets: 'Brooklyn Nets', hornets: 'Charlotte Hornets', bulls: 'Chicago Bulls',
  cavaliers: 'Cleveland Cavaliers', cavs: 'Cleveland Cavaliers', mavericks: 'Dallas Mavericks', mavs: 'Dallas Mavericks', nuggets: 'Denver Nuggets',
  pistons: 'Detroit Pistons', warriors: 'Golden State Warriors', rockets: 'Houston Rockets', pacers: 'Indiana Pacers', clippers: 'Los Angeles Clippers',
  lakers: 'Los Angeles Lakers', grizzlies: 'Memphis Grizzlies', heat: 'Miami Heat', bucks: 'Milwaukee Bucks', timberwolves: 'Minnesota Timberwolves',
  wolves: 'Minnesota Timberwolves', pelicans: 'New Orleans Pelicans', knicks: 'New York Knicks', thunder: 'Oklahoma City Thunder', magic: 'Orlando Magic',
  '76ers': 'Philadelphia 76ers', sixers: 'Philadelphia 76ers', suns: 'Phoenix Suns', blazers: 'Portland Trail Blazers', trailblazers: 'Portland Trail Blazers',
  kings: 'Sacramento Kings', spurs: 'San Antonio Spurs', raptors: 'Toronto Raptors', jazz: 'Utah Jazz', wizards: 'Washington Wizards' };
const MAPA_NORM = Object.fromEntries([...Object.values(APODOS).map((n) => [norm(n), n]), ...Object.entries(ALIAS_EQUIPOS).map(([k, v]) => [norm(k), v])]);
// Devuelve el nombre del modelo o null (equipos de exhibición, All-Star, etc.)
export function equipoModelo(nombre) {
  const n = norm(nombre); if (!n) return null;
  if (MAPA_NORM[n]) return MAPA_NORM[n];
  const pal = n.split(' '), dos = pal.slice(-2).join(''), una = pal[pal.length - 1];
  return APODOS[dos] || APODOS[una] || null;
}

// ---------------------------------------------------------------- lectura de respuestas de The Odds API v4
const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const medioPunto = (x) => Math.round(x * 2) / 2;
// Una línea por casa: total (Over/Under con el mismo punto) y hándicap del local (outcome con el nombre del local).
// Si una casa lista varias líneas, se queda la de cuotas más equilibradas.
export function lineasCasa(bk, home, away) {
  const r = {};
  for (const mk of bk.markets || []) {
    const outs = mk.outcomes || [];
    if (mk.key === 'totals') {
      const pares = {}; for (const o of outs) { const lado = norm(o.name); if ((lado === 'over' || lado === 'under') && fin(o.point)) (pares[o.point] = pares[o.point] || {})[lado] = o.price; }
      const best = Object.entries(pares).filter(([, p]) => p.over && p.under).sort((a, b) => Math.abs(a[1].over - a[1].under) - Math.abs(b[1].over - b[1].under))[0];
      if (best) r.total = { linea: +best[0], over: best[1].over, under: best[1].under };
    } else if (mk.key === 'spreads') {
      const pares = {};
      for (const o of outs) { if (!fin(o.point)) continue; const eq = equipoModelo(o.name);
        const lh = eq === home ? o.point : eq === away ? -o.point : null; if (lh == null) continue;
        (pares[lh] = pares[lh] || {})[eq === home ? 'local' : 'visitante'] = o.price; }
      const best = Object.entries(pares).filter(([, p]) => p.local && p.visitante).sort((a, b) => Math.abs(a[1].local - a[1].visitante) - Math.abs(b[1].local - b[1].visitante))[0];
      if (best) r.spread = { linea_local: +best[0], local: best[1].local, visitante: best[1].visitante };
    }
  }
  return r;
}
// Consenso de casas «afiladas»: Pinnacle si tiene el mercado; si no, mediana de todas (redondeada a medio punto).
export function consenso(ev) {
  const home = equipoModelo(ev.home_team), away = equipoModelo(ev.away_team);
  if (!home || !away || home === away) return null;
  const porCasa = (ev.bookmakers || []).map((b) => ({ key: b.key, title: b.title, ...lineasCasa(b, home, away) }));
  const pin = porCasa.find((c) => c.key === 'pinnacle');
  const elegir = (campo, val) => {
    if (pin?.[campo]) return { valor: val(pin[campo]), fuente: 'Pinnacle' };
    const cs = porCasa.filter((c) => c[campo]), vs = cs.map((c) => val(c[campo]));
    if (cs.length === 1 && cs[0].key === 'espn') return { valor: vs[0], fuente: cs[0].title || 'ESPN' };   // fuente gratis: una sola casa
    return vs.length ? { valor: medioPunto(mediana(vs)), fuente: `mediana de ${vs.length} casa${vs.length > 1 ? 's' : ''}` } : null;
  };
  const t = elegir('total', (x) => x.linea), s = elegir('spread', (x) => x.linea_local);
  return { id: ev.id, home_team: home, away_team: away, commence_time: ev.commence_time, date_et: fechaET(ev.commence_time),
    total: t?.valor ?? null, spread_home: s?.valor ?? null, fuente_total: t?.fuente ?? null, fuente_spread: s?.fuente ?? null, n_casas: porCasa.length,
    ...(ev.apertura ? { apertura: ev.apertura } : {}) };
}
export function parsearOdds(eventos) { return (Array.isArray(eventos) ? eventos : []).map(consenso).filter(Boolean); }
export function parsearScores(eventos) {
  const out = [];
  for (const ev of Array.isArray(eventos) ? eventos : []) {
    const home = equipoModelo(ev.home_team), away = equipoModelo(ev.away_team);
    if (!home || !away || !ev.completed || !Array.isArray(ev.scores)) continue;
    const pts = (nombreApi, eq) => { const s = ev.scores.find((x) => x.name === nombreApi) || ev.scores.find((x) => equipoModelo(x.name) === eq); return s ? Number(s.score) : NaN; };
    const hs = pts(ev.home_team, home), as = pts(ev.away_team, away);
    if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
    out.push({ id: ev.id, home_team: home, away_team: away, commence_time: ev.commence_time, date_et: fechaET(ev.commence_time), home_score: hs, away_score: as });
  }
  return out;
}

// ---------------------------------------------------------------- estado
export function estadoVacio() { return { version: 1, aperturas: {}, cierres: {}, historial: [], picks: [], jornadas: {}, creditos: null, avisos_presupuesto: {}, resultados: {} }; }
export function cargarJSON(file, def) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; } }
export function cargarModelo() { return cargarJSON(new URL('modelo_nba_final.json', DATOS), null); }
export function cargarSemilla() { return cargarJSON(new URL('historial_semilla_nba.json', DATOS), []); }
const claveP = (p) => `${p.date_et}|${p.home_team}|${p.away_team}`;
// Historial = semilla + partidos añadidos en producción (sin duplicados), ordenado por hora de inicio
export function historialCompleto(semilla, estado) {
  const vistos = new Set(semilla.map(claveP)), extra = (estado.historial || []).filter((p) => !vistos.has(claveP(p)));
  return [...semilla, ...extra].sort((a, b) => a.start_time_utc.localeCompare(b.start_time_utc));
}
// Congela la apertura de cada mercado (no se sobreescribe nunca; si faltaba un mercado se completa después).
// Con The Odds API es la primera línea vista. Con la fuente gratis (ESPN) se usa la línea de APERTURA real que publica
// la casa de ESPN (j.apertura), que es lo que usó la validación (apertura → cierre de casas de EE. UU.); si no la trae,
// la primera vista. Así «yaMovido» compara de verdad la línea de ahora con la de apertura.
export function congelarAperturas(estado, juegos, ahoraIso) {
  let nuevos = 0;
  const ap = (j, campo, actual, fuente) => (fin(j.apertura?.[campo]) ? { v: j.apertura[campo], f: `${j.apertura.casa || 'ESPN'} (apertura)` } : { v: actual, f: fuente });
  for (const j of juegos) {
    const a = estado.aperturas[j.id], t = ap(j, 'total', j.total, j.fuente_total), s = ap(j, 'spread_home', j.spread_home, j.fuente_spread);
    if (!a) { estado.aperturas[j.id] = { visto: ahoraIso, home_team: j.home_team, away_team: j.away_team, commence_time: j.commence_time, date_et: j.date_et,
      open_total: t.v, open_spread_home: s.v, fuente_total: t.f, fuente_spread: s.f }; nuevos++; continue; }
    a.commence_time = j.commence_time; a.date_et = j.date_et;     // por si cambia el horario
    if (!fin(a.open_total) && fin(t.v)) { a.open_total = t.v; a.fuente_total = t.f; a.visto_total = ahoraIso; }
    if (!fin(a.open_spread_home) && fin(s.v)) { a.open_spread_home = s.v; a.fuente_spread = s.f; a.visto_spread = ahoraIso; }
  }
  return nuevos;
}

// ---------------------------------------------------------------- textos (español)
const num = (x) => String(x).replace('.', ',');
const signo = (x) => (x === 0 ? '0' : x > 0 ? `+${num(x)}` : num(x));
const pts1 = (x) => num(Math.abs(x).toFixed(1));
export function horaEspana(iso) {
  const f = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
  const p = Object.fromEntries(f.map((x) => [x.type, x.value]));
  return `${p.weekday.replace('.', '')} ${p.day}/${p.month} ${p.hour}:${p.minute}`;
}
export function textoPick(s) {
  const g = s.game, partido = `${g.home_team}–${g.away_team}`, hora = `${horaEspana(g.start_time_utc)} hora España`;
  let apuesta, mejor, motivo;
  if (s.mercado === 'total') {
    const mas = s.lado === 'OVER', X = num(s.linea_ref);
    apuesta = `${mas ? 'Más' : 'Menos'} de ${X} puntos`;
    mejor = `la línea ${X} o mejor (${mas ? `${num(s.linea_ref - 0.5)} o menos` : `${num(s.linea_ref + 0.5)} o más`})`;
    motivo = `el modelo prevé que el total ${mas ? 'suba' : 'baje'} ~${pts1(s.mov_previsto)} pts antes del partido (apertura ${X} → ~${num(s.cierre_previsto.toFixed(1))}).`;
  } else {
    const local = s.lado === 'LOCAL', eq = local ? g.home_team : g.away_team, lin = local ? s.linea_ref : -s.linea_ref;
    apuesta = `${eq} ${signo(lin)} (hándicap)`;
    mejor = `${eq} ${signo(lin)} o mejor (${signo(lin + 0.5)} o más)`;
    motivo = `el modelo prevé que la línea se mueva ~${pts1(s.mov_previsto)} pts a favor de ${eq} antes del partido.`;
  }
  return `🏀 NBA · ${apuesta} en ${partido} (${hora})\n` +
    `Entra si Bet365 ofrece ${mejor} con cuota ≥ ${num(CUOTA_MINIMA.toFixed(2))}. Si no, no entres.\n` +
    `Motivo: ${motivo} Ventaja estimada ${num((100 * s.ev_prev).toFixed(1))} %.\n` +
    `Apuesta: ${eurPlan(stakeValor('NBA2_K2', s.ev_prev, CUOTA_MINIMA))}.`;
}
const u = (x) => `${x >= 0 ? '+' : ''}${num(x.toFixed(2))} u`;
export function textoBalance(liquidados, picks) {
  const cerr = picks.filter((p) => p.estado && p.estado !== 'pendiente' && p.estado !== 'anulado');
  const tot = cerr.reduce((s, p) => s + p.unidades, 0), apost = cerr.filter((p) => p.estado !== 'nulo').length;
  const cuenta = (xs) => `${xs.filter((p) => p.estado === 'ganado').length}-${xs.filter((p) => p.estado === 'perdido').length}${xs.some((p) => p.estado === 'nulo') ? `-${xs.filter((p) => p.estado === 'nulo').length}` : ''}`;
  const hoy = liquidados.reduce((s, p) => s + p.unidades, 0);
  const lineas = liquidados.map((p) => `${p.estado === 'ganado' ? '✅' : p.estado === 'perdido' ? '❌' : '➖'} ${p.apuesta} · ${p.home_team} ${p.home_score}-${p.away_score} ${p.away_team} · ${u(p.unidades)}`);
  const conClv = cerr.filter((p) => fin(p.clv));
  const clv = conClv.length ? `\nCLV medio: ${conClv.reduce((s, p) => s + p.clv, 0) >= 0 ? '+' : ''}${num((conClv.reduce((s, p) => s + p.clv, 0) / conClv.length).toFixed(2))} pts (${conClv.length} con foto de cierre)` : '';
  return `📊 NBA · Balance (prueba en papel, cuota ${num(CUOTA_MINIMA.toFixed(2))})\n${lineas.join('\n')}\nHoy: ${cuenta(liquidados)} · ${u(hoy)}\n` +
    `Acumulado: ${cuenta(cerr)} · ${u(tot)}${apost ? ` · ROI ${num((100 * tot / apost).toFixed(1))} %` : ''}${clv}`;
}

// ---------------------------------------------------------------- liquidación
export function liquidar(p, score) {
  const margen = score.home_score - score.away_score, total = score.home_score + score.away_score;
  let d;   // > 0 gana, 0 nulo, < 0 pierde
  if (p.mercado === 'total') d = p.lado === 'OVER' ? total - p.linea : p.linea - total;
  else d = p.lado === 'LOCAL' ? margen + p.linea : -margen - p.linea;    // p.linea = hándicap del LOCAL
  const estado = d > 0 ? 'ganado' : d < 0 ? 'perdido' : 'nulo';
  return { estado, unidades: estado === 'ganado' ? +(CUOTA_MINIMA - 1).toFixed(4) : estado === 'perdido' ? -1 : 0 };
}
// CLV en puntos (> 0 = se cogió mejor línea que la del cierre)
export function clvPuntos(p, cierre) {
  if (!cierre) return null;
  if (p.mercado === 'total') return fin(cierre.total) ? (p.lado === 'OVER' ? cierre.total - p.linea : p.linea - cierre.total) : null;
  return fin(cierre.spread_home) ? (p.lado === 'LOCAL' ? p.linea - cierre.spread_home : cierre.spread_home - p.linea) : null;
}

// ---------------------------------------------------------------- API con control de créditos
export function crearApi(key, fetchFn = globalThis.fetch) {
  return async (ruta, params = {}) => {
    const q = new URLSearchParams({ apiKey: key, ...params });
    const r = await fetchFn(`${API}${ruta}?${q}`);
    const hdr = (k) => { const v = r.headers?.get?.(k); return v == null || v === '' ? null : Number(v); };
    const restantes = hdr('x-requests-remaining'), usados = hdr('x-requests-used'), ultimo = hdr('x-requests-last');
    let data = null; try { data = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, data, restantes, usados, ultimo };
  };
}
function anotarCreditos(estado, res, ahora, log) {
  if (res.restantes == null) return;
  estado.creditos = { restantes: res.restantes, usados: res.usados, cuando: ahora.toISOString() };
  log(`The Odds API: quedan ${res.restantes} créditos (usados ${res.usados ?? '?'}${res.ultimo != null ? `, esta llamada ${res.ultimo}` : ''})`);
}
// Lee los créditos con /v4/sports (gratis). Devuelve {ok, restantes, motivo}.
async function presupuesto(ctx) {
  const { api, estado, ahora, log } = ctx;
  const res = await api('/v4/sports', {});
  if (res.status === 401 || res.status === 403) return { ok: false, restantes: null, motivo: 'clave', res };
  anotarCreditos(estado, res, ahora, log);
  const restantes = res.restantes ?? estado.creditos?.restantes ?? null;
  if (restantes != null && restantes < MIN_CREDITOS) return { ok: false, restantes, motivo: 'creditos', res };
  return { ok: true, restantes, res };
}
async function avisarPresupuesto(ctx, p, modo) {
  const { estado, ahora, enviar, log } = ctx, hoy = fechaET(ahora.toISOString());
  const txt = p.motivo === 'clave' ? '❌ Avisos NBA: The Odds API rechaza la clave (BETPRO_ODDS_API_KEY). Revisa el secreto en GitHub.'
    : `⏸️ Avisos NBA en pausa: quedan ${p.restantes} créditos de The Odds API (mínimo ${MIN_CREDITOS}). Se reanudan solos cuando se renueve el mes.`;
  log(`${modo}: no se gasta crédito (${p.motivo === 'clave' ? 'clave rechazada' : `quedan ${p.restantes} < ${MIN_CREDITOS}`})`);
  if (estado.avisos_presupuesto[hoy]) return;
  estado.avisos_presupuesto[hoy] = true; await enviar(txt);
}

// ---------------------------------------------------------------- modos
export async function modoPrueba(ctx) {
  if (ctx.gratis) {   // sin clave: se comprueba que ESPN responde con líneas de hoy
    const res = await ctx.api(`/v4/sports/${DEPORTE}/odds`, {});
    const n = res.ok ? parsearOdds(res.data).length : 0;
    const ok = await ctx.enviar(res.ok ? `✅ Avisos NBA conectados (fuente pública de ESPN, sin clave) · ${n} partidos con línea ahora. Cada mañana te mando los 2 mejores picks del día y el balance de ayer.`
      : `❌ Avisos NBA: ESPN responde ${res.status}. Se reintenta en la próxima ejecución.`);
    return { ok: res.ok && ok, partidos: n };
  }
  const res = await ctx.api('/v4/sports', {});
  if (!res.ok) { await ctx.enviar(`❌ Avisos NBA: The Odds API responde ${res.status}. Revisa la clave BETPRO_ODDS_API_KEY.`); return { ok: false }; }
  anotarCreditos(ctx.estado, res, ctx.ahora, ctx.log);
  const nba = (res.data || []).find((s) => s.key === DEPORTE);
  const quedan = res.restantes ?? ctx.estado.creditos?.restantes ?? '?';
  const ok = await ctx.enviar(`✅ Avisos NBA conectados · quedan ${quedan} créditos\nNBA en The Odds API: ${nba ? (nba.active ? 'activa' : 'sin partidos ahora') : 'no aparece'}. Cada mañana te mando los 2 mejores picks del día y el balance de ayer.`);
  return { ok, restantes: quedan };
}

async function pedirOdds(ctx) {
  const res = await ctx.api(`/v4/sports/${DEPORTE}/odds`, { markets: 'totals,spreads', oddsFormat: 'decimal', dateFormat: 'iso', bookmakers: CASAS.join(',') });
  anotarCreditos(ctx.estado, res, ctx.ahora, ctx.log);
  if (!res.ok) throw new Error(`The Odds API /odds ${res.status} ${JSON.stringify(res.data)?.slice(0, 200)}`);
  return parsearOdds(res.data);
}

async function reevaluar(ctx, jor, hoy) {
  const { estado, modelo, ahora, enviar, log } = ctx;
  const juegos = await pedirOdds(ctx);
  congelarAperturas(estado, juegos, ahora.toISOString());
  const vistos = new Set(jor.evaluados || jor.picks.map((x) => x.split(':')[0])), hist = historialCompleto(ctx.semilla, estado), cands = [];
  for (const j of juegos) {
    if (j.date_et !== hoy || Date.parse(j.commence_time) <= ahora.getTime() + 30 * 60000 || vistos.has(j.id)) continue;
    const a = estado.aperturas[j.id]; if (!fin(a?.open_total) || !fin(a?.open_spread_home)) continue;
    const g = { game_id: j.id, home_team: j.home_team, away_team: j.away_team, start_time_utc: new Date(j.commence_time).toISOString(), date_et: j.date_et,
      season: temporada(j.date_et), open_total: a.open_total, open_spread_home: a.open_spread_home };
    const c = candidato(g, calcularFeatures(g, hist, modelo), modelo); cands.push(c);
    log(`· (nuevo) ${g.home_team}–${g.away_team}: total ${g.open_total} · hándicap local ${g.open_spread_home} → ${c.mercado} ${c.lado} EV ${(100 * c.ev_prev).toFixed(1)}%`);
  }
  jor.evaluados = [...vistos, ...cands.map((c) => c.game.game_id)];
  const libres = (modelo.top_k_por_dia ?? 2) - jor.picks.length;
  const top = seleccionarTop(cands, { ...modelo, top_k_por_dia: libres }, Object.fromEntries(juegos.map((j) => [j.id, j])));
  for (const s of top) {
    const texto = textoPick(s);
    estado.picks.push({ id: s.game.game_id, date_et: hoy, start_time_utc: s.game.start_time_utc, home_team: s.game.home_team, away_team: s.game.away_team,
      mercado: s.mercado, lado: s.lado, linea: s.linea_ref, mov_previsto: +s.mov_previsto.toFixed(3), ev_prev: +s.ev_prev.toFixed(4),
      apuesta: s.mercado === 'total' ? `${s.lado === 'OVER' ? 'Más' : 'Menos'} ${num(s.linea_ref)}` : `${s.lado === 'LOCAL' ? s.game.home_team : s.game.away_team} ${signo(s.lado === 'LOCAL' ? s.linea_ref : -s.linea_ref)}`,
      estado: 'pendiente', enviado: ahora.toISOString(), analisis: fichaNba(s) });
    const m = { texto, enviado: false }; jor.mensajes = [...(jor.mensajes || []), m]; jor.picks.push(`${s.game.game_id}:${s.mercado}`);
    const pausa = (await import('./plan.mjs')).enPausa('NBA2_K2');
    if (pausa) { log(`(en papel, no se envía) ${texto}`); m.papel = true; } else { log(texto); m.enviado = await enviar(texto); }
    // el repaso va fuera del resumen de la mañana: se apunta aquí en el libro para que se liquide y cuente
    if ((m.enviado || m.papel) && process.env.REGISTRO && process.env.PRUEBA !== '1' && process.env.SIN_TELEGRAM !== '1') {
      try { const R = await import('./registro.mjs'); const r = R.deNba(estado.picks.at(-1)); R.anotar(process.env.REGISTRO, [m.papel ? { ...r, papel: true, importe: 0 } : r]); R.sincronizar(process.env.REGISTRO, `Pick NBA ${s.game.home_team}-${s.game.away_team}`); }
      catch (e) { log(`registro: ${e.message}`); }
    }
  }
  log(`apertura ${hoy} (repaso): ${cands.length} partidos nuevos evaluados, ${top.length} picks nuevos`);
  return { repaso: true, picks: top, candidatos: cands };
}

export async function modoApertura(ctx) {
  const { estado, modelo, ahora, enviar, log } = ctx, hoy = fechaET(ahora.toISOString());
  const jor = estado.jornadas[hoy];
  // Con la fuente gratis (ESPN) no se gastan créditos: si ya se hizo la apertura pero quedan picks libres, se vuelve a mirar
  // por si han salido líneas nuevas. 4-6/12: a las 07:25 ESPN solo tenía líneas de 2 de los 7 partidos y el resto no se
  // evaluaba en todo el día. Cada partido se evalúa UNA sola vez (con su primera línea), como en la prueba a ciegas.
  if (jor && ctx.gratis && (jor.picks || []).length < (modelo.top_k_por_dia ?? 2)) {
    for (const m of (jor.mensajes || []).filter((x) => !x.enviado)) m.enviado = await enviar(m.texto);
    return reevaluar(ctx, jor, hoy);
  }
  if (jor) {   // ya se hizo hoy: no se gasta crédito; solo se reintenta el envío si falló Telegram
    const pend = (jor.mensajes || []).filter((m) => !m.enviado);
    for (const m of pend) m.enviado = await enviar(m.texto);
    log(`apertura ${hoy}: ya hecha (${jor.picks.length} picks)${pend.length ? `; reenviados ${pend.filter((m) => m.enviado).length}/${pend.length}` : ''}`);
    return { yaHecha: true, picks: [] };
  }
  const p = await presupuesto(ctx); if (!p.ok) { await avisarPresupuesto(ctx, p, 'apertura'); return { saltado: p.motivo, picks: [] }; }
  const juegos = await pedirOdds(ctx);
  congelarAperturas(estado, juegos, ahora.toISOString());
  const actuales = Object.fromEntries(juegos.map((j) => [j.id, j]));
  const hist = historialCompleto(ctx.semilla, estado), cands = [], descartes = [];
  for (const j of juegos) {
    if (j.date_et !== hoy || Date.parse(j.commence_time) <= ahora.getTime()) continue;
    const a = estado.aperturas[j.id];
    if (!fin(a.open_total) || !fin(a.open_spread_home)) { descartes.push(`${j.home_team}–${j.away_team}: falta línea`); continue; }
    const g = { game_id: j.id, home_team: j.home_team, away_team: j.away_team, start_time_utc: new Date(j.commence_time).toISOString(), date_et: j.date_et,
      season: temporada(j.date_et), open_total: a.open_total, open_spread_home: a.open_spread_home };
    const c = candidato(g, calcularFeatures(g, hist, modelo), modelo);
    cands.push(c);
    log(`· ${g.home_team}–${g.away_team}: total ${g.open_total} (prev ${c.pred_total.toFixed(2)}) · hándicap local ${g.open_spread_home} (prev ${c.pred_spread.toFixed(2)}) → ${c.mercado} ${c.lado} EV ${(100 * c.ev_prev).toFixed(1)}%`);
  }
  for (const d of descartes) log(`· ${d}`);
  const top = seleccionarTop(cands, modelo, actuales);
  const mensajes = [];
  for (const s of top) {
    const texto = textoPick(s);
    estado.picks.push({ id: s.game.game_id, date_et: hoy, start_time_utc: s.game.start_time_utc, home_team: s.game.home_team, away_team: s.game.away_team,
      mercado: s.mercado, lado: s.lado, linea: s.linea_ref, mov_previsto: +s.mov_previsto.toFixed(3), ev_prev: +s.ev_prev.toFixed(4),
      apuesta: s.mercado === 'total' ? `${s.lado === 'OVER' ? 'Más' : 'Menos'} ${num(s.linea_ref)}` : `${s.lado === 'LOCAL' ? s.game.home_team : s.game.away_team} ${signo(s.lado === 'LOCAL' ? s.linea_ref : -s.linea_ref)}`,
      estado: 'pendiente', enviado: ahora.toISOString(), analisis: fichaNba(s) });
    mensajes.push({ texto, enviado: false });
  }
  for (const m of mensajes) { log(m.texto); m.enviado = await enviar(m.texto); }
  estado.jornadas[hoy] = { hecha: ahora.toISOString(), partidos: cands.length, picks: top.map((s) => `${s.game.game_id}:${s.mercado}`), mensajes, evaluados: cands.map((c) => c.game.game_id) };
  log(`apertura ${hoy}: ${juegos.length} partidos con cuotas, ${cands.length} de hoy evaluados, ${top.length} picks con ventaja prevista ≥ ${(100 * (modelo.ev_minimo_alerta ?? 0)).toFixed(1)} %`);
  return { picks: top, candidatos: cands, mensajes };
}

export async function modoCierre(ctx) {
  const { estado, ahora, log } = ctx;
  const p = await presupuesto(ctx); if (!p.ok) { await avisarPresupuesto(ctx, p, 'cierre'); return { saltado: p.motivo }; }
  const juegos = await pedirOdds(ctx);
  congelarAperturas(estado, juegos, ahora.toISOString());
  let n = 0;
  for (const j of juegos) {   // solo partidos aún sin empezar: la última foto antes del inicio hace de cierre
    if (Date.parse(j.commence_time) <= ahora.getTime()) continue;
    estado.cierres[j.id] = { visto: ahora.toISOString(), total: j.total, spread_home: j.spread_home, minutos_antes: Math.round((Date.parse(j.commence_time) - ahora.getTime()) / 60000) }; n++;
  }
  log(`cierre: foto de ${n} partidos`);
  return { fotos: n };
}

export async function modoResultados(ctx) {
  const { estado, ahora, enviar, log } = ctx, hoyMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(ahora);
  const pendientes = estado.picks.filter((p) => p.estado === 'pendiente' && Date.parse(p.start_time_utc) + 3 * 3600000 < ahora.getTime());
  if (estado.resultados[hoyMadrid] && !pendientes.length) { log(`resultados ${hoyMadrid}: ya hechos hoy`); return { yaHecho: true }; }
  const p = await presupuesto(ctx); if (!p.ok) { await avisarPresupuesto(ctx, p, 'resultados'); return { saltado: p.motivo }; }
  const res = await ctx.api(`/v4/sports/${DEPORTE}/scores`, { daysFrom: '3', dateFormat: 'iso' });   // cuesta 2 créditos (1-3 días)
  anotarCreditos(estado, res, ahora, log);
  if (!res.ok) throw new Error(`The Odds API /scores ${res.status}`);
  const scores = parsearScores(res.data);
  // 1) historial
  const ya = new Set([...ctx.semilla.map(claveP), ...estado.historial.map(claveP)]);
  let nuevos = 0;
  for (const s of scores) {
    const base = { date_et: s.date_et, home_team: s.home_team, away_team: s.away_team };
    if (ya.has(claveP(base))) continue;
    const a = estado.aperturas[s.id], c = estado.cierres[s.id];
    estado.historial.push({ game_id: s.id, date_et: s.date_et, start_time_utc: new Date(s.commence_time).toISOString(), season: temporada(s.date_et), season_type: 'regular',
      home_team: s.home_team, away_team: s.away_team, home_score: s.home_score, away_score: s.away_score,
      open_spread_home: a?.open_spread_home ?? null, close_spread_home: c?.spread_home ?? null, open_total: a?.open_total ?? null, close_total: c?.total ?? null });
    ya.add(claveP(base)); nuevos++;
  }
  estado.historial.sort((x, y) => x.start_time_utc.localeCompare(y.start_time_utc));
  // 2) liquidación
  const porId = Object.fromEntries(scores.map((s) => [s.id, s])), liquidados = [];
  for (const pk of estado.picks) {
    if (pk.estado !== 'pendiente') continue;
    const s = porId[pk.id];
    if (!s) { if (Date.parse(pk.start_time_utc) + 4 * DAY < ahora.getTime()) pk.estado = 'anulado'; continue; }   // sin marcador en 4 días
    Object.assign(pk, liquidar(pk, s), { home_score: s.home_score, away_score: s.away_score, clv: clvPuntos(pk, estado.cierres[pk.id]) });
    liquidados.push(pk);
  }
  // 3) limpieza de aperturas/cierres viejos (ya están en el historial)
  const limite = ahora.getTime() - 10 * DAY;
  for (const k of ['aperturas', 'cierres']) for (const [id, v] of Object.entries(estado[k])) if (Date.parse(v.commence_time || v.visto) < limite) delete estado[k][id];
  for (const k of ['jornadas', 'avisos_presupuesto', 'resultados']) for (const f of Object.keys(estado[k])) if (Date.parse(f) < limite - 50 * DAY) delete estado[k][f];
  estado.resultados[hoyMadrid] = ahora.toISOString();
  log(`resultados: ${scores.length} marcadores, ${nuevos} partidos nuevos en el historial, ${liquidados.length} picks liquidados`);
  if (liquidados.length) { const t = textoBalance(liquidados, estado.picks); log(t); await enviar(t); }
  return { nuevos, liquidados };
}

// ---------------------------------------------------------------- autotest (sin red)
export function autotest(modelo, semilla, ref) {
  const byId = Object.fromEntries(semilla.map((h) => [h.game_id, h])); let maxF = 0, maxP = 0, peor = '';
  for (const r of ref) {
    const f = calcularFeatures(byId[r.game_id], semilla, modelo);
    for (const [k, v] of Object.entries(r.feats)) { const e = Math.abs(f[k] - v); if (!(e <= maxF)) { maxF = e; peor = k; } }
    maxP = Math.max(maxP, Math.abs(predecir(f, modelo.mercados.total) - r.pred_total), Math.abs(predecir(f, modelo.mercados.spread) - r.pred_spread));
  }
  return { n: ref.length, maxF, peor, maxP };
}

// ---------------------------------------------------------------- main
export function limpiarSecretos(env) {
  return {
    key: ((env.THE_ODDS_API_KEY || '').replace(/\s+/g, '').match(/[A-Za-z0-9]{20,}/) || [''])[0],
    tok: ((env.TELEGRAM_BOT_TOKEN || '').replace(/\s+/g, '').match(/\d{6,}:[A-Za-z0-9_-]{20,}/) || [''])[0],
    chat: ((env.TELEGRAM_CHAT_ID || '').replace(/\s+/g, '').match(/-?\d{5,}/) || [''])[0],
  };
}
export async function ejecutar(modo, ctx) {
  if (modo === 'prueba') return modoPrueba(ctx);
  if (modo === 'resultados') return modoResultados(ctx);
  if (modo === 'apertura') return modoApertura(ctx);
  if (modo === 'cierre') return modoCierre(ctx);
  if (modo === 'ambos') {
    let r = null;
    try { r = await modoResultados(ctx); } catch (e) { ctx.log(`resultados falló: ${e.message}`); }
    return { resultados: r, apertura: await modoApertura(ctx) };
  }
  throw new Error(`Modo desconocido: ${modo}`);
}
async function main() {
  const modo = process.env.PRUEBA === '1' ? 'prueba' : (process.argv[2] || 'ambos').replace(/^--/, '');
  const modelo = cargarModelo(), semilla = cargarSemilla();
  if (modo === 'autotest') {
    const r = autotest(modelo, semilla, cargarJSON(new URL('referencia_autotest.json', DATOS), []));
    console.log(`autotest: ${r.n} partidos · error máx. feature=${r.maxF.toExponential(2)} (${r.peor}) · error máx. predicción=${r.maxP.toExponential(2)} pts`);
    process.exitCode = r.maxP < 1e-6 ? 0 : 1; return;
  }
  const { key, tok, chat } = limpiarSecretos(process.env);
  console.log(`claves: The Odds API ${key ? 'sí' : 'NO'} · token Telegram ${tok ? 'sí' : 'NO'} · chat id ${chat ? 'sí' : 'NO'}`);
  const fichero = process.argv[3] || 'estado-nba.json';
  const estado = { ...estadoVacio(), ...cargarJSON(fichero, {}) };
  const buzon = process.env.BUZON;
  const enviar = async (txt) => {
    if (buzon) {   // modo «resumen del día»: se apunta y lo manda resumen.mjs en un solo mensaje
      let b = []; try { b = JSON.parse(fs.readFileSync(buzon, 'utf8')); } catch {}
      b.push({ tipo: 'nba-texto', texto: txt }); fs.writeFileSync(buzon, JSON.stringify(b)); return true;
    }
    if (process.env.SIN_TELEGRAM === '1') { console.log(`(en seco, no se manda) ${txt}`); return false; }
    if (!tok || !chat) { console.log('Falta TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID: no se envía'); return false; }
    return enviarTelegram(txt, { html: false });
  };
  // Sin clave (o con FUENTE_NBA=espn): líneas y resultados públicos de ESPN, gratis y sin límite mensual
  const usarEspn = !key || process.env.FUENTE_NBA === 'espn';
  console.log(usarEspn ? 'Fuente NBA: ESPN (gratis, sin clave): línea de apertura y actual de su casa (DraftKings)' : 'Fuente NBA: The Odds API (con clave)');
  const ctx = { api: usarEspn ? crearApiEspn() : crearApi(key), gratis: usarEspn, estado, modelo, semilla, ahora: new Date(), enviar, log: (t) => console.log(t) };
  try { await ejecutar(modo, ctx); }
  finally { fs.writeFileSync(fichero, JSON.stringify(estado)); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
