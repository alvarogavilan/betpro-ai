// Modelo de probabilidad de gol en directo.
//
// Base: goles esperados del partido según el precio prepartido de Betfair
// (Más/Menos 2.5). El backtest de 18.004 partidos mostró que ese precio
// predice igual o mejor que el historial de 40 partidos por equipo, así que
// es la referencia. Reparto calibrado en el backtest: 45 % de los goles en la
// 1ª parte, 55 % en la 2ª, y la tasa de la 2ª parte no baja tras un 0-0 al
// descanso (k = 0,55 en ambos casos).

export const SHARE_1H = 0.45;
export const SHARE_2H = 0.55;
export const LEN_1H = 47; // minutos con descuento medio
export const LEN_2H = 50;

/** Goles totales esperados que implica un precio Más/Menos 2.5 (sin margen). */
export function lambdaFromOverUnder25(overOdds, underOdds) {
  if (!(overOdds > 1) || !(underOdds > 1)) return null;
  const p = (1 / overOdds) / (1 / overOdds + 1 / underOdds);
  const over25 = (l) => 1 - Math.exp(-l) * (1 + l + (l * l) / 2);
  let lo = 0.2, hi = 7;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (over25(mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Minuto y parte estimados a partir de la hora de inicio y de si sigue abierto algún mercado de 1ª parte. */
export function estimateClock(kickoffMs, nowMs, firstHalfOpen) {
  const elapsed = (nowMs - kickoffMs) / 60000;
  if (elapsed < 0) return { half: 0, minute: 0 };
  if (elapsed <= LEN_1H || (firstHalfOpen && elapsed < 55)) return { half: 1, minute: Math.min(elapsed, 47) };
  if (elapsed < LEN_1H + 15 && !firstHalfOpen) return { half: 'HT', minute: 45 };
  return { half: 2, minute: Math.min(95, 45 + (elapsed - LEN_1H - 15)) };
}

/**
 * Probabilidad de al menos un gol más en el tramo pedido.
 * scope: '1H' (lo que queda de 1ª parte) o 'FT' (lo que queda de partido).
 */
export function goalProbability({ lambdaPre, scope, half, minute, redCards = 0 }) {
  if (!(lambdaPre > 0)) return null;
  const r1 = (lambdaPre * SHARE_1H) / LEN_1H;
  const r2 = (lambdaPre * SHARE_2H) / LEN_2H;
  let lam = 0, remaining = 0;
  if (scope === '1H') {
    if (half !== 1) return null;
    remaining = Math.max(0, LEN_1H - minute);
    lam = remaining * r1;
  } else {
    if (half === 1) {
      const left1 = Math.max(0, LEN_1H - minute);
      remaining = left1 + LEN_2H;
      lam = left1 * r1 + LEN_2H * r2;
    } else if (half === 'HT') {
      remaining = LEN_2H;
      lam = LEN_2H * r2;
    } else {
      remaining = Math.max(0, 45 + LEN_2H - minute);
      lam = remaining * r2;
    }
  }
  lam *= Math.pow(1.1, redCards);
  return { prob: 1 - Math.exp(-lam), expectedGoals: lam, remaining };
}
