const DEFAULT_TIMEOUT_MS = 3000;
const API_FOOTBALL_FIXTURE_BATCH_SIZE = 20;
const THE_ODDS_API_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const PROVIDERS = Object.freeze({
  generic: 'generic',
  theOddsApi: 'the-odds-api',
  apiFootball: 'api-football'
});

function nowIso() { return new Date().toISOString(); }
function envFlag(value) { return value === true || String(value || '').toLowerCase() === 'true'; }
function clean(value) { return String(value || '').trim(); }
function comparable(value) { return clean(value).toLocaleLowerCase(); }
function configuredProvider(env = {}) { return clean(env.BETPRO_FEED_PROVIDER || env.BETPRO_ODDS_PROVIDER || PROVIDERS.generic).toLowerCase(); }
function redact(value) { return value ? '[REDACTED]' : null; }
function requireSecret(env, key) { const value = clean(env[key]); if (!value) throw new Error(`provider_missing_env_${key}`); return value; }
function requireUrl(env, key = 'BETPRO_FEED_PROVIDER_URL') { const value = clean(env[key]); if (!value) throw new Error(`provider_missing_env_${key}`); return value; }
function withQuery(url, params = {}) {
  const u = new URL(url);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') u.searchParams.set(key, value);
  return u.toString();
}
function timeoutMs(env = {}) { const n = Number(env.BETPRO_FEED_TIMEOUT_MS || DEFAULT_TIMEOUT_MS); return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS; }
async function fetchJson(url, { headers = {}, timeout = DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json', ...headers } });
    if (!res || !res.ok) throw new Error(`provider_http_${res?.status || 'unknown'}`);
    return await res.json().catch(() => { throw new Error('provider_invalid_json'); });
  } finally { clearTimeout(timer); }
}
function marketName(key = '') {
  const k = clean(key).toLowerCase();
  if (['h2h', 'match_winner', 'match winner', 'winner', '1x2'].includes(k)) return 'match_winner';
  if (['totals', 'over_under', 'over/under', 'goals over/under', 'total_goals_over_2_5'].includes(k)) return 'total_goals_over_2_5';
  if (['btts', 'both_teams_to_score', 'both teams score'].includes(k)) return 'both_teams_to_score';
  return k;
}
function totalLine(outcome = {}) {
  const point = Number(outcome.point ?? outcome.handicap ?? outcome.line);
  if (Number.isFinite(point)) return point;
  const name = clean(outcome.name || outcome.value || outcome.selection);
  const match = name.match(/(?:over|under)\s*([0-9]+(?:\.[0-9]+)?)/i);
  return match ? Number(match[1]) : null;
}
function normalizeSelection(market, outcome = {}, context = {}) {
  const name = clean(outcome.name || outcome.value || outcome.selection);
  const normalized = comparable(name);
  if (market === 'match_winner') {
    if (context.homeTeam && normalized === comparable(context.homeTeam)) return 'home';
    if (context.awayTeam && normalized === comparable(context.awayTeam)) return 'away';
    if (['home', '1', 'local'].includes(normalized)) return 'home';
    if (['away', '2', 'visitor', 'visitante'].includes(normalized)) return 'away';
    if (['draw', 'x', 'tie', 'empate'].includes(normalized)) return 'draw';
    return null;
  }
  if (market === 'total_goals_over_2_5') {
    if (totalLine(outcome) !== 2.5) return null;
    if (/^over\b/i.test(name)) return 'over';
    if (/^under\b/i.test(name)) return 'under';
    return null;
  }
  if (market === 'both_teams_to_score') {
    if (['yes', 'sí', 'si', 'true'].includes(normalized)) return 'yes';
    if (['no', 'false'].includes(normalized)) return 'no';
    return null;
  }
  return null;
}
function canonicalQuote(market, outcome, context, fields) {
  const selection = normalizeSelection(market, outcome, context);
  if (!selection) return null;
  return { market, selection, ...fields };
}
function fromGeneric(data, meta = {}) {
  if (!data || !Array.isArray(data.events)) throw new Error('provider_invalid_response');
  return { ...data, source: data.source || meta.provider || PROVIDERS.generic, fetchedAt: data.fetchedAt || nowIso() };
}
function isSoccerSportKey(value) { return clean(value).toLowerCase().startsWith('soccer_'); }
function insideTheOddsApiWindow(event, nowMs = Date.now()) {
  const startsAt = Date.parse(event?.commence_time || '');
  const untilKickoff = startsAt - nowMs;
  return Number.isFinite(startsAt) && untilKickoff >= 0 && untilKickoff <= THE_ODDS_API_PREMATCH_HORIZON_MS;
}
function fromTheOddsApi(data, meta = {}) {
  if (!Array.isArray(data)) throw new Error('provider_invalid_response');
  const fetchedAt = nowIso();
  const events = data.filter(event => isSoccerSportKey(event?.sport_key) && insideTheOddsApiWindow(event)).map((event) => {
    const context = { homeTeam: clean(event.home_team), awayTeam: clean(event.away_team) };
    return {
      id: clean(event.id), sport: 'football', competition: clean(event.sport_title || event.league || event.sport_key),
      startsAt: event.commence_time, homeTeam: context.homeTeam, awayTeam: context.awayTeam, status: 'scheduled',
      odds: (Array.isArray(event.bookmakers) ? event.bookmakers : []).flatMap(book => (Array.isArray(book.markets) ? book.markets : []).flatMap(market => {
        const normalizedMarket = marketName(market.key);
        return (Array.isArray(market.outcomes) ? market.outcomes : []).map(outcome => canonicalQuote(normalizedMarket, outcome, context, {
          decimalOdd: Number(outcome.price), bookmaker: clean(book.title || book.key || meta.provider), timestamp: book.last_update || market.last_update || fetchedAt
        })).filter(Boolean);
      }))
    };
  }).filter(event => event.id && event.homeTeam && event.awayTeam && event.odds.length > 0);
  return { source: PROVIDERS.theOddsApi, fetchedAt, events };
}
function apiFootballFixtureId(row = {}) { return clean(row.fixture?.id || row.id); }
function hasApiFootballTeams(row = {}) { return !!clean(row.teams?.home?.name) && !!clean(row.teams?.away?.name); }
function apiFootballFixturesUrl(oddsUrl, ids) {
  const u = new URL(oddsUrl);
  u.pathname = u.pathname.replace(/\/odds\/?$/i, '/fixtures');
  u.search = '';
  u.searchParams.set('ids', ids.join('-'));
  return u.toString();
}
function chunk(values, size) {
  const groups = [];
  for (let i = 0; i < values.length; i += size) groups.push(values.slice(i, i + size));
  return groups;
}
async function enrichApiFootballRows(data, cfg, fetchImpl = fetch) {
  const rows = Array.isArray(data?.response) ? data.response : null;
  if (!rows) throw new Error('provider_invalid_response');
  const missingIds = [...new Set(rows.filter(row => !hasApiFootballTeams(row)).map(apiFootballFixtureId).filter(Boolean))];
  if (!missingIds.length) return data;
  const lookup = new Map();
  for (const ids of chunk(missingIds, API_FOOTBALL_FIXTURE_BATCH_SIZE)) {
    const fixtureData = await fetchJson(apiFootballFixturesUrl(cfg.url, ids), { headers: cfg.headers, timeout: cfg.timeout, fetchImpl });
    const fixtures = Array.isArray(fixtureData?.response) ? fixtureData.response : [];
    for (const fixtureRow of fixtures) {
      const id = apiFootballFixtureId(fixtureRow);
      if (id) lookup.set(id, fixtureRow);
    }
  }
  return {
    ...data,
    response: rows.map(row => {
      if (hasApiFootballTeams(row)) return row;
      const fixtureRow = lookup.get(apiFootballFixtureId(row));
      if (!fixtureRow) return row;
      return {
        ...row,
        fixture: { ...(fixtureRow.fixture || {}), ...(row.fixture || {}) },
        league: row.league || fixtureRow.league,
        teams: fixtureRow.teams || row.teams
      };
    })
  };
}
function apiFootballPreMatchOdds(row, meta, fetchedAt) {
  const context = { homeTeam: clean(row.teams?.home?.name), awayTeam: clean(row.teams?.away?.name) };
  return (Array.isArray(row.bookmakers) ? row.bookmakers : []).flatMap(book => (Array.isArray(book.bets) ? book.bets : []).flatMap(bet => {
    const normalizedMarket = marketName(bet.name || bet.label);
    return (Array.isArray(bet.values) ? bet.values : []).map(value => canonicalQuote(normalizedMarket, value, context, {
      decimalOdd: Number(value.odd), bookmaker: clean(book.name || meta.provider), timestamp: row.update || fetchedAt
    })).filter(Boolean);
  }));
}
function apiFootballLiveOdds(row, meta, fetchedAt) {
  const context = { homeTeam: clean(row.teams?.home?.name), awayTeam: clean(row.teams?.away?.name) };
  return (Array.isArray(row.odds) ? row.odds : []).flatMap(bet => {
    const normalizedMarket = marketName(bet.name || bet.label);
    return (Array.isArray(bet.values) ? bet.values : [])
      .filter(value => value?.suspended !== true && value?.odd !== undefined && value?.odd !== null)
      .map(value => canonicalQuote(normalizedMarket, value, context, {
        decimalOdd: Number(value.odd), bookmaker: clean(meta.bookmaker || 'API-Football live odds'), timestamp: row.update || fetchedAt
      })).filter(Boolean);
  });
}
function fromApiFootball(data, meta = {}) {
  const rows = Array.isArray(data?.response) ? data.response : null;
  if (!rows) throw new Error('provider_invalid_response');
  const fetchedAt = nowIso();
  const events = rows.map((row) => {
    const fixture = row.fixture || {}; const league = row.league || {}; const teams = row.teams || {};
    const live = Array.isArray(row.odds) && !Array.isArray(row.bookmakers);
    return {
      id: clean(fixture.id || row.fixture || row.id), sport: 'football', competition: clean(league.name || row.league?.name || 'Live'), startsAt: fixture.date || row.update || fetchedAt, homeTeam: clean(teams.home?.name || row.teams?.home?.name), awayTeam: clean(teams.away?.name || row.teams?.away?.name), status: live ? 'in_progress' : 'scheduled',
      odds: live ? apiFootballLiveOdds(row, meta, fetchedAt) : apiFootballPreMatchOdds(row, meta, fetchedAt)
    };
  }).filter(event => event.id && event.startsAt && event.odds.length > 0 && (event.status === 'in_progress' || (event.homeTeam && event.awayTeam)));
  return { source: PROVIDERS.apiFootball, fetchedAt, events };
}
function theOddsApiWindow(nowMs = Date.now()) {
  return { commenceTimeFrom: new Date(nowMs).toISOString(), commenceTimeTo: new Date(nowMs + THE_ODDS_API_PREMATCH_HORIZON_MS).toISOString() };
}
function providerConfig(env = {}) {
  const provider = configuredProvider(env);
  if (!envFlag(env.BETPRO_FEED_PROVIDER_ENABLED)) throw new Error('remote_provider_not_configured');
  if (provider === PROVIDERS.theOddsApi) {
    const apiKey = requireSecret(env, 'BETPRO_THE_ODDS_API_KEY');
    const baseUrl = clean(env.BETPRO_THE_ODDS_API_URL) || 'https://api.the-odds-api.com/v4/sports/soccer_epl/odds';
    const window = theOddsApiWindow();
    return { provider, url: withQuery(baseUrl, { apiKey, regions: env.BETPRO_THE_ODDS_API_REGIONS || 'eu', markets: env.BETPRO_THE_ODDS_API_MARKETS || 'h2h,totals', oddsFormat: 'decimal', ...window }), headers: {}, timeout: timeoutMs(env), secretEnv: ['BETPRO_THE_ODDS_API_KEY'] };
  }
  if (provider === PROVIDERS.apiFootball) {
    const apiKey = requireSecret(env, 'BETPRO_API_FOOTBALL_KEY');
    const url = requireUrl(env, 'BETPRO_API_FOOTBALL_URL');
    return { provider, url, headers: { 'x-apisports-key': apiKey }, timeout: timeoutMs(env), secretEnv: ['BETPRO_API_FOOTBALL_KEY'] };
  }
  return { provider: PROVIDERS.generic, url: requireUrl(env), headers: env.BETPRO_FEED_PROVIDER_TOKEN ? { authorization: `Bearer ${env.BETPRO_FEED_PROVIDER_TOKEN}` } : {}, timeout: timeoutMs(env), secretEnv: env.BETPRO_FEED_PROVIDER_TOKEN ? ['BETPRO_FEED_PROVIDER_TOKEN'] : [] };
}
async function fetchProviderFeed(env = {}, fetchImpl = fetch) {
  const cfg = providerConfig(env);
  let data = await fetchJson(cfg.url, { headers: cfg.headers, timeout: cfg.timeout, fetchImpl });
  if (cfg.provider === PROVIDERS.theOddsApi) return fromTheOddsApi(data, cfg);
  if (cfg.provider === PROVIDERS.apiFootball) {
    data = await enrichApiFootballRows(data, cfg, fetchImpl);
    return fromApiFootball(data, cfg);
  }
  return fromGeneric(data, cfg);
}
function providerStatus(env = {}) {
  let cfg = null; let error = null;
  try { cfg = providerConfig(env); } catch (e) { error = String(e?.message || e); }
  return { enabled: envFlag(env.BETPRO_FEED_PROVIDER_ENABLED), provider: configuredProvider(env), configured: !!cfg, error, timeoutMs: timeoutMs(env), secrets: cfg?.secretEnv?.map(key => ({ key, value: redact(env[key]) })) || [] };
}
module.exports = { PROVIDERS, THE_ODDS_API_PREMATCH_HORIZON_MS, providerConfig, providerStatus, fetchProviderFeed, fromGeneric, fromTheOddsApi, fromApiFootball, enrichApiFootballRows, apiFootballFixturesUrl, marketName, normalizeSelection, isSoccerSportKey, insideTheOddsApiWindow, theOddsApiWindow };
