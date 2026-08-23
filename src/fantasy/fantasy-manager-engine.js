const ENGINE_VERSION = 'betpro-fantasy-standard-v3';
const POINT_CASH_REWARD_MILLIONS = 0.1;

const STANDARD_FORMATIONS = [
  { name: '4-4-2', GK: 1, DEF: 4, MID: 4, FWD: 2 },
  { name: '4-3-3', GK: 1, DEF: 4, MID: 3, FWD: 3 },
  { name: '3-4-3', GK: 1, DEF: 3, MID: 4, FWD: 3 },
  { name: '3-5-2', GK: 1, DEF: 3, MID: 5, FWD: 2 },
  { name: '4-5-1', GK: 1, DEF: 4, MID: 5, FWD: 1 },
  { name: '5-3-2', GK: 1, DEF: 5, MID: 3, FWD: 2 },
  { name: '5-4-1', GK: 1, DEF: 5, MID: 4, FWD: 1 }
];

const POSITION_ALIASES = new Map([
  ['1', 'GK'], ['gk', 'GK'], ['por', 'GK'], ['portero', 'GK'], ['goalkeeper', 'GK'],
  ['2', 'DEF'], ['def', 'DEF'], ['defensa', 'DEF'], ['defender', 'DEF'],
  ['3', 'MID'], ['mid', 'MID'], ['mc', 'MID'], ['centrocampista', 'MID'], ['medio', 'MID'], ['midfielder', 'MID'],
  ['4', 'FWD'], ['fwd', 'FWD'], ['fw', 'FWD'], ['del', 'FWD'], ['delantero', 'FWD'], ['forward', 'FWD'], ['striker', 'FWD']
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
  const status = normalizeStatus(player.status || player.playerStatus);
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
  const participation = clamp(startProbability * 0.72 + minutesProbability * 0.28, 0, 1);
  return Math.max(0, (blended + contextAdjustment) * availabilityFactor(player) * participation);
}

function uncertaintyPenalty(player = {}) {
  const status = normalizeStatus(player.status || player.playerStatus);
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
  const marketValue = Math.max(0.1, number(player.marketValue, number(player.value, number(player.salePrice, 1))));
  const priceTrendPct = clamp(number(player.priceTrendPct, number(player.trendPct, 0)), -30, 30);
  const priceTrend1dPct = clamp(number(player.priceTrend1dPct, priceTrendPct), -30, 30);
  const priceTrend3dPct = clamp(number(player.priceTrend3dPct, priceTrendPct), -50, 50);
  const priceTrend7dPct = clamp(number(player.priceTrend7dPct, priceTrendPct), -80, 80);
  const trendMomentum = priceTrend1dPct * 0.4 + priceTrend3dPct * 0.4 + priceTrend7dPct * 0.2;
  const expectedCashReward = safeExpected * POINT_CASH_REWARD_MILLIONS;
  return {
    ...player,
    id: String(player.id ?? player.playerId ?? player.name ?? ''),
    name: String(player.name || player.nickname || player.id || 'Jugador'),
    position: normalizePosition(player.position ?? player.positionId),
    expectedPoints: Number(expected.toFixed(2)),
    safeExpectedPoints: Number(safeExpected.toFixed(2)),
    expectedCashReward: Number(expectedCashReward.toFixed(3)),
    marketValue,
    priceTrendPct,
    trendMomentum: Number(trendMomentum.toFixed(2)),
    valueEfficiency: Number((safeExpected / marketValue).toFixed(3)),
    cashYield: Number((expectedCashReward / marketValue).toFixed(4)),
    available: availabilityFactor(player) > 0
  };
}

function scoredPlayers(players = []) {
  return players.map(scorePlayer).filter(player => ['GK', 'DEF', 'MID', 'FWD'].includes(player.position));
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

function optimizeLineup(input = {}) {
  const balance = number(input.balance, 0);
  const players = scoredPlayers(input.players || input.squad || []);
  const candidates = STANDARD_FORMATIONS.map(formation => pickFormation(players, formation)).filter(Boolean);
  if (balance < 0) return { ok: false, engineVersion: ENGINE_VERSION, mode: 'STANDARD', blocker: 'NEGATIVE_BALANCE', message: 'Necesitas saldo positivo antes del inicio de la jornada para puntuar.' };
  if (candidates.length === 0) return { ok: false, engineVersion: ENGINE_VERSION, mode: 'STANDARD', blocker: 'NO_VALID_FORMATION', message: 'La plantilla no permite formar un once válido con las siete formaciones estándar.' };
  candidates.sort((a, b) => b.safeExpectedPoints - a.safeExpectedPoints || b.expectedPoints - a.expectedPoints);
  const best = candidates[0];
  const warnings = best.lineup.filter(player => player.safeExpectedPoints + 0.75 < player.expectedPoints).map(player => `${player.name}: riesgo elevado de minutos/estado físico.`);
  return {
    ok: true,
    engineVersion: ENGINE_VERSION,
    mode: 'STANDARD',
    formation: best.formation,
    lineup: best.lineup,
    expectedPoints: Number(best.expectedPoints.toFixed(2)),
    safeExpectedPoints: Number(best.safeExpectedPoints.toFixed(2)),
    expectedCashReward: Number((best.safeExpectedPoints * POINT_CASH_REWARD_MILLIONS).toFixed(2)),
    warnings,
    alternatives: candidates.slice(1, 4).map(candidate => ({ formation: candidate.formation, safeExpectedPoints: Number(candidate.safeExpectedPoints.toFixed(2)), expectedPoints: Number(candidate.expectedPoints.toFixed(2)), expectedCashReward: Number((candidate.safeExpectedPoints * POINT_CASH_REWARD_MILLIONS).toFixed(2)) }))
  };
}

function marketBuyScore(player, weakestPositionScore = 0) {
  const upgrade = Math.max(0, player.safeExpectedPoints - weakestPositionScore);
  const trend = clamp(player.trendMomentum, -20, 20) / 20;
  const efficiency = Math.min(3, player.valueEfficiency);
  const cashYield = Math.min(0.5, player.cashYield);
  return upgrade * 1.35 + efficiency * 1.05 + trend * 1.15 + cashYield * 3;
}

function analyzeMarket(input = {}) {
  const balance = number(input.balance, 0);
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
  const sell = squad.map(player => {
    const lowMinutes = clamp(number(player.startProbability, number(player.startProb, 1)), 0, 1) < 0.55;
    const negativeTrend = player.trendMomentum < -1.5;
    const poorEfficiency = player.valueEfficiency < 0.38;
    const sellScore = (lowMinutes ? 2 : 0) + (negativeTrend ? 1.2 : 0) + (poorEfficiency ? 1 : 0) + uncertaintyPenalty(player);
    return { ...player, sellScore: Number(sellScore.toFixed(2)) };
  }).filter(player => player.sellScore >= 1.2).sort((a, b) => b.sellScore - a.sellScore).slice(0, 8).map(player => ({
    id: player.id,
    name: player.name,
    position: player.position,
    marketValue: player.marketValue,
    safeExpectedPoints: player.safeExpectedPoints,
    expectedCashReward: player.expectedCashReward,
    trendMomentum: player.trendMomentum,
    action: 'SELL',
    reason: player.safeExpectedPoints < 2.5 ? 'Baja proyección y poco saldo esperado por puntos' : player.trendMomentum < -1.5 ? 'Tendencia de valor bajista' : 'Capital poco eficiente',
    minimumAsk: Number((player.marketValue * 0.98).toFixed(2))
  }));
  const sellableValue = sell.reduce((sum, player) => sum + player.marketValue, 0);
  const buyingPower = Math.max(0, balance + sellableValue - reserve);
  const buy = market.map(player => ({ ...player, buyScore: marketBuyScore(player, weakest[player.position] || 0) })).filter(player => player.available && player.marketValue <= buyingPower && player.buyScore > 0).sort((a, b) => b.buyScore - a.buyScore || b.safeExpectedPoints - a.safeExpectedPoints).slice(0, 10).map(player => {
    const upgrade = player.safeExpectedPoints - (weakest[player.position] || 0);
    const investmentOnly = upgrade < 0.75 && player.trendMomentum > 2;
    const dualPurpose = upgrade >= 0.75 && player.trendMomentum > 1;
    const maxBidMultiplier = 1 + clamp(player.buyScore / 24, 0.005, dualPurpose ? 0.15 : 0.1);
    const maxBid = Math.min(buyingPower, player.marketValue * maxBidMultiplier);
    return {
      id: player.id,
      name: player.name,
      position: player.position,
      marketValue: player.marketValue,
      safeExpectedPoints: player.safeExpectedPoints,
      expectedCashReward: player.expectedCashReward,
      trendMomentum: player.trendMomentum,
      action: 'BUY',
      purpose: dualPurpose ? 'XI_AND_INVESTMENT' : investmentOnly ? 'INVESTMENT' : 'XI_UPGRADE',
      buyScore: Number(player.buyScore.toFixed(2)),
      maxBid: Number(maxBid.toFixed(2)),
      reason: dualPurpose ? 'Mejora deportiva, saldo esperado por puntos y tendencia de valor favorable' : investmentOnly ? 'Oportunidad de revalorización sin comprometer el XI' : 'Mejora la posición y aumenta el saldo esperado por puntos'
    };
  });
  const reinvestment = buy.slice(0, 3).map((player, index) => ({ priority: index + 1, playerId: player.id, name: player.name, purpose: player.purpose, maxBid: player.maxBid, expectedCashReward: player.expectedCashReward }));
  return { ok: true, engineVersion: ENGINE_VERSION, mode: 'STANDARD', balance, reserve, buyingPower: Number(buyingPower.toFixed(2)), sellableValue: Number(sellableValue.toFixed(2)), buy, sell, reinvestment };
}

function buildDailyPlan(input = {}) {
  const lineup = optimizeLineup(input);
  const market = analyzeMarket(input);
  const priorities = [];
  if (number(input.balance, 0) < 0) priorities.push({ priority: 1, action: 'RESTORE_POSITIVE_BALANCE', reason: 'Sin saldo positivo no puntúas la jornada.' });
  for (const player of market.sell.slice(0, 2)) priorities.push({ priority: priorities.length + 1, action: 'SELL', player: player.name, minimumAsk: player.minimumAsk, expectedCashRewardLost: player.expectedCashReward, reason: player.reason });
  for (const player of market.buy.slice(0, 3)) priorities.push({ priority: priorities.length + 1, action: 'BUY', player: player.name, maxBid: player.maxBid, purpose: player.purpose, expectedCashReward: player.expectedCashReward, reason: player.reason });
  if (lineup.ok) priorities.push({ priority: priorities.length + 1, action: 'SET_LINEUP', formation: lineup.formation, players: lineup.lineup.map(player => player.name), expectedPoints: lineup.expectedPoints, expectedCashReward: lineup.expectedCashReward });
  return { engineVersion: ENGINE_VERSION, mode: 'STANDARD', pointCashRewardMillions: POINT_CASH_REWARD_MILLIONS, generatedAt: new Date().toISOString(), priorities, lineup, market };
}

function analyzeFantasy(input = {}) {
  return buildDailyPlan(input);
}

export {
  ENGINE_VERSION,
  POINT_CASH_REWARD_MILLIONS,
  STANDARD_FORMATIONS,
  normalizePosition,
  deriveExpectedPoints,
  scorePlayer,
  optimizeLineup,
  analyzeMarket,
  buildDailyPlan,
  analyzeFantasy
};

export default { optimizeLineup, analyzeMarket, buildDailyPlan, analyzeFantasy };
