// Opción B: estadísticas en directo (API-Football) + biblioteca propia.
// Solo funciona si existe API_FOOTBALL_KEY. Sin clave, el radar sigue igual que antes.
//
// Qué añade:
//  - Ritmo del directo (remates, remates a puerta, córners) para cada partido candidato.
//  - Avisos "⚽ LIVE GOLES · RITMO" también para partidos que NO están en Betfair:
//    te dice "mira Bet365: entra si paga ≥ X".
import fs from 'node:fs';

export class ApiFootball {
  constructor({ key, base = 'https://v3.football.api-sports.io', dailyBudget = 7000 }, fetchImpl = globalThis.fetch) {
    this.key = key; this.base = base; this.dailyBudget = dailyBudget; this.fetch = fetchImpl;
    this.day = ''; this.used = 0;
  }
  canSpend(n = 1) {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== this.day) { this.day = d; this.used = 0; }
    return this.used + n <= this.dailyBudget;
  }
  async get(path) {
    if (!this.canSpend()) throw new Error('presupuesto_diario_agotado');
    this.used++;
    const res = await this.fetch(`${this.base}${path}`, { headers: { 'x-apisports-key': this.key } });
    const data = await res.json().catch(() => ({}));
    const errs = data.errors && (Array.isArray(data.errors) ? data.errors.length : Object.keys(data.errors).length);
    if (!res.ok || errs) throw new Error(`api-football ${path}: ${JSON.stringify(data.errors || res.status)}`);
    return data.response || [];
  }
  live() { return this.get('/fixtures?live=all'); }
  stats(id) { return this.get(`/fixtures/statistics?fixture=${id}`); }
  fixture(id) { return this.get(`/fixtures?id=${id}`); }
}

// ---------- Nombres de equipos ----------
const STOP = new Set(['fc', 'afc', 'cf', 'sc', 'fk', 'sk', 'club', 'cd', 'ud', 'ac', 'as', 'sv', 'vv', 'rkv', 'rksv', 'the', 'de', 'and', 'ii', 'b', 'u23', 'u21', 'reserves', 'town', 'city']);
export const norm = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')
  .split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
export function sameTeam(a, b) {
  const A = norm(a), B = new Set(norm(b));
  return A.some((w) => B.has(w));
}

// ---------- Biblioteca ----------
export function loadLibrary(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
export function findTeam(lib, name) {
  if (!lib) return null;
  for (const l of lib.ligas || []) for (const t of l.equipos || []) if (sameTeam(name, t.nombre)) return { liga: l, equipo: t };
  return null;
}

/** Goles esperados en 90' según la biblioteca: media de ataque propio y defensa rival. */
export function libraryLambda(lib, home, away) {
  const h = findTeam(lib, home), a = findTeam(lib, away);
  if (!h && !a) return null;
  const liga = (h || a).liga;
  const gpg = (t) => (t && t.pj ? { f: t.gf / t.pj, c: t.gc / t.pj } : null);
  const hh = gpg(h?.equipo), aa = gpg(a?.equipo);
  const half = (liga.golesPorPartido || 2.7) / 2;
  const lam = ((hh ? hh.f : half) + (aa ? aa.c : half)) / 2 + ((aa ? aa.f : half) + (hh ? hh.c : half)) / 2;
  return { lambda: lam, liga: liga.liga, golesLiga: liga.golesPorPartido, local: h?.equipo || null, visitante: a?.equipo || null };
}

// ---------- Estadísticas ----------
export function readStats(resp) {
  const out = { shots: 0, sot: 0, corners: 0, xg: null };
  for (const side of resp || []) {
    for (const s of side.statistics || []) {
      const v = Number(String(s.value ?? 0).replace('%', '')) || 0;
      if (s.type === 'Total Shots') out.shots += v;
      else if (s.type === 'Shots on Goal') out.sot += v;
      else if (s.type === 'Corner Kicks') out.corners += v;
      else if (s.type === 'expected_goals') out.xg = (out.xg || 0) + v;
    }
  }
  return out;
}

/** Mismo modelo que el Analizador: base (mercado o biblioteca) + ritmo del directo. */
export function liveProbability({ scope, minute, lamBase, stats }) {
  const end = scope === '1H' ? 47 : 94;
  const rem = Math.max(0, end - minute);
  if (rem <= 0) return null;
  const xg = stats.xg ?? (0.22 * stats.sot + 0.04 * Math.max(0, stats.shots - stats.sot) + 0.02 * stats.corners);
  const lamLive = (xg / Math.max(minute, 3)) * rem;
  const w = Math.min(0.5, minute / (minute + 30));
  const lam = (1 - w) * lamBase + w * lamLive;
  const ritmo = stats.shots >= Math.max(4, minute * 0.35) && stats.sot >= 2;
  return { prob: 1 - Math.exp(-lam), rem, ritmo, xg };
}

/** Partidos que merece la pena mirar (pidiendo estadísticas), ordenados por interés. */
export function pickFixtures(fixtures, max) {
  return fixtures.filter((f) => {
    const st = f.fixture?.status?.short, m = f.fixture?.status?.elapsed ?? 0;
    return (st === '1H' && m >= 5 && m <= 38) || (st === '2H' && m >= 46 && m <= 80);
  }).sort((a, b) => ((a.goals.home + a.goals.away) - (b.goals.home + b.goals.away)) || (a.fixture.status.elapsed - b.fixture.status.elapsed))
    .slice(0, max);
}

/**
 * Candidatos de gol con ritmo. Si el partido tiene precio en Betfair (betfairPrices: [{home, away, scope, odds}]),
 * la base es el mercado; si no, la biblioteca (o la media de la liga).
 */
export function liveCandidates(fixtures, statsById, lib, betfairPrices, cfg) {
  const out = [];
  for (const f of fixtures) {
    const st = statsById.get(f.fixture.id);
    if (!st) continue;
    const minute = f.fixture.status.elapsed, home = f.teams.home.name, away = f.teams.away.name;
    const goals = (f.goals.home || 0) + (f.goals.away || 0);
    const scopes = f.fixture.status.short === '1H' ? ['1H', 'FT'] : ['FT'];
    const lib90 = libraryLambda(lib, home, away);
    for (const scope of scopes) {
      const bf = (betfairPrices || []).find((p) => p.scope === scope && sameTeam(p.home, home) && sameTeam(p.away, away));
      const end = scope === '1H' ? 47 : 94;
      const rem = Math.max(0, end - minute);
      let lamBase, base;
      if (bf) { lamBase = -Math.log(1 - Math.min(0.97, 1 / bf.odds)); base = 'Betfair'; }
      else {
        const l90 = lib90?.lambda ?? cfg.defaultLeagueGoals;
        const share = scope === '1H' ? (0.45 / 47) : (minute < 45 ? null : 0.55 / 49);
        lamBase = scope === '1H' ? l90 * share * rem : (minute < 45 ? l90 * (0.45 / 47) * (47 - minute) + l90 * 0.55 : l90 * share * rem);
        base = lib90 ? 'biblioteca' : 'media general';
      }
      const p = liveProbability({ scope, minute, lamBase, stats: st });
      if (!p) continue;
      const minLeft = scope === '1H' ? cfg.minRemaining1H : cfg.minRemainingFT;
      if (p.rem < minLeft) continue;
      out.push({
        key: `af:${f.fixture.id}:${scope}:${goals}`, fixtureId: f.fixture.id, scope, minuto: minute, goles: goals,
        partido: `${home} - ${away}`, liga: `${f.league.country} - ${f.league.name}`,
        mercado: scope === '1H' ? `Gol en la 1ª parte (más de ${goals}.5)` : `Gol en el partido (más de ${goals}.5)`,
        prob: p.prob, probBase: 1 - Math.exp(-lamBase), ritmo: p.ritmo, stats: st, base, betfair: bf || null, cuotaMinima: +(1.03 / p.prob).toFixed(2),
        biblioteca: lib90,
      });
    }
  }
  return out;
}

export function classifyLive(c, cfg) {
  if (!c.ritmo || c.prob < cfg.minProb) return null;
  if (c.betfair) return c.betfair.odds >= cfg.minOdds && c.betfair.odds * c.prob - 1 >= 0.03 ? 'AVISO' : null;
  // Sin precio de Betfair: solo si la casa, sin ver el directo, pagaría ~1.40 o más
  // (probabilidad "de base" de 70 % o menos). Así el aviso cae en el rango de cuotas que te interesa.
  return c.probBase <= (cfg.ritmoMaxBaseProb ?? 0.70) ? 'RITMO' : null;
}

/** Resultado de un aviso RITMO una vez terminado el tramo (1ª parte o partido). */
export function settleFromFixture(row, fx) {
  const st = fx?.fixture?.status?.short;
  const scope = row.mercado.includes('1ª parte') ? '1H' : 'FT';
  const done = scope === '1H' ? ['HT', '2H', 'ET', 'P', 'FT', 'AET', 'PEN'].includes(st) : ['FT', 'AET', 'PEN'].includes(st);
  if (!done) return null;
  const at = Number(row.goles_al_avisar) || 0;
  const g = scope === '1H' ? (fx.score?.halftime?.home ?? 0) + (fx.score?.halftime?.away ?? 0)
    : (fx.score?.fulltime?.home ?? fx.goals?.home ?? 0) + (fx.score?.fulltime?.away ?? fx.goals?.away ?? 0);
  return g > at ? 'ganada' : 'perdida';
}
