// Especialista «Valor contra Pinnacle» (local / visitante): apuesta cuando Bet365 paga al menos un 7 % más que el precio
// justo de Pinnacle (sin margen) y la cuota es 7 o menos. Regla elegida con 2010-2019 y comprobada a ciegas en 2020-2025
// (football-data, 22 ligas): 215 apuestas, +19,0 %, 5 de 6 años en verde, CLV +4,5 %. Contra Betfair Exchange la misma
// regla pierde, así que solo vale con Pinnacle.
// Fuentes: cuotas de Bet365 del fixtures.csv gratuito de football-data y precio de Pinnacle de The Odds API (plan gratuito,
// región «eu»). Sin clave de The Odds API no hace nada. Cuida los créditos: solo pide las ligas con partidos en 48 h.
import { parecido } from './liquidador.mjs';

export const REGLA = { umbral: 0.07, cuotaMax: 7 };
/** football-data (Div) → clave de deporte de The Odds API */
export const SPORT = { E0: 'soccer_epl', E1: 'soccer_efl_champ', E2: 'soccer_england_league1', E3: 'soccer_england_league2', SC0: 'soccer_spl',
  D1: 'soccer_germany_bundesliga', D2: 'soccer_germany_bundesliga2', I1: 'soccer_italy_serie_a', I2: 'soccer_italy_serie_b',
  SP1: 'soccer_spain_la_liga', SP2: 'soccer_spain_segunda_division', F1: 'soccer_france_ligue_one', F2: 'soccer_france_ligue_two',
  N1: 'soccer_netherlands_eredivisie', B1: 'soccer_belgium_first_div', P1: 'soccer_portugal_primeira_liga', T1: 'soccer_turkey_super_league',
  G1: 'soccer_greece_super_league' };
const num = (x) => { const v = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(v) ? v : NaN; };
/** dd/mm/aa(aa) + HH:MM (hora UK) → ms aproximados */
const cuando = (fecha, hora) => { const [d, m, y] = String(fecha).split('/'); if (!y) return NaN; return Date.parse(`${y.length === 2 ? '20' + y : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hora || '15:00'}:00Z`); };
const isoDia = (t) => new Date(t).toISOString().slice(0, 10);

/** Precio justo de Pinnacle (sin margen) de un evento de The Odds API: {H, D, A} o null. */
export function justoPinnacle(ev) {
  const bk = (ev.bookmakers || []).find((b) => b.key === 'pinnacle'); const mk = bk?.markets?.find((m) => m.key === 'h2h');
  if (!mk) return null;
  const pr = (n) => mk.outcomes.find((o) => o.name === n)?.price;
  const H = pr(ev.home_team), A = pr(ev.away_team), D = pr('Draw');
  if (!(H > 1 && A > 1 && D > 1)) return null;
  const s = 1 / H + 1 / D + 1 / A; return { H: 1 / H / s, D: 1 / D / s, A: 1 / A / s };
}

/** Ligas del fixtures.csv con partidos en las próximas `horas` (las únicas que se piden a The Odds API). */
export function ligasConPartidos(fixtures, ahora = Date.now(), horas = 48) {
  return [...new Set(fixtures.filter((f) => SPORT[f.Div] && (() => { const t = cuando(f.Date, f.Time); return t > ahora && t - ahora < horas * 3600e3; })()).map((f) => f.Div))].sort();
}

/** Picks de valor: fixtures (Bet365) × eventos de The Odds API por liga ({Div: [eventos]}). */
export function seleccionarValor(fixtures, eventos, { umbral = REGLA.umbral, cuotaMax = REGLA.cuotaMax, ahora = Date.now() } = {}) {
  const out = [];
  for (const fx of fixtures) {
    const evs = eventos[fx.Div]; if (!evs?.length) continue;
    const t = cuando(fx.Date, fx.Time); if (!(t > ahora)) continue;
    let ev = null, mejor = 0;
    for (const e of evs) { const s = Math.min(parecido(fx.HomeTeam, e.home_team), parecido(fx.AwayTeam, e.away_team)); if (s > mejor && Math.abs(Date.parse(e.commence_time) - t) < 36 * 3600e3) { mejor = s; ev = e; } }
    if (!ev || mejor < 0.5) continue;
    const j = justoPinnacle(ev); if (!j) continue;
    for (const [lado, col] of [['H', 'B365H'], ['A', 'B365A']]) {
      const q = num(fx[col]); if (!(q > 1) || q > cuotaMax) continue;
      const valor = q * j[lado] - 1;
      if (valor >= umbral) out.push({ fecha: isoDia(t), hora: fx.Time || '', liga: fx.Div, local: fx.HomeTeam, visitante: fx.AwayTeam, lado,
        equipo: lado === 'H' ? fx.HomeTeam : fx.AwayTeam, cuota: q, cuotaMinima: Math.ceil((1 + umbral) / j[lado] * 100) / 100,
        pJusta: +j[lado].toFixed(4), valor: +valor.toFixed(4), cuotaPinnacle: +(1 / j[lado]).toFixed(2) });
    }
  }
  return out.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

/** Pide a The Odds API los eventos (Pinnacle, 1X2) de cada liga. Para si quedan pocos créditos. */
export async function eventosPinnacle(ligas, key, { fetchFn = globalThis.fetch, log = console.log, reserva = 60 } = {}) {
  const out = {};
  for (const div of ligas) {
    const u = `https://api.the-odds-api.com/v4/sports/${SPORT[div]}/odds?` + new URLSearchParams({ apiKey: key, regions: 'eu', markets: 'h2h', bookmakers: 'pinnacle', oddsFormat: 'decimal' });
    try {
      const r = await fetchFn(u, { signal: AbortSignal.timeout(30000) });
      const quedan = Number(r.headers?.get?.('x-requests-remaining'));
      if (!r.ok) { log(`valor ${div}: HTTP ${r.status}`); if (r.status === 401 || r.status === 429) break; continue; }
      out[div] = await r.json();
      if (Number.isFinite(quedan) && quedan < reserva) { log(`valor: quedan ${quedan} créditos de The Odds API; se para para no quedarse sin NBA`); break; }
    } catch (e) { log(`valor ${div}: ${e.message}`); }
  }
  return out;
}
