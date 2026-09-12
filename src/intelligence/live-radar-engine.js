const probabilityModel = require('./live-market-probability-model');

const LIVE_STAT_KEYS = Object.freeze({
  shotsOnTarget: ['shotsOnTarget', 'shots_on_target'],
  totalShots: ['totalShots', 'total_shots'],
  blockedShots: ['blockedShots', 'blocked_shots'],
  dangerousAttacks: ['dangerousAttacks', 'dangerous_attacks'],
  corners: ['corners', 'cornerKicks', 'corner_kicks'],
  possession: ['possession', 'ballPossession', 'ball_possession'],
  xg: ['xg', 'expectedGoals', 'expected_goals'],
  fouls: ['fouls'],
  yellowCards: ['yellowCards', 'yellow_cards'],
  redCards: ['redCards', 'red_cards'],
  offsides: ['offsides'],
  goalkeeperSaves: ['goalkeeperSaves', 'goalkeeper_saves']
});

const LIVE_MARKET_FAMILIES = Object.freeze([
  'next_goal',
  'team_to_score',
  'total_goals_live',
  'first_half_total_goals_live',
  'btts_live',
  'corners_live',
  'cards_live',
  'shots_live',
  'asian_handicap_live'
]);

function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const normalized = typeof value === 'string' ? value.replace('%', '') : value;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function sideValue(stats = {}, side, aliases = []) {
  const nested = stats?.[side] || stats?.teams?.[side] || {};
  for (const key of aliases) {
    const nestedValue = finite(nested?.[key]);
    if (nestedValue !== null) return nestedValue;
    const flatValue = finite(stats?.[`${side}${key[0].toUpperCase()}${key.slice(1)}`]);
    if (flatValue !== null) return flatValue;
  }
  return null;
}

function snapshot(stats = {}) {
  const result = { home: {}, away: {} };
  for (const [metric, aliases] of Object.entries(LIVE_STAT_KEYS)) {
    result.home[metric] = sideValue(stats, 'home', aliases);
    result.away[metric] = sideValue(stats, 'away', aliases);
  }
  return result;
}

function metricCoverage(values) {
  const tracked = ['shotsOnTarget', 'totalShots', 'dangerousAttacks', 'corners', 'possession', 'xg'];
  const present = tracked.filter(key => values.home[key] !== null && values.away[key] !== null);
  return { present, count: present.length, sufficient: present.length >= 3 };
}

function pressureScore(values, side) {
  const opponent = side === 'home' ? 'away' : 'home';
  const weights = { xg: 22, shotsOnTarget: 18, dangerousAttacks: 12, totalShots: 10, corners: 8, possession: 5 };
  let score = 0;
  const signals = [];
  for (const [metric, weight] of Object.entries(weights)) {
    const own = values[side][metric];
    const other = values[opponent][metric];
    if (own === null || other === null) continue;
    const denominator = Math.max(1, Math.abs(own) + Math.abs(other));
    const advantage = (own - other) / denominator;
    const contribution = Math.max(-weight, Math.min(weight, advantage * weight * 2));
    score += contribution;
    if (advantage >= 0.2) signals.push(`${metric}:${side}`);
  }
  const ownReds = values[side].redCards || 0;
  const otherReds = values[opponent].redCards || 0;
  score += (otherReds - ownReds) * 12;
  if (otherReds > ownReds) signals.push(`redCards:${opponent}`);
  return { score: Math.max(0, Math.min(100, Math.round(50 + score))), signals };
}

function scoreline(event = {}) {
  const home = finite(event.homeGoals ?? event.goals?.home ?? event.fixture?.goals?.home) ?? 0;
  const away = finite(event.awayGoals ?? event.goals?.away ?? event.fixture?.goals?.away) ?? 0;
  return { home, away, total: home + away };
}

function addMarket(markets, market, selection, rationale, evidence = {}) {
  if (markets.some(item => item.market === market && item.selection === selection && item.period === (evidence.period || null))) return;
  const candidate = {
    market,
    selection,
    period: evidence.period || null,
    rationale,
    evidence,
    minute: evidence.minute ?? null,
    signalCount: evidence.signalCount ?? null,
    confidence: evidence.momentumScore === null || evidence.momentumScore === undefined ? null : Number(evidence.momentumScore) / 100,
    quoteRequired: true,
    bet365Required: true,
    status: 'PENDING_MARKET_QUOTE',
    humanReviewRequired: true
  };
  const probability = probabilityModel.directMarketProbability(candidate);
  if (probability !== null) {
    candidate.modelProbability = probability;
    candidate.probabilitySource = 'CONSERVATIVE_OBSERVED_PACE_MODEL_V1';
  }
  markets.push(candidate);
}

function pairedMetricAvailable(values, key) {
  return values.home[key] !== null && values.away[key] !== null;
}

function independentPaceMarkets(event = {}, values) {
  const markets = [];
  const minute = finite(event.minute || event.fixture?.minute);
  const goals = scoreline(event);
  const totalCorners = (values.home.corners || 0) + (values.away.corners || 0);
  const totalCards = (values.home.yellowCards || 0) + (values.away.yellowCards || 0) + (values.home.redCards || 0) + (values.away.redCards || 0);
  const totalFouls = (values.home.fouls || 0) + (values.away.fouls || 0);
  const totalShots = (values.home.totalShots || 0) + (values.away.totalShots || 0);
  const totalShotsOnTarget = (values.home.shotsOnTarget || 0) + (values.away.shotsOnTarget || 0);

  const cornerEvidence = pairedMetricAvailable(values, 'corners') ? 1 : 0;
  const cardEvidence = Number(pairedMetricAvailable(values, 'yellowCards')) + Number(pairedMetricAvailable(values, 'fouls'));
  const shotsEvidence = Number(pairedMetricAvailable(values, 'totalShots')) + Number(pairedMetricAvailable(values, 'shotsOnTarget'));

  const baseEvidence = {
    minute,
    momentumScore: null,
    scoreline: goals,
    totalCorners,
    totalCards,
    totalFouls,
    totalShots,
    totalShotsOnTarget,
    marketSpecificPaceSignal: true
  };

  if (cornerEvidence >= 1 && totalCorners >= 6 && (minute === null || minute <= 75)) {
    addMarket(markets, 'corners_live', 'over', 'Ritmo real de córners suficiente para revisar una línea superior, sin exigir métricas ofensivas no necesarias para este mercado.', { ...baseEvidence, signalCount: cornerEvidence, evidenceFamily: 'corners' });
  }
  if (cardEvidence >= 1 && (totalCards >= 3 || totalFouls >= 18) && (minute === null || minute <= 75)) {
    addMarket(markets, 'cards_live', 'over', 'Ritmo disciplinario real suficiente para revisar tarjetas, usando únicamente evidencia pertinente al mercado.', { ...baseEvidence, signalCount: cardEvidence, evidenceFamily: 'cards' });
  }
  if (shotsEvidence >= 2 && totalShots >= 16 && totalShotsOnTarget >= 5 && (minute === null || minute <= 80)) {
    addMarket(markets, 'shots_live', 'over', 'Volumen real de remates y tiros a puerta suficiente para revisar mercados de tiros.', { ...baseEvidence, signalCount: shotsEvidence, evidenceFamily: 'shots' });
  }
  return markets;
}

function recommendedMarkets(event = {}, values, dominantSide, score, signals = []) {
  const markets = independentPaceMarkets(event, values);
  const signalCount = Array.isArray(signals) ? signals.length : 0;
  if (!dominantSide || score < 58 || signalCount < 2) return markets;

  const minute = finite(event.minute || event.fixture?.minute);
  const rawPeriod = String(event.period || event.fixture?.period || '').toUpperCase();
  const firstHalf = ['1H', 'FIRST_HALF', '1ST_HALF', 'FIRST HALF'].includes(rawPeriod);
  const goals = scoreline(event);
  const totalXg = (values.home.xg || 0) + (values.away.xg || 0);
  const totalShotsOnTarget = (values.home.shotsOnTarget || 0) + (values.away.shotsOnTarget || 0);
  const totalShots = (values.home.totalShots || 0) + (values.away.totalShots || 0);
  const totalCorners = (values.home.corners || 0) + (values.away.corners || 0);
  const totalCards = (values.home.yellowCards || 0) + (values.away.yellowCards || 0) + (values.home.redCards || 0) + (values.away.redCards || 0);
  const totalFouls = (values.home.fouls || 0) + (values.away.fouls || 0);
  const commonEvidence = {
    minute,
    signalCount,
    momentumScore: score,
    scoreline: goals,
    totalXg,
    totalShotsOnTarget,
    totalShots,
    totalCorners,
    totalCards,
    totalFouls,
    homeXg: values.home.xg,
    awayXg: values.away.xg,
    homeShotsOnTarget: values.home.shotsOnTarget,
    awayShotsOnTarget: values.away.shotsOnTarget
  };

  if (score >= 62 && signalCount >= 3) {
    addMarket(markets, 'next_goal', dominantSide, 'Dominio multiseñal suficiente para valorar el próximo gol.', commonEvidence);
    addMarket(markets, 'team_to_score', dominantSide, 'El equipo dominante mantiene presión observable.', commonEvidence);
  }
  if ((totalXg >= 1.2 || totalShotsOnTarget >= 5) && (minute === null || minute <= 78)) {
    addMarket(markets, 'total_goals_live', 'over', 'Volumen ofensivo agregado compatible con más goles.', commonEvidence);
  }
  const firstHalfGoalEvidenceMature = firstHalf && minute !== null && minute >= 8 && minute <= 34
    && score >= 64 && signalCount >= 3
    && totalXg >= 0.8 && totalShotsOnTarget >= 3 && totalShots >= 7;
  if (firstHalfGoalEvidenceMature) {
    addMarket(markets, 'first_half_total_goals_live', 'over', 'Producción ofensiva 1H respaldada por xG, remates y señales convergentes con tiempo suficiente.', { ...commonEvidence, period: '1h', firstHalfGoalEvidenceMature: true });
  }
  if (goals.home === 0 && goals.away === 0 && totalXg >= 1.4 && totalShotsOnTarget >= 4 && (minute === null || minute <= 70)) {
    addMarket(markets, 'btts_live', 'yes', 'Ambos equipos siguen sin marcar pese a producción ofensiva conjunta.', commonEvidence);
  }
  const handicapEvidenceMature = minute !== null && minute >= 15 && totalShots >= 8 && totalShotsOnTarget >= 3 && totalCorners >= 3;
  if (score >= 68 && signalCount >= 4 && handicapEvidenceMature && minute <= 72) {
    addMarket(markets, 'asian_handicap_live', dominantSide, 'Convergencia multiseñal con volumen LIVE mínimo suficiente para revisar hándicap asiático.', { ...commonEvidence, handicapEvidenceMature: true });
  }
  return markets;
}

function marketCoverage(values, recommended = []) {
  const supportedByStats = [];
  if (values.home.shotsOnTarget !== null && values.away.shotsOnTarget !== null) supportedByStats.push('next_goal', 'team_to_score', 'total_goals_live', 'first_half_total_goals_live', 'btts_live', 'shots_live', 'asian_handicap_live');
  if (values.home.corners !== null && values.away.corners !== null) supportedByStats.push('corners_live');
  if ((values.home.yellowCards !== null && values.away.yellowCards !== null) || (values.home.fouls !== null && values.away.fouls !== null)) supportedByStats.push('cards_live');
  const unique = [...new Set(supportedByStats)];
  return {
    catalog: LIVE_MARKET_FAMILIES,
    supportedByStats: unique,
    unsupportedByStats: LIVE_MARKET_FAMILIES.filter(item => !unique.includes(item)),
    signalled: recommended.map(item => item.market),
    quoted: [],
    bet365Verified: [],
    completeForPick: false,
    blocker: 'LIVE_MARKET_QUOTES_REQUIRED'
  };
}

function buildLiveRadar(event = {}) {
  const status = String(event.status || event.type || event.fixture?.status || '').toUpperCase();
  const live = ['LIVE', 'IN_PROGRESS', 'IN-PLAY', 'IN_PLAY'].includes(status);
  if (!live) return { applicable: false, allowed: true, blockers: [], advisories: [], model: 'live-radar-v5-market-specific' };
  const stats = event.liveStats || event.statistics || event.fixture?.statistics || null;
  if (!stats || typeof stats !== 'object') return { applicable: true, allowed: false, blockers: ['LIVE_STATS_MISSING'], advisories: [], model: 'live-radar-v5-market-specific' };
  const values = snapshot(stats);
  const coverage = metricCoverage(values);

  if (!coverage.sufficient) {
    const markets = recommendedMarkets(event, values, null, 0, []);
    return {
      applicable: true,
      allowed: true,
      blockers: markets.length ? [] : ['LIVE_STATS_MISSING'],
      advisories: markets.length ? ['LIVE_GLOBAL_STATS_INSUFFICIENT_MARKET_SPECIFIC_SIGNAL_ONLY'] : ['LIVE_STATS_INSUFFICIENT'],
      coverage,
      marketCoverage: marketCoverage(values, markets),
      values,
      momentumScore: null,
      dominantSide: null,
      suggestedThesis: markets.length ? 'Señal LIVE específica de mercado respaldada por métricas directamente pertinentes, sin inferir dominio global del partido.' : null,
      signals: [],
      signalCount: 0,
      recommendedMarkets: markets,
      model: 'live-radar-v5-market-specific'
    };
  }

  const home = pressureScore(values, 'home');
  const away = pressureScore(values, 'away');
  const dominantSide = home.score === away.score ? null : home.score > away.score ? 'home' : 'away';
  const momentumScore = Math.max(home.score, away.score);
  const signals = dominantSide === 'home' ? home.signals : dominantSide === 'away' ? away.signals : [];
  const signalCount = signals.length;
  const meaningfulMomentum = Boolean(dominantSide && momentumScore >= 58 && signalCount >= 2);
  const suggestedThesis = meaningfulMomentum
    ? `${dominantSide === 'home' ? event.homeTeam || 'El local' : event.awayTeam || 'El visitante'} presenta presión observable respaldada por ${signalCount} señales estadísticas en directo.`
    : null;
  const advisories = [];
  if (!meaningfulMomentum) advisories.push('LIVE_MOMENTUM_INSUFFICIENT');
  const markets = recommendedMarkets(event, values, dominantSide, momentumScore, signals);
  return {
    applicable: true,
    allowed: true,
    blockers: [],
    advisories,
    model: 'live-radar-v5-market-specific',
    period: event.period || null,
    momentumScore,
    dominantSide,
    suggestedThesis,
    coverage,
    marketCoverage: marketCoverage(values, markets),
    values,
    signals,
    signalCount,
    recommendedMarkets: markets
  };
}

module.exports = { LIVE_STAT_KEYS, LIVE_MARKET_FAMILIES, finite, snapshot, metricCoverage, pressureScore, scoreline, addMarket, pairedMetricAvailable, independentPaceMarkets, recommendedMarkets, marketCoverage, buildLiveRadar };
