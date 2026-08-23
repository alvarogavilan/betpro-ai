const API_BASE = 'https://fantasy-api.llt-services.com/api';
const MAX_CONCURRENT_REQUESTS = 6;
const CACHE_TTL_SECONDS = 6 * 60 * 60;

function asId(value) {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function asNumber(value, fallback = NaN) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function optionalNumber(value) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveWeek(value) {
  const parsed = optionalNumber(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function arrayOf(value, keys = []) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const key of keys) if (Array.isArray(value[key])) return value[key];
  return [];
}

function parseCurrentWeek(value) {
  if (!value || typeof value !== 'object') return null;
  const weekNumber = positiveWeek(value.weekNumber);
  if (!weekNumber) return null;
  return {
    weekNumber,
    nextWeek: positiveWeek(value.nextWeek),
    openingWeekDate: typeof value.openingWeekDate === 'string' ? value.openingWeekDate : null,
    closingWeekDate: typeof value.closingWeekDate === 'string' ? value.closingWeekDate : null,
    isLive: value.isLive === true
  };
}

function parseTeamsMaster(value) {
  const teams = new Map();
  for (const entry of arrayOf(value, ['teams'])) {
    if (!entry || typeof entry !== 'object') continue;
    const id = asId(entry.id);
    const name = String(entry.name || '').trim();
    if (!id || !name) continue;
    teams.set(id, { id, name, shortName: String(entry.shortName || '').trim() || null });
  }
  return teams;
}

function parseCalendar(value, teams = new Map()) {
  const matches = [];
  for (const entry of arrayOf(value, ['elements', 'matches'])) {
    if (!entry || typeof entry !== 'object') continue;
    const localId = asId(entry.localId || entry?.local?.id);
    const visitorId = asId(entry.visitorId || entry?.visitor?.id);
    const id = asId(entry.id);
    const date = typeof (entry.matchDate || entry.date) === 'string' ? (entry.matchDate || entry.date) : null;
    if (!id || !localId || !visitorId || !date || !Number.isFinite(Date.parse(date))) continue;
    const localMaster = teams.get(localId);
    const visitorMaster = teams.get(visitorId);
    matches.push({
      id,
      date,
      local: {
        id: localId,
        name: String(entry?.local?.name || localMaster?.name || `Equipo ${localId}`),
        shortName: localMaster?.shortName || null
      },
      visitor: {
        id: visitorId,
        name: String(entry?.visitor?.name || visitorMaster?.name || `Equipo ${visitorId}`),
        shortName: visitorMaster?.shortName || null
      },
      matchState: optionalNumber(entry.matchState)
    });
  }
  return matches.sort((left, right) => Date.parse(left.date) - Date.parse(right.date));
}

function parseRecentForm(value, currentWeek = null) {
  if (!value || typeof value !== 'object') return null;
  const master = value.playerMaster && typeof value.playerMaster === 'object'
    ? value.playerMaster
    : value.player && typeof value.player === 'object'
      ? value.player
      : value;
  const stats = arrayOf(master.playerStats || master.lastStats);
  const validCurrentWeek = positiveWeek(currentWeek);
  const weekLimit = validCurrentWeek || Infinity;
  const normalized = stats.flatMap(entry => {
    if (!entry || typeof entry !== 'object') return [];
    const weekNumber = positiveWeek(entry.weekNumber);
    const points = optionalNumber(entry.totalPoints ?? entry.points ?? entry.weekPoints);
    if (!weekNumber || points == null || weekNumber >= weekLimit) return [];
    return [{ weekNumber, points }];
  }).sort((a, b) => a.weekNumber - b.weekNumber);
  const lastFive = normalized.slice(-5);
  const last5Avg = lastFive.length
    ? Number((lastFive.reduce((sum, item) => sum + item.points, 0) / lastFive.length).toFixed(2))
    : null;
  return {
    playerId: asId(master.id),
    teamId: asId(master?.team?.id || master.teamId),
    teamName: String(master?.team?.name || ''),
    last5Avg,
    recentWeeks: lastFive,
    gamesObserved: lastFive.length
  };
}

function fixtureForTeam(teamId, calendar = []) {
  if (!teamId) return null;
  for (const match of calendar) {
    if (match.local.id === teamId) {
      return { matchId: match.id, date: match.date, home: true, opponentId: match.visitor.id, opponent: match.visitor.name, matchState: match.matchState };
    }
    if (match.visitor.id === teamId) {
      return { matchId: match.id, date: match.date, home: false, opponentId: match.local.id, opponent: match.local.name, matchState: match.matchState };
    }
  }
  return null;
}

async function upstreamJson(token, path) {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: 'GET',
      headers: { accept: 'application/json', 'x-lang': 'es', authorization: `Bearer ${token}` }
    });
    if (!response.ok) return null;
    return await response.json();
  } catch { return null; }
}

async function kvGet(env, key) {
  if (!env?.LIVE_KV?.get) return null;
  try {
    const raw = await env.LIVE_KV.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function kvPut(env, key, value) {
  if (!env?.LIVE_KV?.put || value == null) return;
  try { await env.LIVE_KV.put(key, JSON.stringify(value), { expirationTtl: CACHE_TTL_SECONDS }); } catch {}
}

async function loadJornadaCalendar(token, currentWeek, env = {}) {
  const week = positiveWeek(currentWeek);
  if (!week) return { teams: new Map(), calendar: [] };
  const cacheKey = `fantasy:jornada-context:${week}`;
  const cached = await kvGet(env, cacheKey);
  if (cached?.teams && Array.isArray(cached.teams) && Array.isArray(cached.calendar)) {
    return { teams: new Map(cached.teams.map(team => [String(team.id), team])), calendar: cached.calendar };
  }
  const [teamsRaw, calendarRaw] = await Promise.all([
    upstreamJson(token, '/v3/teams-master'),
    upstreamJson(token, `/v1/competition/1/calendar?weekNumber=${encodeURIComponent(week)}`)
  ]);
  const teams = parseTeamsMaster(teamsRaw);
  const calendar = parseCalendar(calendarRaw, teams);
  await kvPut(env, cacheKey, { teams: [...teams.values()], calendar });
  return { teams, calendar };
}

async function loadRecentForms(token, leagueId, players = [], currentWeek = null, env = {}) {
  const ids = [...new Set(players.map(player => String(player?.id || '')).filter(Boolean))];
  const forms = new Map();
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < ids.length) {
      const playerId = ids[nextIndex++];
      const cacheKey = `fantasy:recent-form:${leagueId}:${playerId}:${positiveWeek(currentWeek) || 'na'}`;
      let form = await kvGet(env, cacheKey);
      if (!form) {
        const raw = await upstreamJson(token, `/v1/competition/1/player/${encodeURIComponent(playerId)}/league/${encodeURIComponent(leagueId)}`);
        form = parseRecentForm(raw, currentWeek);
        if (form) await kvPut(env, cacheKey, form);
      }
      if (form) forms.set(playerId, form);
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_REQUESTS, ids.length) }, worker));
  return forms;
}

async function enrichWithJornadaContext(token, leagueId, players = [], weekRaw = null, env = {}) {
  if (!token || !leagueId || !players.length) return { players, week: parseCurrentWeek(weekRaw), calendar: [] };
  const week = parseCurrentWeek(weekRaw);
  const currentWeek = week?.weekNumber ?? null;
  const [{ teams, calendar }, forms] = await Promise.all([
    loadJornadaCalendar(token, currentWeek, env),
    loadRecentForms(token, leagueId, players, currentWeek, env)
  ]);
  const enriched = players.map(player => {
    const form = forms.get(String(player.id));
    const teamId = String(player.teamId || form?.teamId || '');
    const team = teams.get(teamId);
    const fixture = fixtureForTeam(teamId, calendar);
    const hasRecentForm = form?.last5Avg != null && Number.isFinite(Number(form.last5Avg));
    return {
      ...player,
      teamId,
      teamName: String(player.teamName || form?.teamName || team?.name || ''),
      ...(hasRecentForm ? { last5Avg: Number(form.last5Avg), recentWeeks: form.recentWeeks, recentGamesObserved: form.gamesObserved } : {}),
      ...(fixture ? { fixture } : {})
    };
  });
  return { players: enriched, week, calendar };
}

export {
  MAX_CONCURRENT_REQUESTS,
  CACHE_TTL_SECONDS,
  parseCurrentWeek,
  parseTeamsMaster,
  parseCalendar,
  parseRecentForm,
  fixtureForTeam,
  loadRecentForms,
  enrichWithJornadaContext
};

export default enrichWithJornadaContext;
