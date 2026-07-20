const DEFAULT_TIMEOUT_MS = 3000;
const API_FOOTBALL_FIXTURE_BATCH_SIZE = 20;
const API_FOOTBALL_BASE_URL = 'https://v3.football.api-sports.io';
const API_FOOTBALL_ODDS_PAGE = 1;
const API_FOOTBALL_MAX_DATE_PROBES = 2;
const PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const PROVIDERS = Object.freeze({
  generic: 'generic',
  theOddsApi: 'the-odds-api',
  apiFootball: 'api-football'
});

function nowIso(nowMs = Date.now()) { return new Date(nowMs).toISOString(); }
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
function fromTheOddsApi(data, meta = {}) {
  if (!Array.isArray(data)) throw new Error('provider_invalid_response');
  const fetchedAt = nowIso();
  const events = data.map((event) => {
    const context = { homeTeam: clean(event.home_team), awayTeam: clean(event.away_team) };
    return {
      id: clean(event.id), sport: clean(event.sport_key || event.sport_title || 'football').toLowerCase(), competition: clean(event.sport_title || event.league || event.sport_key),
      startsAt: event.commence_time, homeTeam: context.homeTeam, awayTeam: context.awayTeam, status: 'scheduled',
      odds: (Array.isArray(event.bookmakers) ? event.bookmakers : []).flatMap(book => (Array.isArray(book.markets) ? book.markets : []).flatMap(market => {
        const normalizedMarket = marketName(market.key);
        return (Array.isArray(market.outcomes) ? market.outcomes : []).map(outcome => canonicalQuote(normalizedMarket, outcome, context, {
          decimalOdd: Number(outcome.price), bookmaker: clean(book.title || book.key || meta.provider), timestamp: book.last_update || market.last_update || fetchedAt
        })).filter(Boolean);
      }))
    };
  });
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
function fromApiFootball(data, meta = {}, nowMs = Date.now()) {
  const rows = Array.isArray(data?.response) ? data.response : null;
  if (!rows) throw new Error('provider_invalid_response');
  const fetchedAt = nowIso(nowMs);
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
function normalizeApiFootballBaseUrl(value) {
  const configured = clean(value);
  if (!configured) return API_FOOTBALL_BASE_URL;
  try {
    const parsed = new URL(configured);
    return parsed.hostname === 'v3.football.api-sports.io' ? `${parsed.protocol}//${parsed.host}` : API_FOOTBALL_BASE_URL;
  } catch { return API_FOOTBALL_BASE_URL; }
}
function utcDate(nowMs = Date.now(), offsetDays = 0) {
  const value = new Date(nowMs + offsetDays * 24 * 60 * 60 * 1000);
  return value.toISOString().slice(0, 10);
}
function apiFootballPrematchDates(nowMs = Date.now()) {
  return [...new Set(Array.from({ length:API_FOOTBALL_MAX_DATE_PROBES }, (_, index) => utcDate(nowMs, index)))];
}
function apiFootballOddsUrl(baseUrl, date, page = API_FOOTBALL_ODDS_PAGE) {
  return withQuery(`${normalizeApiFootballBaseUrl(baseUrl)}/odds`, { date, timezone:'UTC', page });
}
function apiFootballErrors(data = {}) {
  const errors = data?.errors;
  if (!errors) return '';
  if (typeof errors === 'string') return clean(errors);
  if (Array.isArray(errors)) return errors.map(clean).filter(Boolean).join(' | ');
  if (typeof errors === 'object') return Object.values(errors).flat().map(clean).filter(Boolean).join(' | ');
  return '';
}
function withinPrematchHorizon(event = {}, nowMs = Date.now()) {
  const startsAt = Date.parse(event?.startsAt || '');
  const remaining = startsAt - nowMs;
  return Number.isFinite(startsAt) && remaining >= 0 && remaining <= PREMATCH_HORIZON_MS;
}
async function fetchApiFootballPrematchFeed(env = {}, cfg, fetchImpl = fetch, nowMs = Date.now()) {
  const attempts = [];
  for (const date of apiFootballPrematchDates(nowMs)) {
    const url = apiFootballOddsUrl(cfg.apiBase, date);
    const data = await fetchJson(url, { headers:cfg.headers, timeout:cfg.timeout, fetchImpl });
    const providerError = apiFootballErrors(data);
    if (providerError) throw new Error(`api_football_error_${providerError}`);
    const rows = Array.isArray(data?.response) ? data.response.slice(0, 10) : null;
    if (!rows) throw new Error('provider_invalid_response');
    attempts.push({ date,oddsRows:rows.length });
    if (!rows.length) continue;
    const datedCfg = { ...cfg,url };
    const enriched = await enrichApiFootballRows({ ...data,response:rows }, datedCfg, fetchImpl);
    const feed = fromApiFootball(enriched, datedCfg, nowMs);
    const events = feed.events.filter(event => withinPrematchHorizon(event, nowMs));
    if (events.length) return { ...feed,events,discovery:{ mode:'official_date_bounded_prematch_odds',attempts,maxDateProbes:API_FOOTBALL_MAX_DATE_PROBES,maxOddsRowsPerDate:10 } };
  }
  return { source:PROVIDERS.apiFootball,fetchedAt:nowIso(nowMs),events:[],discovery:{ mode:'official_date_bounded_prematch_odds',attempts,maxDateProbes:API_FOOTBALL_MAX_DATE_PROBES,maxOddsRowsPerDate:10 } };
}
function providerConfig(env = {}) {
  const provider = configuredProvider(env);
  if (!envFlag(env.BETPRO_FEED_PROVIDER_ENABLED)) throw new Error('remote_provider_not_configured');
  if (provider === PROVIDERS.theOddsApi) {
    const apiKey = requireSecret(env, 'BETPRO_THE_ODDS_API_KEY');
    const baseUrl = clean(env.BETPRO_THE_ODDS_API_URL) || 'https://api.the-odds-api.com/v4/sports/soccer_epl/odds';
    return { provider, url:withQuery(baseUrl, { apiKey,regions:env.BETPRO_THE_ODDS_API_REGIONS || 'eu',markets:env.BETPRO_THE_ODDS_API_MARKETS || 'h2h,totals',oddsFormat:'decimal' }),headers:{},timeout:timeoutMs(env),secretEnv:['BETPRO_THE_ODDS_API_KEY'] };
  }
  if (provider === PROVIDERS.apiFootball) {
    const apiKey = requireSecret(env, 'BETPRO_API_FOOTBALL_KEY');
    const apiBase = normalizeApiFootballBaseUrl(env.BETPRO_API_FOOTBALL_URL);
    return { provider,url:apiFootballOddsUrl(apiBase,utcDate()),apiBase,configuredUrlPresent:Boolean(clean(env.BETPRO_API_FOOTBALL_URL)),configuredUrlNormalized:clean(env.BETPRO_API_FOOTBALL_URL)!==apiFootballOddsUrl(apiBase,utcDate()),headers:{'x-apisports-key':apiKey},timeout:timeoutMs(env),secretEnv:['BETPRO_API_FOOTBALL_KEY'] };
  }
  return { provider:PROVIDERS.generic,url:requireUrl(env),headers:env.BETPRO_FEED_PROVIDER_TOKEN ? {authorization:`Bearer ${env.BETPRO_FEED_PROVIDER_TOKEN}`} : {},timeout:timeoutMs(env),secretEnv:env.BETPRO_FEED_PROVIDER_TOKEN ? ['BETPRO_FEED_PROVIDER_TOKEN'] : [] };
}
async function fetchProviderFeed(env = {}, fetchImpl = fetch, nowMs = Date.now()) {
  const cfg = providerConfig(env);
  if (cfg.provider === PROVIDERS.apiFootball) return fetchApiFootballPrematchFeed(env,cfg,fetchImpl,nowMs);
  const data = await fetchJson(cfg.url, { headers:cfg.headers,timeout:cfg.timeout,fetchImpl });
  if (cfg.provider === PROVIDERS.theOddsApi) return fromTheOddsApi(data,cfg);
  return fromGeneric(data,cfg);
}
function providerStatus(env = {}) {
  let cfg = null; let error = null;
  try { cfg = providerConfig(env); } catch (e) { error = String(e?.message || e); }
  return { enabled:envFlag(env.BETPRO_FEED_PROVIDER_ENABLED),provider:configuredProvider(env),configured:!!cfg,error,timeoutMs:timeoutMs(env),apiBase:cfg?.provider===PROVIDERS.apiFootball?cfg.apiBase:null,configuredUrlPresent:cfg?.configuredUrlPresent??null,configuredUrlNormalized:cfg?.configuredUrlNormalized??null,secrets:cfg?.secretEnv?.map(key => ({key,value:redact(env[key])})) || [] };
}
module.exports = { PROVIDERS,API_FOOTBALL_BASE_URL,API_FOOTBALL_FIXTURE_BATCH_SIZE,API_FOOTBALL_MAX_DATE_PROBES,PREMATCH_HORIZON_MS,providerConfig,providerStatus,fetchProviderFeed,fetchApiFootballPrematchFeed,fromGeneric,fromTheOddsApi,fromApiFootball,enrichApiFootballRows,apiFootballFixturesUrl,normalizeApiFootballBaseUrl,apiFootballPrematchDates,apiFootballOddsUrl,apiFootballErrors,withinPrematchHorizon,marketName,normalizeSelection };