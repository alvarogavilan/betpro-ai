// Fuente gratuita y sin clave: marcadores y líneas públicas de ESPN (site.api.espn.com). Sin límite mensual de consultas.
// 1) crearApiEspn(): imita las respuestas de The Odds API que usa nba-avisos.mjs (líneas de total y hándicap, resultados),
//    para que los picks NBA lleguen aunque no haya clave. La línea es la que publica ESPN (una casa de EE. UU.): una base
//    cercana a la de Bet365; la cuota exacta la comprueba el usuario en Bet365.
// 2) partidosFutbolEnJuego(): marcadores en directo de muchas ligas para los avisos de la 1ª parte.
const BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

async function json(fetchFn, url) {
  const r = await fetchFn(url, { headers: { accept: 'application/json', 'user-agent': 'research-client/1.0' } });
  if (!r.ok) throw new Error(`ESPN ${r.status} ${url}`);
  return r.json();
}
/** Línea de hándicap del LOCAL a partir de odds.details («BOS -5.5», «EVEN») y la abreviatura de cada equipo. */
export function spreadLocal(odds, home, away) {
  const det = String(odds?.details || '').trim();
  if (/^(even|pk|pick)/i.test(det)) return 0;
  const m = det.match(/^([A-Za-z.]+)\s+([+-]?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const abr = m[1].toUpperCase(), lin = Number(m[2]);
  if (abr === String(home?.team?.abbreviation || '').toUpperCase()) return lin;
  if (abr === String(away?.team?.abbreviation || '').toUpperCase()) return -lin;
  return null;
}
/** «-4.5», «+3», «o222.5», «u222.5», «PK», «EVEN» → número (o null). */
export function numLinea(x) {
  const t = String(x ?? '').trim(); if (!t) return null;
  if (/^(pk|pick|even)/i.test(t)) return 0;
  const v = Number(t.replace(/^[ou]\s*/i, '')); return Number.isFinite(v) ? v : null;
}
/** Líneas de APERTURA y actuales de la casa que publica ESPN (DraftKings desde 2026) a partir de odds.pointSpread y
 *  odds.total ({home|away|over|under: {open|close: {line}}}). «close» antes del partido = la línea de ahora.
 *  Devuelve {casa, open: {total, spread_home}, close: {total, spread_home}}; null en lo que ESPN no traiga. */
export function lineasProveedor(o) {
  const sp = (k) => { const h = numLinea(o?.pointSpread?.home?.[k]?.line); if (h != null) return h; const a = numLinea(o?.pointSpread?.away?.[k]?.line); return a != null ? -a || 0 : null; };
  const tt = (k) => numLinea(o?.total?.over?.[k]?.line) ?? numLinea(o?.total?.under?.[k]?.line);
  return { casa: o?.provider?.name || null, open: { total: tt('open'), spread_home: sp('open') }, close: { total: tt('close'), spread_home: sp('close') } };
}
/** Evento de ESPN → evento con el formato de The Odds API v4 (un solo «bookmaker»: espn, cuota 1,91 en ambos lados).
 *  Si ESPN trae la línea de apertura de su casa, va aparte en «apertura» (la regla NBA2 se validó con apertura → cierre). */
export function eventoOddsApi(ev) {
  const c = ev?.competitions?.[0]; if (!c) return null;
  const home = c.competitors?.find((x) => x.homeAway === 'home'), away = c.competitors?.find((x) => x.homeAway === 'away');
  if (!home || !away) return null;
  const H = home.team?.displayName, A = away.team?.displayName, o = (c.odds || [])[0];
  const markets = [];
  if (o && Number.isFinite(Number(o.overUnder))) markets.push({ key: 'totals', outcomes: [{ name: 'Over', point: Number(o.overUnder), price: 1.91 }, { name: 'Under', point: Number(o.overUnder), price: 1.91 }] });
  const sl = o ? spreadLocal(o, home, away) : null;
  if (sl != null) markets.push({ key: 'spreads', outcomes: [{ name: H, point: sl, price: 1.91 }, { name: A, point: -sl, price: 1.91 }] });
  const completed = !!c.status?.type?.completed || !!ev.status?.type?.completed;
  const lp = o ? lineasProveedor(o) : null, casa = lp?.casa || o?.provider?.name || null;
  return { id: `espn-${ev.id}`, sport_key: 'basketball_nba', commence_time: ev.date, home_team: H, away_team: A,
    bookmakers: markets.length ? [{ key: 'espn', title: casa ? `ESPN (${casa})` : 'ESPN', markets }] : [],
    ...(lp && (lp.open.total != null || lp.open.spread_home != null) ? { apertura: { ...lp.open, casa } } : {}),
    completed, scores: completed ? [{ name: H, score: String(home.score) }, { name: A, score: String(away.score) }] : null };
}
export function crearApiEspn(fetchFn = globalThis.fetch, ahora = () => new Date()) {
  const dia = async (d) => (await json(fetchFn, `${BASE}/basketball/nba/scoreboard?dates=${ymd(d)}`)).events || [];
  return async (ruta) => {
    try {
      if (ruta === '/v4/sports') return { ok: true, status: 200, data: [{ key: 'basketball_nba', active: true }], restantes: null };
      const t = ahora().getTime(), D = 86400000;
      if (ruta.endsWith('/odds')) {
        const evs = [...(await dia(new Date(t))), ...(await dia(new Date(t + D)))];
        const out = evs.map(eventoOddsApi).filter((e) => e && !e.completed && e.bookmakers.length);
        return { ok: true, status: 200, data: [...new Map(out.map((e) => [e.id, e])).values()], restantes: null };
      }
      if (ruta.endsWith('/scores')) {
        const evs = []; for (let k = 3; k >= 0; k--) evs.push(...(await dia(new Date(t - k * D))));
        const out = evs.map(eventoOddsApi).filter(Boolean);
        return { ok: true, status: 200, data: [...new Map(out.map((e) => [e.id, e])).values()], restantes: null };
      }
      return { ok: false, status: 404, data: null, restantes: null };
    } catch (e) { return { ok: false, status: 503, data: { error: e.message }, restantes: null }; }
  };
}

// ---------------------------------------------------------------- fútbol en directo
// Ligas de ESPN (código → nombre).
export const LIGAS = {
  'eng.1': 'Premier League', 'eng.2': 'Championship', 'eng.3': 'League One', 'eng.4': 'League Two', 'eng.5': 'National League',
  'sco.1': 'Escocia Premiership', 'sco.2': 'Escocia Championship', 'ger.1': 'Bundesliga', 'ger.2': '2. Bundesliga', 'ger.3': '3. Liga',
  'esp.1': 'LaLiga', 'esp.2': 'LaLiga 2', 'ita.1': 'Serie A', 'ita.2': 'Serie B', 'fra.1': 'Ligue 1', 'fra.2': 'Ligue 2',
  'ned.1': 'Eredivisie', 'ned.2': 'Eerste Divisie', 'por.1': 'Portugal', 'bel.1': 'Bélgica', 'tur.1': 'Turquía', 'gre.1': 'Grecia',
  'aut.1': 'Austria', 'sui.1': 'Suiza', 'den.1': 'Dinamarca', 'nor.1': 'Noruega', 'swe.1': 'Suecia', 'irl.1': 'Irlanda',
  'usa.1': 'MLS', 'usa.usl.1': 'USL Championship', 'mex.1': 'Liga MX', 'mex.2': 'Liga Expansión MX', 'bra.1': 'Brasileirão', 'bra.2': 'Brasil Serie B',
  'arg.1': 'Argentina', 'col.1': 'Colombia', 'chi.1': 'Chile', 'per.1': 'Perú', 'uru.1': 'Uruguay', 'ecu.1': 'Ecuador', 'par.1': 'Paraguay',
  'jpn.1': 'Japón', 'aus.1': 'A-League', 'ksa.1': 'Arabia Saudí', 'chn.1': 'China',
  'arg.2': 'Argentina Primera Nacional', 'uefa.champions': 'Champions League', 'uefa.europa': 'Europa League', 'uefa.europa.conf': 'Conference League',
  'conmebol.libertadores': 'Copa Libertadores', 'conmebol.sudamericana': 'Copa Sudamericana',
};
// Se usa siempre la columna exigente («resto de ligas») de la tabla: más segura; vacía a propósito.
export const GOLEADORAS = new Set();
/** Minuto de juego a partir del estado de ESPN. */
export function minuto(st) {
  const dc = String(st?.displayClock || ''), m = dc.match(/^(\d+)/);
  if (m) return Number(m[1]);
  return Number.isFinite(st?.clock) ? Math.floor(st.clock / 60) + 1 : null;
}
export function enJuego(ev, liga) {
  const c = ev?.competitions?.[0], st = c?.status || ev?.status; if (!c || !st) return null;
  const home = c.competitors?.find((x) => x.homeAway === 'home'), away = c.competitors?.find((x) => x.homeAway === 'away');
  if (!home || !away || st.type?.state !== 'in') return null;
  return { id: ev.id, liga, nombreLiga: LIGAS[liga] || liga, local: home.team?.displayName, visitante: away.team?.displayName,
    gl: Number(home.score), gv: Number(away.score), parte: Number(st.period), minuto: minuto(st) };
}
export async function partidosFutbolEnJuego(fetchFn = globalThis.fetch, ligas = Object.keys(LIGAS)) {
  const out = [], errores = [];
  for (let i = 0; i < ligas.length; i += 8) {
    await Promise.all(ligas.slice(i, i + 8).map(async (lg) => {
      try { for (const ev of (await json(fetchFn, `${BASE}/soccer/${lg}/scoreboard`)).events || []) { const p = enJuego(ev, lg); if (p) out.push(p); } }
      catch (e) { errores.push(`${lg}: ${e.message}`); }
    }));
  }
  return { partidos: out, errores };
}
