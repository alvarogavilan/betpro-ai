const { buildLiveRadar, finite } = require('./live-radar-engine');

const TYPE_MAP = Object.freeze({
  'shots on goal': 'shotsOnTarget',
  'total shots': 'totalShots',
  'blocked shots': 'blockedShots',
  'dangerous attacks': 'dangerousAttacks',
  'corner kicks': 'corners',
  'ball possession': 'possession',
  'expected goals': 'xg',
  'fouls': 'fouls',
  'yellow cards': 'yellowCards',
  'red cards': 'redCards',
  'offsides': 'offsides',
  'goalkeeper saves': 'goalkeeperSaves'
});

const LIVE_STATUSES = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE', 'IN_PROGRESS', 'IN-PLAY', 'IN_PLAY']);

function canonical(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function statisticMap(row = {}) {
  const output = {};
  for (const item of Array.isArray(row.statistics) ? row.statistics : []) {
    const key = TYPE_MAP[canonical(item?.type)];
    if (!key) continue;
    output[key] = finite(item?.value);
  }
  return output;
}

function sideForRow(row = {}, fixture = {}, index = 0) {
  const teamId = Number(row?.team?.id);
  const homeId = Number(fixture?.teams?.home?.id ?? fixture?.homeTeamId);
  const awayId = Number(fixture?.teams?.away?.id ?? fixture?.awayTeamId);
  if (Number.isFinite(teamId) && Number.isFinite(homeId) && teamId === homeId) return 'home';
  if (Number.isFinite(teamId) && Number.isFinite(awayId) && teamId === awayId) return 'away';

  const name = canonical(row?.team?.name);
  const homeName = canonical(fixture?.teams?.home?.name ?? fixture?.homeTeam ?? fixture?.home);
  const awayName = canonical(fixture?.teams?.away?.name ?? fixture?.awayTeam ?? fixture?.away);
  if (name && homeName && name === homeName) return 'home';
  if (name && awayName && name === awayName) return 'away';
  return index === 0 ? 'home' : index === 1 ? 'away' : null;
}

function normalizeApiFootballLiveStatistics(rows, fixture = {}) {
  const normalized = { home: {}, away: {} };
  for (const [index, row] of (Array.isArray(rows) ? rows : []).entries()) {
    const side = sideForRow(row, fixture, index);
    if (!side) continue;
    normalized[side] = statisticMap(row);
  }
  return normalized;
}

function normalizeApiFootballStatus(value) {
  const status = String(value || '').toUpperCase();
  return LIVE_STATUSES.has(status) ? 'IN_PROGRESS' : status;
}

function buildApiFootballLiveRadar({ fixture = {}, statistics = [] } = {}) {
  const rawStatus = fixture?.fixture?.status?.short || fixture?.status || '';
  const status = normalizeApiFootballStatus(rawStatus);
  const minute = fixture?.fixture?.status?.elapsed ?? fixture?.minute ?? null;
  const homeTeam = fixture?.teams?.home?.name || fixture?.homeTeam || fixture?.home;
  const awayTeam = fixture?.teams?.away?.name || fixture?.awayTeam || fixture?.away;
  const liveStats = Array.isArray(statistics) && statistics.length
    ? normalizeApiFootballLiveStatistics(statistics, fixture)
    : null;
  return buildLiveRadar({
    status,
    period: String(rawStatus || '').toUpperCase(),
    minute,
    homeTeam,
    awayTeam,
    homeGoals: fixture?.goals?.home ?? null,
    awayGoals: fixture?.goals?.away ?? null,
    liveStats
  });
}

module.exports = {
  TYPE_MAP,
  LIVE_STATUSES,
  canonical,
  statisticMap,
  sideForRow,
  normalizeApiFootballLiveStatistics,
  normalizeApiFootballStatus,
  buildApiFootballLiveRadar
};
