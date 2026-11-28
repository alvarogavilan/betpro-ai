// Lógica del escaneo, separada de la red para poder probarla.
import { bestBack } from './betfair.mjs';
import { lambdaFromOverUnder25, estimateClock, goalProbability } from './model.mjs';
import { findArbitrage } from './arbitrage.mjs';

export const FT_CODES = ['OVER_UNDER_05', 'OVER_UNDER_15', 'OVER_UNDER_25', 'OVER_UNDER_35', 'OVER_UNDER_45'];
export const FH_CODES = ['FIRST_HALF_GOALS_05', 'FIRST_HALF_GOALS_15', 'FIRST_HALF_GOALS_25'];
const line = (code) => Number(code.slice(-2)) / 10; // OVER_UNDER_15 -> 1.5

/** Guarda los goles esperados prepartido a partir del Más/Menos 2.5 antes de que empiece el partido. */
export function captureLambdas(catalogue, books, state, now) {
  const byId = new Map(books.map((b) => [b.marketId, b]));
  for (const m of catalogue) {
    if (m.marketType !== 'OVER_UNDER_25') continue;
    const b = byId.get(m.marketId);
    if (!b || b.inplay || b.status !== 'OPEN') continue;
    const names = Object.fromEntries((m.runners || []).map((r) => [r.selectionId, r.runnerName]));
    let over, under;
    for (const r of b.runners || []) {
      const p = bestBack(r)?.price;
      if (/^Over/i.test(names[r.selectionId] || '')) over = p; else under = p;
    }
    const lambda = lambdaFromOverUnder25(over, under);
    if (lambda) state.lambdas[m.event.id] = { lambda, at: now, kickoff: Date.parse(m.marketStartTime) };
  }
}

/** Agrupa los mercados de goles en directo por partido. */
export function groupGoalMarkets(catalogue) {
  const ev = new Map();
  for (const m of catalogue) {
    const code = m.marketType || m.description?.marketType || guessCode(m.marketName);
    if (!code) continue;
    const e = ev.get(m.event.id) || { event: m.event, competition: m.competition?.name || '', kickoff: Date.parse(m.marketStartTime), ft: [], fh: [] };
    if (FT_CODES.includes(code)) e.ft.push({ ...m, code, line: line(code) });
    if (FH_CODES.includes(code)) e.fh.push({ ...m, code, line: line(code) });
    ev.set(m.event.id, e);
  }
  for (const e of ev.values()) { e.ft.sort((a, b) => a.line - b.line); e.fh.sort((a, b) => a.line - b.line); }
  return ev;
}

function guessCode(name = '') {
  const fh = /First Half Goals (\d)\.5/i.exec(name);
  if (fh) return `FIRST_HALF_GOALS_${fh[1]}5`;
  const ft = /^Over\/Under (\d)\.5 Goals$/i.exec(name);
  if (ft) return `OVER_UNDER_${ft[1]}5`;
  return null;
}

/**
 * Candidatos de gol: en cada partido, el mercado "un gol más" del partido y de la 1ª parte.
 * Devuelve candidatos con su probabilidad; quien llama decide si avisa o solo registra.
 */
export function goalCandidates(groups, books, state, now, cfg) {
  const byId = new Map(books.map((b) => [b.marketId, b]));
  const out = [];
  for (const e of groups.values()) {
    const pre = state.lambdas[e.event.id];
    if (!pre) continue; // sin precio prepartido no hay base: no se avisa
    const ftOpen = e.ft.filter((m) => byId.get(m.marketId)?.status !== 'CLOSED');
    const fhOpen = e.fh.filter((m) => byId.get(m.marketId)?.status !== 'CLOSED');
    if (!ftOpen.length) continue;
    const goals = Math.round(ftOpen[0].line - 0.5);
    const clock = estimateClock(e.kickoff || pre.kickoff, now, fhOpen.length > 0);
    const targets = [{ m: ftOpen[0], scope: 'FT' }];
    if (fhOpen.length && clock.half === 1) targets.push({ m: fhOpen[0], scope: '1H' });
    for (const { m, scope } of targets) {
      const b = byId.get(m.marketId);
      if (!b || b.status !== 'OPEN' || !b.inplay) continue;
      const over = (m.runners || []).find((r) => /^Over/i.test(r.runnerName));
      const runner = (b.runners || []).find((r) => r.selectionId === over?.selectionId);
      const offer = bestBack(runner);
      if (!offer) continue;
      const p = goalProbability({ lambdaPre: pre.lambda, scope, half: clock.half, minute: clock.minute });
      if (!p) continue;
      const minLeft = scope === '1H' ? cfg.minRemaining1H : cfg.minRemainingFT;
      if (p.remaining < minLeft) continue;
      out.push({
        key: `${m.marketId}:${goals}`, eventId: e.event.id, partido: e.event.name, liga: e.competition,
        mercado: scope === '1H' ? `Gol en la 1ª parte (${m.marketName})` : `Gol en el partido (${m.marketName})`,
        seleccion: over.runnerName, marketId: m.marketId, selectionId: over.selectionId, scope,
        minuto: clock.minute, goles: goals, cuota: offer.price, disponible: offer.size,
        prob: p.prob, golesEsperados: p.expectedGoals, restantes: p.remaining, lambdaPre: pre.lambda,
      });
    }
  }
  return out;
}

export function classifyGoal(c, cfg) {
  const inRange = c.cuota >= cfg.minOdds && c.cuota <= cfg.maxOdds && c.disponible >= cfg.stake;
  if (inRange && c.prob >= cfg.minProb) return 'AVISO';
  if (c.cuota >= cfg.minOdds && c.cuota <= cfg.maxOdds && c.prob >= cfg.shadowProb) return 'SOMBRA';
  return null;
}

export function arbitrageCandidates(catalogue, books, cfg, commission) {
  const cat = new Map(catalogue.map((m) => [m.marketId, m]));
  const out = [];
  for (const b of books) {
    const m = cat.get(b.marketId);
    if (!m) continue;
    const a = findArbitrage(b, cfg.stakeTotal, commission, cfg.minProfitPct);
    if (!a) continue;
    const names = Object.fromEntries((m.runners || []).map((r) => [r.selectionId, r.runnerName]));
    out.push({ ...a, legs: a.legs.map((l) => ({ ...l, nombre: names[l.selectionId] || l.selectionId })),
      key: `arb:${b.marketId}:${a.type}:${a.legs.map((l) => l.price).join('/')}`,
      marketId: b.marketId, partido: m.event?.name || '', liga: m.competition?.name || '', mercado: m.marketName, enDirecto: !!b.inplay });
  }
  return out;
}

/** Liquida filas pendientes con el resultado oficial del mercado. */
export function settle(rows, books, commission = 0) {
  const byId = new Map(books.map((b) => [b.marketId, b]));
  let changed = 0;
  for (const r of rows) {
    const b = byId.get(r.market_id);
    if (!b || b.status !== 'CLOSED') continue;
    const runner = (b.runners || []).find((x) => String(x.selectionId) === String(r.selection_id));
    if (!runner || !['WINNER', 'LOSER'].includes(runner.status)) { r.resultado = 'nula'; changed++; continue; }
    const won = runner.status === 'WINNER';
    r.resultado = won ? 'ganada' : 'perdida';
    const stake = Number(r.importe) || 0, odds = Number(r.cuota) || 0;
    r.beneficio = (won ? stake * (odds - 1) * (1 - commission) : -stake).toFixed(2);
    changed++;
  }
  return changed;
}
