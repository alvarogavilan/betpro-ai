// Ficha de análisis de cada pick: las estadísticas de la biblioteca que hay detrás, en frases cortas para Telegram.
// Empates: historial de football-data (temporada, forma, casa/fuera, cara a cara). NBA: los rasgos que usa el modelo.
// Directo: Football Charts 2023-2026 por liga. Esports: Elo + mercado (en esports.mjs).
import fs from 'node:fs';

const pc = (x) => `${(Math.round(x * 10) / 10).toFixed(1).replace('.', ',')} %`;
const n1 = (x) => (Math.round(x * 10) / 10).toFixed(1).replace('.', ',');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ------------------------------------------------------------------ fútbol (football-data)
export function isoFd(d) {
  const [dd, mm, yy] = String(d || '').split('/'); if (!yy) return null;
  return `${yy.length === 2 ? '20' + yy : yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}
/** Inicio de la temporada (1 de julio) a la que pertenece una fecha ISO. */
export function inicioTemporada(iso) { const y = +iso.slice(0, 4), m = +iso.slice(5, 7); return `${m >= 7 ? y : y - 1}-07-01`; }

/** Partidos jugados (con resultado) ordenados por fecha: {f, div, h, a, hg, ag}. */
export function partidosFd(hist) {
  const out = [];
  for (const r of hist) {
    const f = isoFd(r.Date), hg = Number(r.FTHG), ag = Number(r.FTAG);
    if (!f || !r.HomeTeam || !r.AwayTeam || r.FTHG === '' || r.FTHG == null || !Number.isFinite(hg) || !Number.isFinite(ag)) continue;
    out.push({ f, div: r.Div, h: r.HomeTeam, a: r.AwayTeam, hg, ag });
  }
  return out.sort((x, y) => x.f.localeCompare(y.f));
}
const letra = (gf, gc) => (gf > gc ? 'G' : gf < gc ? 'P' : 'E');
function equipo(P, t, desde, hasta, lado) {
  const g = P.filter((p) => p.f >= desde && p.f < hasta && (p.h === t || p.a === t));
  const v = g.map((p) => (p.h === t ? { gf: p.hg, gc: p.ag, casa: true } : { gf: p.ag, gc: p.hg, casa: false }));
  const l = v.filter((x) => (lado === 'casa' ? x.casa : !x.casa));
  return {
    n: v.length, e: v.filter((x) => x.gf === x.gc).length, nl: l.length, el: l.filter((x) => x.gf === x.gc).length,
    gf: v.length ? v.reduce((s, x) => s + x.gf, 0) / v.length : NaN, gc: v.length ? v.reduce((s, x) => s + x.gc, 0) / v.length : NaN,
    forma: v.slice(-6).map((x) => letra(x.gf, x.gc)).join(''), u0: v.slice(-6).filter((x) => x.gf + x.gc <= 2).length,
  };
}
/** Líneas de análisis de un empate (p = pick de picks-gratis; P = partidosFd(hist)). */
export function fichaEmpate(p, P) {
  const hoy = p.fecha, ini = inicioTemporada(hoy), l = [];
  const liga = P.filter((x) => x.div === p.liga && x.f >= ini && x.f < hoy);
  const liga3 = P.filter((x) => x.div === p.liga && x.f >= `${+ini.slice(0, 4) - 3}-07-01` && x.f < ini);
  const pe = (a) => (a.length ? (100 * a.filter((x) => x.hg === x.ag).length) / a.length : NaN);
  if (liga.length >= 10) l.push(`Liga esta temporada: ${pc(pe(liga))} de empates en ${liga.length} partidos (últimas 3 temporadas ${pc(pe(liga3))}).`);
  const H = equipo(P, p.local, ini, hoy, 'casa'), A = equipo(P, p.visitante, ini, hoy, 'fuera');
  const txt = (nm, E, dnd) => `${esc(nm)}: ${E.e} empates en ${E.n} (${E.el}/${E.nl} ${dnd}) · ${n1(E.gf)} goles a favor y ${n1(E.gc)} en contra por partido · últimos: ${E.forma || '—'}`;
  if (H.n) l.push(txt(p.local, H, 'en casa'));
  if (A.n) l.push(txt(p.visitante, A, 'fuera'));
  const cc = P.filter((x) => (x.h === p.local && x.a === p.visitante) || (x.h === p.visitante && x.a === p.local)).slice(-6);
  if (cc.length) l.push(`Cara a cara (últimos ${cc.length}): ${cc.map((x) => `${x.hg}-${x.ag}`).join(', ')} → ${cc.filter((x) => x.hg === x.ag).length} empates.`);
  const bajo = H.u0 + A.u0;
  if (H.n && A.n) l.push(`Partidos cerrados: ${bajo} de sus últimos ${Math.min(6, H.n) + Math.min(6, A.n)} acabaron con 2 goles o menos.`);
  if (p.pCierre) l.push(`Modelo: empate ${pc(100 * p.pCierre)} al cierre previsto; Bet365 paga como ${pc(100 / p.cuota)} → ventaja ${pc(100 * p.valor)}.`);
  return l;
}

// ------------------------------------------------------------------ NBA
const ETIQ = {
  tgap_mk: 'el total según las líneas recientes del mercado', tgap_pf: 'el total según los puntos reales', tgap_r10: 'los puntos de los últimos 10',
  mvt_r10_s: 'cómo se han movido sus totales últimamente', b2b_any: 'partido en noches seguidas', a_rest: 'el descanso del visitante', h_rest: 'el descanso del local',
  open_total: 'el tamaño de la línea', day_of_season: 'el momento de la temporada', gap_mo: 'el movimiento reciente de sus hándicaps',
  mvf_r10_d: 'hacia dónde se mueven sus líneas', mvf_r30_d: 'la tendencia de 30 partidos', b2b_d: 'el cansancio (noches seguidas)',
  rest_d: 'la diferencia de descanso', g7_d: 'los partidos jugados en 7 días', mar_r10_d: 'el margen de los últimos 10', gap_mk: 'el rating de mercado',
  gap_elo: 'el Elo', gap_pf: 'el rendimiento real', three_in_four_d: '3 partidos en 4 noches', tz_shift_d: 'el cambio de huso horario',
  totm_r10_s: 'si sus partidos superan la línea', ats_close_r10_d: 'cuánto cubren el hándicap',
};
/** Líneas de análisis de un pick NBA. s = candidato con s.det (de calcularFeatures) y s.contrib (aporte por rasgo). */
export function fichaNba(s) {
  const d = s.det; if (!d) return [];
  const g = s.game, l = [], E = d.E, A = d.A;
  if (s.mercado === 'total') l.push(`Total esperado: ${n1(d.tk_sum)} según el mercado y ${n1(d.tp_sum)} según los puntos reales (la línea abrió en ${n1(g.open_total)}).`);
  else l.push(`Hándicap justo del local: ${n1(-d.mk_diff)} según el mercado, ${n1(-d.pf_diff)} según los resultados (abrió en ${n1(g.open_spread_home)}).`);
  const f10 = (t, x) => (Number.isFinite(x.pf_r10) ? `${esc(t)} ${n1(x.pf_r10)} anotados / ${n1(x.pa_r10)} recibidos` : null);
  const ff = [f10(g.home_team, E), f10(g.away_team, A)].filter(Boolean);
  if (ff.length) l.push(`Últimos 10: ${ff.join(' · ')}.`);
  const des = (t, x) => `${esc(t)} ${x.b2b ? 'juega la 2ª noche seguida' : `${x.rest} día${x.rest === 1 ? '' : 's'} de descanso`}${x.three_in_four ? ' (3 en 4 noches)' : ''}${x.travel > 800 ? `, viaja ${Math.round(x.travel).toLocaleString('es-ES')} km` : ''}`;
  l.push(`Descanso: ${des(g.home_team, E)} · ${des(g.away_team, A)}.`);
  // solo los rasgos que empujan en la dirección del pick (open_total y el día de temporada actúan como ajuste de nivel)
  const sg = Math.sign(s.mercado === 'total' ? s.pred_total : s.pred_spread);
  const c = Object.entries(s.contrib || {}).filter(([k, v]) => ETIQ[k] && !['open_total', 'day_of_season'].includes(k) && Math.sign(v) === sg)
    .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3);
  if (c.length) l.push(`A favor del pick: ${c.map(([k]) => ETIQ[k]).join(', ')}.`);
  l.push(`Movimiento previsto ${n1(Math.abs(s.mov_previsto))} pts a tu favor antes del partido · ventaja ${pc(100 * s.ev_prev)}.`);
  return l;
}

// ------------------------------------------------------------------ directo 1ª parte
let D1T = null;
export function tablaDirecto() {
  if (!D1T) { try { D1T = JSON.parse(fs.readFileSync(new URL('./datos/directo_1t_ligas.json', import.meta.url), 'utf8')); } catch { D1T = { todas: { por_minuto: {} }, ligas: {} }; } }
  return D1T;
}
export function fichaDirecto(p, cuotaMin) {
  const T = tablaDirecto(), m = Math.min(26, Math.max(17, p.minuto)), L = T.ligas[p.liga], l = [];
  const t = T.todas.por_minuto[m];
  if (L && L.por_minuto[m] && L.por_minuto[m][0] >= 30) l.push(`En esta liga: ${L.por_minuto[m][1].toString().replace('.', ',')} % de ${L.por_minuto[m][0]} partidos con 2 goles al min ${m} llegaron a 3+ en la 1ª parte (media de goles al descanso ${n1(L.goles_1t)}).`);
  if (t) {
    l.push(`En 92 ligas (2023-26): ${t[1].toString().replace('.', ',')} % de ${t[0].toLocaleString('es-ES')} partidos → cuota justa ${(100 / t[1]).toFixed(2).replace('.', ',')}.`);
    if (cuotaMin) l.push(`A ${cuotaMin.toFixed(2).replace('.', ',')} o más la apuesta lleva ventaja sobre esa historia; por debajo, no.`);
  }
  return l;
}
