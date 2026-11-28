// Arbitraje puro dentro de Betfair: cuando los precios de todos los resultados
// de un mercado permiten ganar pase lo que pase (descontada la comisión).
import { bestBack, bestLay } from './betfair.mjs';

const round2 = (x) => Math.round(x * 100) / 100;

/** A favor de todos los resultados: hay arbitraje si la suma de 1/cuota es menor que 1. */
export function backAllArb(runners, stakeTotal, commission) {
  const legs = runners.map((r) => ({ r, o: bestBack(r) }));
  if (legs.length < 2 || legs.some((l) => !l.o)) return null;
  const inv = legs.reduce((s, l) => s + 1 / l.o.price, 0);
  if (inv >= 1) return null;
  const stakes = legs.map((l) => ({ selectionId: l.r.selectionId, price: l.o.price, size: l.o.size,
    stake: round2((stakeTotal * (1 / l.o.price)) / inv) }));
  const spent = stakes.reduce((s, x) => s + x.stake, 0);
  const worst = Math.min(...stakes.map((x) => x.stake * x.price - spent));
  const net = worst > 0 ? worst * (1 - commission) : worst;
  return { type: 'A FAVOR DE TODOS', legs: stakes, spent: round2(spent), profit: round2(net), pct: net / spent,
    liquidOk: stakes.every((x) => x.size >= x.stake) };
}

/** En contra de todos los resultados: hay arbitraje si la suma de 1/cuota de lay es mayor que 1. */
export function layAllArb(runners, stakeTotal, commission) {
  const legs = runners.map((r) => ({ r, o: bestLay(r) }));
  if (legs.length < 2 || legs.some((l) => !l.o)) return null;
  const sum = legs.reduce((s, l) => s + 1 / l.o.price, 0);
  if (sum <= 1) return null;
  // Lay de K/cuota en cada resultado: beneficio K*(suma-1) gane quien gane.
  const maxLiabPerK = Math.max(...legs.map((l) => (1 / l.o.price) * (l.o.price - 1)));
  const K = stakeTotal / maxLiabPerK; // stakeTotal = responsabilidad máxima que se arriesga
  const stakes = legs.map((l) => ({ selectionId: l.r.selectionId, price: l.o.price, size: l.o.size, stake: round2(K / l.o.price) }));
  const gross = K * (sum - 1);
  const net = gross * (1 - commission);
  return { type: 'EN CONTRA DE TODOS', legs: stakes, spent: round2(stakeTotal), profit: round2(net), pct: net / stakeTotal,
    liquidOk: stakes.every((x) => x.size >= x.stake) };
}

export function findArbitrage(book, stakeTotal, commission, minPct) {
  if (book.status !== 'OPEN') return null;
  const runners = (book.runners || []).filter((r) => r.status === 'ACTIVE');
  if (runners.length !== book.numberOfActiveRunners && book.numberOfActiveRunners) return null;
  const found = [backAllArb(runners, stakeTotal, commission), layAllArb(runners, stakeTotal, commission)]
    .filter((a) => a && a.profit > 0 && a.pct >= minPct && a.liquidOk);
  return found.sort((a, b) => b.pct - a.pct)[0] || null;
}
