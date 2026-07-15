const LIVE_STAT_KEYS = Object.freeze({
  shotsOnTarget: ['shotsOnTarget', 'shots_on_target'],
  totalShots: ['totalShots', 'total_shots'],
  dangerousAttacks: ['dangerousAttacks', 'dangerous_attacks'],
  corners: ['corners', 'cornerKicks', 'corner_kicks'],
  possession: ['possession', 'ballPossession', 'ball_possession'],
  xg: ['xg', 'expectedGoals', 'expected_goals'],
  redCards: ['redCards', 'red_cards']
});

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

function recommendedMarkets(event = {}, values, dominantSide, score, signals = []) {
  const markets = [];
  const signalCount = Array.isArray(signals) ? signals.length : 0;
  if (!dominantSide || score < 58 || signalCount < 2) return markets;
  const minute = finite(event.minute || event.fixture?.minute);
  const totalXg = (values.home.xg || 0) + (values.away.xg || 0);
  const totalShotsOnTarget = (values.home.shotsOnTarget || 0) + (values.away.shotsOnTarget || 0);
  const totalCorners = (values.home.corners || 0) + (values.away.corners || 0);
  if (score >= 62 && signalCount >= 3) markets.push({ market: 'next_goal', selection: dominantSide });
  if ((totalXg >= 1.2 || totalShotsOnTarget >= 5) && (minute === null || minute <= 78)) markets.push({ market: 'total_goals_live', selection: 'over' });
  if (totalCorners >= 6 && (minute === null || minute <= 75)) markets.push({ market: 'corners_live', selection: 'over' });
  return markets;
}

function buildLiveRadar(event = {}) {
  const status = String(event.status || event.type || event.fixture?.status || '').toUpperCase();
  const live = ['LIVE', 'IN_PROGRESS', 'IN-PLAY', 'IN_PLAY'].includes(status);
  if (!live) return { applicable: false, allowed: true, blockers: [], advisories: [], model: 'live-radar-v1' };
  const stats = event.liveStats || event.statistics || event.fixture?.statistics || null;
  if (!stats || typeof stats !== 'object') return { applicable: true, allowed: false, blockers: ['LIVE_STATS_MISSING'], advisories: [], model: 'live-radar-v1' };
  const values = snapshot(stats);
  const coverage = metricCoverage(values);
  if (!coverage.sufficient) {
    return {
      applicable: true,
      allowed: true,
      blockers: [],
      advisories: ['LIVE_STATS_INSUFFICIENT'],
      coverage,
      values,
      momentumScore: null,
      dominantSide: null,
      suggestedThesis: null,
      signals: [],
      signalCount: 0,
      recommendedMarkets: [],
      model: 'live-radar-v1'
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
  return {
    applicable: true,
    allowed: true,
    blockers: [],
    advisories,
    model: 'live-radar-v1',
    momentumScore,
    dominantSide,
    suggestedThesis,
    coverage,
    values,
    signals,
    signalCount,
    recommendedMarkets: recommendedMarkets(event, values, dominantSide, momentumScore, signals)
  };
}

module.exports = { LIVE_STAT_KEYS, finite, snapshot, metricCoverage, pressureScore, recommendedMarkets, buildLiveRadar };