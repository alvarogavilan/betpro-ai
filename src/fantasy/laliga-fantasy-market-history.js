const API_BASE = 'https://fantasy-api.llt-services.com/api';
const PERIODS = [1, 3, 7];
const WEIGHTS = { 1: 0.4, 3: 0.4, 7: 0.2 };
const CACHE_TTL_SECONDS = 6 * 60 * 60;
const MAX_CONCURRENT_REQUESTS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

function number(value, fallback = NaN) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function arrayOf(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const key of ['elements', 'history', 'data']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return [];
}

function parseMarketValueHistory(value) {
  const byTimestamp = new Map();
  for (const entry of arrayOf(value)) {
    if (!entry || typeof entry !== 'object') continue;
    const marketValue = number(entry.marketValue);
    const date = typeof entry.date === 'string' ? entry.date : '';
    const timestamp = Date.parse(date);
    if (!(marketValue > 0) || !Number.isFinite(timestamp)) continue;
    byTimestamp.set(timestamp, { marketValue, date });
  }
  return [...byTimestamp.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, point]) => point);
}

function marketTrendSignal(periods = []) {
  const byDays = new Map(periods.map(period => [period.days, period]));
  const one = byDays.get(1), three = byDays.get(3), seven = byDays.get(7);
  if (!one || !three || !seven) return 'mixed';
  const signature = [one.direction, three.direction, seven.direction].join(':');
  if (signature === 'up:up:up') return one.change < (three.change / 3) * 0.5 ? 'rising-slowing' : 'rising-confirmed';
  if (signature === 'up:up:down') return 'possible-bullish-turn';
  if (signature === 'down:up:up') return 'possible-bearish-turn';
  if (signature === 'down:down:up') return 'likely-bearish-turn';
  if (signature === 'down:down:down') return 'falling-confirmed';
  if (signature === 'up:down:down') return 'possible-rebound';
  return 'mixed';
}

function calculateMarketTrend(value) {
  const points = parseMarketValueHistory(value);
  const latest = points.at(-1);
  if (!latest) return null;
  const latestTimestamp = Date.parse(latest.date);
  const periods = [];
  for (const days of PERIODS) {
    const target = latestTimestamp - days * DAY_MS;
    const baseline = [...points].reverse().find(point => Date.parse(point.date) <= target);
    if (!baseline) continue;
    const change = latest.marketValue - baseline.marketValue;
    periods.push({
      days,
      direction: change > 0 ? 'up' : change < 0 ? 'down' : 'stable',
      change,
      changePercent: Number(((change / baseline.marketValue) * 100).toFixed(2))
    });
  }
  if (!periods.length) return null;
  const availableWeight = periods.reduce((sum, period) => sum + WEIGHTS[period.days], 0);
  const momentum = periods.reduce((sum, period) => sum + period.changePercent * WEIGHTS[period.days], 0) / availableWeight;
  const byDays = new Map(periods.map(period => [period.days, period.changePercent]));
  return {
    complete: PERIODS.every(days => byDays.has(days)),
    latestMarketValue: latest.marketValue,
    latestAt: latest.date,
    priceTrend1dPct: byDays.get(1) ?? null,
    priceTrend3dPct: byDays.get(3) ?? null,
    priceTrend7dPct: byDays.get(7) ?? null,
    trendMomentum: Number(momentum.toFixed(2)),
    trendDirection: momentum > 0 ? 'up' : momentum < 0 ? 'down' : 'stable',
    trendSignal: marketTrendSignal(periods),
    periods
  };
}

async function readCachedTrend(env, playerId) {
  if (!env?.LIVE_KV?.get) return null;
  try {
    const raw = await env.LIVE_KV.get(`fantasy:official-trend:${playerId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

async function writeCachedTrend(env, playerId, trend) {
  if (!env?.LIVE_KV?.put || !trend) return;
  try {
    await env.LIVE_KV.put(`fantasy:official-trend:${playerId}`, JSON.stringify(trend), { expirationTtl: CACHE_TTL_SECONDS });
  } catch {}
}

async function fetchOfficialTrend(token, playerId, env = {}) {
  const cached = await readCachedTrend(env, playerId);
  if (cached) return cached;
  try {
    const response = await fetch(`${API_BASE}/v1/competition/1/player/${encodeURIComponent(playerId)}/market-value`, {
      method: 'GET',
      headers: { accept: 'application/json', 'x-lang': 'es', authorization: `Bearer ${token}` }
    });
    if (!response.ok) return null;
    const trend = calculateMarketTrend(await response.json());
    if (!trend) return null;
    await writeCachedTrend(env, playerId, trend);
    return trend;
  } catch { return null; }
}

async function getOfficialMarketTrends(token, players = [], env = {}) {
  const ids = [...new Set(players.map(player => String(player?.id || '')).filter(Boolean))];
  const trends = new Map();
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < ids.length) {
      const playerId = ids[nextIndex++];
      const trend = await fetchOfficialTrend(token, playerId, env);
      if (trend) trends.set(playerId, trend);
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_REQUESTS, ids.length) }, worker));
  return trends;
}

async function enrichWithOfficialMarketTrends(token, players = [], env = {}) {
  if (!token || !players.length) return players;
  const trends = await getOfficialMarketTrends(token, players, env);
  return players.map(player => {
    const trend = trends.get(String(player.id));
    if (!trend?.complete) return player;
    return {
      ...player,
      priceTrend1dPct: trend.priceTrend1dPct,
      priceTrend3dPct: trend.priceTrend3dPct,
      priceTrend7dPct: trend.priceTrend7dPct,
      trendMomentum: trend.trendMomentum,
      trendDirection: trend.trendDirection,
      trendSignal: trend.trendSignal,
      trendSource: 'official-history',
      trendLatestAt: trend.latestAt
    };
  });
}

export {
  PERIODS,
  WEIGHTS,
  CACHE_TTL_SECONDS,
  MAX_CONCURRENT_REQUESTS,
  parseMarketValueHistory,
  marketTrendSignal,
  calculateMarketTrend,
  getOfficialMarketTrends,
  enrichWithOfficialMarketTrends
};

export default enrichWithOfficialMarketTrends;
