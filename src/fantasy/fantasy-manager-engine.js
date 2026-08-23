const ENGINE_VERSION = 'betpro-fantasy-v1';

const STANDARD_FORMATIONS = [
  { name: '4-4-2', GK: 1, DEF: 4, MID: 4, FWD: 2 },
  { name: '4-3-3', GK: 1, DEF: 4, MID: 3, FWD: 3 },
  { name: '3-4-3', GK: 1, DEF: 3, MID: 4, FWD: 3 },
  { name: '3-5-2', GK: 1, DEF: 3, MID: 5, FWD: 2 },
  { name: '4-5-1', GK: 1, DEF: 4, MID: 5, FWD: 1 },
  { name: '5-3-2', GK: 1, DEF: 5, MID: 3, FWD: 2 },
  { name: '5-4-1', GK: 1, DEF: 5, MID: 4, FWD: 1 }
];

const PREMIUM_FORMATIONS = [
  { name: '3-6-1', GK: 1, DEF: 3, MID: 6, FWD: 1 },
  { name: '3-3-4', GK: 1, DEF: 3, MID: 3, FWD: 4 },
  { name: '4-2-4', GK: 1, DEF: 4, MID: 2, FWD: 4 },
  { name: '4-6-0', GK: 1, DEF: 4, MID: 6, FWD: 0 },
  { name: '5-2-3', GK: 1, DEF: 5, MID: 2, FWD: 3 }
];

const POSITION_ALIASES = new Map([
  ['gk', 'GK'], ['por', 'GK'], ['portero', 'GK'], ['goalkeeper', 'GK'],
  ['def', 'DEF'], ['defensa', 'DEF'], ['defender', 'DEF'],
  ['mid', 'MID'], ['mc', 'MID'], ['centrocampista', 'MID'], ['medio', 'MID'], ['midfielder', 'MID'],
  ['fwd', 'FWD'], ['fw', 'FWD'], ['del', 'FWD'], ['delantero', 'FWD'], ['forward', 'FWD'], ['striker', 'FWD']
]);

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizePosition(value) {
  const key = String(value || '').trim().toLowerCase();
  return POSITION_ALIASES.get(key) || String(value || '').trim().toUpperCase();
}

function normalizeStatus(value) {
  return String(value || 'available').trim().toLowerCase();
}

function availabilityFactor(player = {}) {
  const status = normalizeStatus(player.status);
  if (['out', 'injured', 'lesionado', 'suspended', 'sancionado'].includes(status)) return 0;
  if (['doubt', 'doubtful', 'duda'].includes(status)) return 0.55;
  if (['recovering', 'recuperacion', 'recuperación'].includes(status)) return 0.72;
  return 1;
}

function deriveExpectedPoints(player = {}) {
  const explicit = number(player.expectedPoints, NaN);
  if (Number.isFinite(explicit)) return Math.max(0, explicit);

  const average = Math.max(0, number(player.avgPoints, number(player.averagePoints, 0)));
  const recent = Math.max(0, number(player.last5Avg, number(player.formPoints, average)));
  const startProbability = clamp(number(player.startProbability, number(player.startProb, 1)), 0, 1);
  const minutesProbability = clamp(number(player.minutesProbability, number(player.playProbability, startProbability)), 0, 1);
  const fixture = clamp(number(player.fixtureRating, 0), -1, 1);
  const formDelta = recent - average;

  const blended = average * 0.55 + recent * 0.45;
  const contextAdjustment = fixture * 0.65 + formDelta * 0.12;
  const availability = availabilityFactor(player);
  const participation = clamp(startProbability * 0.72 + minutesProbability * 0.28, 0, 1);
  return Math.max(0, (blended + contextAdjustment) * availability * participation);
}

function uncertaintyPenalty(player = {}) {
  const status = normalizeStatus(player.status);
  const startProbability = clamp(number(player.startProbability, number(player.startProb, 1)), 0, 1);
  const volatility = clamp(number(player.volatility, 0), 0, 10);
  let penalty = (1 - startProbability) * 0.9 + volatility * 0.06;
  if (['doubt', 'doubtful', 'duda'].includes(status)) penalty += 0.65;
  if (['recovering', 'recuperacion', 'recuperación'].includes(status)) penalty += 0.35;
  return penalty;
}

function scorePlayer(player = {}) {
  const expected = deriveExpectedPoints(player);
  const safeExpected = Math.max(0, expected - uncertaintyPenalty(player));
  const marketValue = Math.max(0.1, number(player.marketValue, number(player.value, 1)));
  const priceTrendPct = clamp(number(player.priceTrendPct, number(player.trendPct, 0)), -30, 30);
  return {
    ...player,
    id: String(player.id ?? player.name ?? ''),
    name: String(player.name || player.id || 'Jugador'),
    position: normalizePosition(player.position),
    expectedPoints: Number(expected.toFixed(2)),
    safeExpectedPoints: Number(safeExpected.toFixed(2)),
    marketValue,
    priceTrendPct,
    valueEfficiency: Number((safeExpected / marketValue).toFixed(3)),
    available: availabilityFactor(player) > 0
  };
}

function scoredPlayers(players = []) {
  return players.map(scorePlayer).filter(player => ['GK', 'DEF', 'MID', 'FWD'].includes(player.position));
}

function availableFormations(premium = false) {
  return premium ? [...STANDARD_FORMATIONS, ...PREMIUM_FORMATIONS] : [...STANDARD_FORMATIONS];
}

function pickFormation(players, formation) {
  const byPosition = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const player of players) byPosition[player.position]?.push(player);
  for (const list of Object.values(byPosition)) list.sort((a, b) => b.safeExpectedPoints - a.safeExpectedPoints);

  const lineup = [];
  for (const position of ['GK', 'DEF', 'MID', 'FWD']) {
    const need = formation[position];
    if (byPosition[position].length < need) return null;
    lineup.push(...byPosition[position].slice(0, need));
  }
  const expectedPoints = lineup.reduce((sum, player) => sum + player.expectedPoints, 0);
  const safeExpectedPoints = lineup.reduce((sum, player) => sum + player.safeExpectedPoints, 0);
  return { formation: formation.name, lineup, expectedPoints, safeExpectedPoints };
}

function selectBench(players, lineup, premium) {
  if (!premium) return [];
  const used = new Set(lineup.map(player => player.id));
  const bench = [];
  for (const position of ['GK', 'DEF', 'MID', 'FWD']) {
    const candidate = players
      .filter(player => player.position === position && !used.has(player.id))
      .sort((a, b) => b.safeExpectedPoints - a.safeExpectedPoints)[0];
    if (candidate) bench.push(candidate);
  }
  return bench;
}

function optimizeLineup(input = {}) {
  const premium = input.premium === true;
  const balance = number(input.balance, 0);
  const players = scoredPlayers(input.players || input.squad || []);
  const formations = availableFormations(premium);
  const candidates = formations.map(formation => pickFormation(players, formation)).filter(Boolean);

  if (balance < 0) {
    return { ok: false, engineVersion: ENGINE_VERSION, blocker: 'NEGATIVE_BALANCE', message: 'Necesitas saldo positivo antes del inicio de la jornada para puntuar.' };
  }
  if (candidates.length === 0) {
    return { ok: false, engineVersion: ENGINE_VERSION, blocker: 'NO_VALID_FORMATION', message: 'La plantilla no permite formar un once válido con las posiciones disponibles.' };
  }

  candidates.sort((a, b) => b.safeExpectedPoints - a.safeExpectedPoints || b.expectedPoints - a.expectedPoints);
  const best = candidates[0];
  const captain = premium ? [...best.lineup].sort((a, b) => b.safeExpectedPoints - a.safeExpectedPoints)[0] : null;
  const bench = selectBench(players, best.lineup, premium);
  const captainBonus = captain ? captain.expectedPoints : 0;
  const projectedTotal = best.expectedPoints + captainBonus;

  const warnings = [];
  for (const player of best.lineup) {
    if (player.safeExpectedPoints + 0.75 < player.expectedPoints) warnings.push(`${player.name}: riesgo elevado de minutos/estado físico.`);
  }

  return {
    ok: true,
    engineVersion: ENGINE_VERSION,
    premium,
    formation: best.formation,
    lineup: best.lineup,
    bench,
    captain,
    expectedPoints: Number(best.expectedPoints.toFixed(2)),
    safeExpectedPoints: Number(best.safeExpectedPoints.toFixed(2)),
    projectedTotalWithCaptain: Number(projectedTotal.toFixed(2)),
    warnings,
    alternatives: candidates.slice(1, 4).map(candidate => ({
      formation: candidate.formation,
      safeExpectedPoints: Number(candidate.safeExpectedPoints.toFixed(2)),
      expectedPoints: Number(candidate.expectedPoints.toFixed(2))
    }))
  };
}

function marketBuyScore(player, weakestPositionScore = 0) {
  const upgrade = Math.max(0, player.safeExpectedPoints - weakestPositionScore);
  const trend = clamp(player.priceTrendPct, -20, 20) / 20;
  const efficiency = Math.min(3, player.valueEfficiency);
  return upgrade * 1.4 + efficiency * 1.1 + trend * 0.6;
}

function analyzeMarket(input = {}) {
  const balance = Math.max(0, number(input.balance, 0));
  const reserve = Math.max(0, number(input.reserve, 0.1));
  const squad = scoredPlayers(input.squad || input.players || []);
  const market = scoredPlayers(input.market || []);
  const byPosition = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const player of squad) byPosition[player.position].push(player);
  const weakest = {};
  for (const position of Object.keys(byPosition)) {
    const ordered = byPosition[position].sort((a, b) => a.safeExpectedPoints - b.safeExpectedPoints);
    weakest[position] = ordered[0]?.safeExpectedPoints || 0;
  }

  const sell = squad
    .map(player => {
      const lowMinutes = clamp(number(player.startProbability, number(player.startProb, 1)), 0, 1) < 0.55;
      const negativeTrend = player.priceTrendPct < -2;
      const poorEfficiency = player.valueEfficiency < 0.38;
      const sellScore = (lowMinutes ? 2 : 0) + (negativeTrend ? 1 : 0) + (poorEfficiency ? 1 : 0) + uncertaintyPenalty(player);
      return { ...player, sellScore: Number(sellScore.toFixed(2)) };
    })
    .filter(player => player.sellScore >= 1.2)
    .sort((a, b) => b.sellScore - a.sellScore)
    .slice(0, 8)
    .map(player => ({
      id: player.id,
      name: player.name,
      position: player.position,
      marketValue: player.marketValue,
      safeExpectedPoints: player.safeExpectedPoints,
      action: 'SELL',
      reason: player.safeExpectedPoints < 2.5 ? 'Baja proyección/riesgo de minutos' : 'Valor o tendencia poco eficiente',
      minimumAsk: Number((player.marketValue * 0.98).toFixed(2))
    }));

  const sellableValue = sell.reduce((sum, player) => sum + player.marketValue, 0);
  const buyingPower = Math.max(0, balance + sellableValue - reserve);
  const buy = market
    .map(player => ({ ...player, buyScore: marketBuyScore(player, weakest[player.position] || 0) }))
    .filter(player => player.available && player.marketValue <= buyingPower && player.buyScore > 0)
    .sort((a, b) => b.buyScore - a.buyScore || b.safeExpectedPoints - a.safeExpectedPoints)
    .slice(0, 10)
    .map(player => {
      const maxBidMultiplier = 1 + clamp(player.buyScore / 20, 0.01, 0.18);
      const maxBid = Math.min(buyingPower, player.marketValue * maxBidMultiplier);
      return {
        id: player.id,
        name: player.name,
        position: player.position,
        marketValue: player.marketValue,
        safeExpectedPoints: player.safeExpectedPoints,
        action: 'BUY',
        buyScore: Number(player.buyScore.toFixed(2)),
        maxBid: Number(maxBid.toFixed(2)),
        reason: player.safeExpectedPoints > (weakest[player.position] || 0) + 1 ? 'Mejora clara sobre tu jugador más débil en la posición' : 'Buena relación puntos/valor y tendencia'
      };
    });

  return {
    ok: true,
    engineVersion: ENGINE_VERSION,
    balance,
    reserve,
    buyingPower: Number(buyingPower.toFixed(2)),
    buy,
    sell
  };
}

function analyzeFantasy(input = {}) {
  return {
    engineVersion: ENGINE_VERSION,
    lineup: optimizeLineup(input),
    market: analyzeMarket(input)
  };
}

export {
  ENGINE_VERSION,
  STANDARD_FORMATIONS,
  PREMIUM_FORMATIONS,
  normalizePosition,
  deriveExpectedPoints,
  scorePlayer,
  optimizeLineup,
  analyzeMarket,
  analyzeFantasy
};

export default { optimizeLineup, analyzeMarket, analyzeFantasy };
