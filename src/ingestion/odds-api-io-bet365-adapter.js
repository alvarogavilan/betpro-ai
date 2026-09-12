const fullMarketNormalizer = require('./bet365-market-normalizer.js');
const marketTaxonomy = require('./prematch-market-taxonomy.js');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization.js');
const { sameFixture } = require('./bet365-reference-joiner.js');

const BASE_URL = 'https://api.odds-api.io/v3';
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const DEFAULT_EVENT_LIMIT = 200;
const MAX_EVENT_LIMIT = 250;
const MAX_MULTI_EVENT_IDS = 10;
// 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed this
// odds-api.io plan only has Bet365 and Winamax FR selected -- requesting names the plan doesn't
// cover makes the whole multi-bookmaker request capability-blocked (real HTTP 403).
const DEFAULT_CONSENSUS_BOOKMAKERS = 'Bet365';
const REFERENCE_CACHE_TTL_MS = 60 * 1000;
const CATALOG_CACHE_KEY = 'provider:odds-api-io:bet365-catalog:v1';
const CATALOG_FRESH_TTL_MS = 10 * 60 * 1000;
const CATALOG_STALE_FALLBACK_TTL_MS = 6 * 60 * 60 * 1000;
const MARKET_ALIASES = Object.freeze({
  BTTS:'btts',
  'BOTH TEAMS TO SCORE':'btts',
  OU:'total_goals',
  TOTAL:'total_goals',
  TOTALS:'total_goals',
  'TOTAL GOALS':'total_goals',
  'OVER/UNDER':'total_goals',
  AH:'asian_handicap',
  'ASIAN HANDICAP':'asian_handicap',
  HANDICAP:'asian_handicap',
  SPREAD:'asian_handicap',
  CORNERS:'total_corners',
  'TOTAL CORNERS':'total_corners',
  CARDS:'total_cards',
  'TOTAL CARDS':'total_cards'
});
// 2026-08-03 (1X2-bias fix): previously only match_winner/both_teams_to_score/
// total_goals_over_2_5 could ever get a real Bet365-verified 3-bookmaker consensus through
// this module -- bet365-market-normalizer.js's normalizeBet365MarketRows() (used just below
// in normalizeGovernedMarketsForBookmaker) already correctly parses double_chance, draw_no_bet,
// asian_handicap, european_handicap, total_corners, and total_cards from real bookmaker
// payloads, but pipelineCanonicalQuote() silently discarded every one of them before they
// ever reached consensus -- regardless of how much real depth existed. That was the actual
// structural cause of 1X2 dominating survivors: those three families were the ONLY ones this
// module could ever produce a verified consensus for, no matter what real data was available.
// Expanded to every family the normalizer already handles. MIN_VALID_BOOKMAKERS (3, via
// Bet365 completeness in governedConsensusMarket is mandatory, and every
// line-bearing family added here is grouped by its EXACT line (never merging e.g. a 2.5
// handicap with a 3.0 handicap as the same market) -- see LINE_GROUPED_MARKETS below.
// 2026-09-12 (real production evidence, issue #837, explicit CEO request: "asegúrate que el
// prematch cubre todo lo que hay, tiros, córners, tarjetas y todas las variables de cada
// evento"): widened from a small hand-duplicated subset to every family
// prematch-market-taxonomy.js's own AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES already considers a
// first-class, real, deliverable market (excluding player-scoped families, which that taxonomy
// itself never marks auto-eligible). total_goals_over_2_5 stays as its own fixed-2.5 special case
// (11 real downstream consumers key off that exact name) alongside the new generic total_goals.
const GOVERNED_PREMATCH_MARKETS = Object.freeze(new Set([
  'match_winner','both_teams_to_score','total_goals_over_2_5','total_goals',
  'double_chance','draw_no_bet','asian_handicap','european_handicap',
  'total_corners','asian_corners','corner_winner','team_corners',
  'total_cards','asian_cards','card_winner','team_cards',
  'total_shots','shots_on_target','team_shots','team_shots_on_target',
  'team_total_goals','first_team_to_score','last_team_to_score','odd_even_goals','clean_sheet','win_to_nil'
]));
// Families whose real line varies per real Bet365 quote -- each exact line is its own market
// (never merged with a different line, the same "Bet365-line-first" principle used everywhere
// else in this pipeline). total_goals_over_2_5 is deliberately excluded: pipelineCanonicalQuote()
// already fixes its line at exactly 2.5 by construction, so it never needs per-call grouping.
const LINE_GROUPED_MARKETS = Object.freeze(new Set([
  'asian_handicap','european_handicap','total_goals',
  'total_corners','asian_corners','team_corners',
  'total_cards','asian_cards','team_cards',
  'total_shots','shots_on_target','team_shots','team_shots_on_target','team_total_goals'
]));
// Families where a single quote only identifies a real, distinct market once anchored to WHICH
// team it's about (e.g. "home team total corners over 5.5" and "away team total corners over
// 5.5" are two different real markets that happen to share family/selection/line) -- reuses
// prematch-market-taxonomy.js's own TEAM_REQUIRED_FAMILIES so this module never drifts from the
// single source of truth for which families carry that dimension.
const TEAM_SCOPED_MARKETS = marketTaxonomy.TEAM_REQUIRED_FAMILIES;
let pendingConsensusReferenceFeed = null;

function clean(value) { return String(value || '').trim(); }
function nowIso(nowMs = Date.now()) { return new Date(nowMs).toISOString(); }
function requireKey(env = {}) {
  const key = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!key) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  return key;
}
function eventLimit(env = {}) {
  return Math.max(1, Math.min(MAX_EVENT_LIMIT, Number(env.BETPRO_ODDS_API_IO_EVENT_LIMIT || DEFAULT_EVENT_LIMIT)));
}
function consensusBookmakers() {
  return ['Bet365'];
}
function apiUrl(path, params = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  return url.toString();
}
async function fetchJson(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: { accept: 'application/json' } });
  if (!response?.ok) throw new Error(`odds_api_io_http_${response?.status || 'unknown'}`);
  return response.json().catch(() => { throw new Error('odds_api_io_invalid_json'); });
}
function insidePrematchWindow(event, nowMs = Date.now()) {
  const kickoffMs = Date.parse(event?.date || event?.startsAt || '');
  const untilKickoff = kickoffMs - nowMs;
  return Number.isFinite(kickoffMs) && untilKickoff >= 0 && untilKickoff <= MAX_PREMATCH_HORIZON_MS;
}
// 2026-08-04 (issue #837, CEO candidate-prioritization directive): among fixtures already inside
// the 24h prematch horizon (insidePrematchWindow above), real high-liquidity, near-kickoff
// fixtures are the ones a bookmaker actually re-quotes often enough to still be fresh by the
// time a downstream consensus/third-bookmaker call reaches them -- MAX_SCAN_LIMIT/scanLimit in
// the consensus callers below only ever examine the first few candidates, so their order
// directly decides which real API-Football calls get spent. This never estimates or invents a
// competition's real liquidity: it only recognizes well-known top-flight domestic leagues and
// major European club competitions by name; anything unrecognized keeps its natural
// (kickoff-only) order and is never excluded, only not moved to the front.
const HIGH_LIQUIDITY_COMPETITION_PATTERNS = Object.freeze([
  /premier league/i, /la ?liga/i, /serie a/i, /bundesliga/i, /ligue 1/i,
  /champions league/i, /europa league/i, /conference league/i,
  /eredivisie/i, /primeira liga/i, /liga portugal/i, /championship/i
]);
function competitionLiquidityScore(competition) {
  const name = clean(competition);
  if (!name) return 0;
  return HIGH_LIQUIDITY_COMPETITION_PATTERNS.some(pattern => pattern.test(name)) ? 1 : 0;
}
function prioritizeCandidates(events = []) {
  return (Array.isArray(events) ? [...events] : []).sort((a, b) => {
    const liquidityDelta = competitionLiquidityScore(b.competition) - competitionLiquidityScore(a.competition);
    if (liquidityDelta !== 0) return liquidityDelta;
    const kickoffA = Date.parse(a.startsAt || '');
    const kickoffB = Date.parse(b.startsAt || '');
    return (Number.isFinite(kickoffA) ? kickoffA : Infinity) - (Number.isFinite(kickoffB) ? kickoffB : Infinity);
  });
}
function normalizeCatalogEvent(event = {}) {
  return { id:clean(event.id), sport:'football', competition:clean(event.league?.name || event.league || event.competition || ''), startsAt:event.date || event.startsAt, homeTeam:clean(event.home || event.homeTeam), awayTeam:clean(event.away || event.awayTeam), status:'scheduled' };
}
function catalogStore(env = {}) { return env?.LIVE_KV || env?.BETPRO_MEMORY || null; }
async function readCatalogCache(env = {}) {
  const store = catalogStore(env);
  if (!store?.get) return null;
  try {
    const raw = await store.get(CATALOG_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && Array.isArray(parsed.events) && Number.isFinite(Date.parse(parsed.fetchedAt || '')) ? parsed : null;
  } catch (_) { return null; }
}
async function writeCatalogCache(env = {}, events = [], nowMs = Date.now()) {
  const store = catalogStore(env);
  if (!store?.put) return;
  try {
    await store.put(CATALOG_CACHE_KEY, JSON.stringify({ fetchedAt:nowIso(nowMs), events }), { expirationTtl:Math.ceil(CATALOG_STALE_FALLBACK_TTL_MS / 1000) });
  } catch (_) {}
}
function usableCachedCatalog(cached, nowMs = Date.now(), maxAgeMs = CATALOG_FRESH_TTL_MS) {
  if (!cached) return null;
  const ageMs = nowMs - Date.parse(cached.fetchedAt || '');
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) return null;
  return cached.events.filter(event => insidePrematchWindow(event, nowMs)).map(normalizeCatalogEvent);
}
async function fetchBet365PrematchEvents(env = {}, fetchImpl = fetch, nowMs = Date.now()) {
  const apiKey = requireKey(env);
  const cached = await readCatalogCache(env);
  const freshCached = usableCachedCatalog(cached, nowMs, CATALOG_FRESH_TTL_MS);
  if (freshCached) return prioritizeCandidates(freshCached);
  try {
    const payload = await fetchJson(apiUrl('/events', { apiKey, sport:'football', status:'pending', bookmaker:'Bet365', limit:eventLimit(env) }), fetchImpl);
    if (!Array.isArray(payload)) throw new Error('odds_api_io_invalid_events_response');
    const events = payload.filter(event => insidePrematchWindow(event, nowMs)).map(normalizeCatalogEvent);
    await writeCatalogCache(env, events, nowMs);
    return prioritizeCandidates(events);
  } catch (error) {
    if (clean(error?.message || error) === 'odds_api_io_http_429') {
      const staleCached = usableCachedCatalog(cached, nowMs, CATALOG_STALE_FALLBACK_TTL_MS);
      if (staleCached) return prioritizeCandidates(staleCached);
    }
    throw error;
  }
}
function freshMarketTimestamp(market = {}, payload = {}, nowMs = Date.now()) {
  const updatedAt = market?.updatedAt || payload?.updatedAt || null;
  const ageMs = nowMs - Date.parse(updatedAt || '');
  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= MAX_QUOTE_AGE_MS ? updatedAt : null;
}
function normalizeMoneyline(event, payload, nowMs = Date.now()) {
  const markets = payload?.bookmakers?.Bet365;
  if (!Array.isArray(markets)) return [];
  const market = markets.find(item => clean(item?.name).toUpperCase() === 'ML');
  const row = Array.isArray(market?.odds) ? market.odds[0] : null;
  const updatedAt = freshMarketTimestamp(market, payload, nowMs);
  if (!row || !updatedAt) return [];
  return ['home','draw','away'].map(selection => ({ market:'match_winner', period:'full_match', selection, decimalOdd:Number(row[selection]), bookmaker:'Bet365', timestamp:updatedAt })).filter(quote => Number.isFinite(quote.decimalOdd) && quote.decimalOdd > 1);
}
function canonicalAlternativeMarket(value) {
  const normalized = clean(value).toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (MARKET_ALIASES[normalized]) return MARKET_ALIASES[normalized];
  if (/BOTH TEAMS/.test(normalized) && /SCORE/.test(normalized)) return 'btts';
  if (/ASIAN/.test(normalized) && /HANDICAP/.test(normalized)) return 'asian_handicap';
  if (/TOTAL/.test(normalized) && /GOALS?/.test(normalized)) return 'total_goals';
  if (/TOTAL/.test(normalized) && /CORNERS?/.test(normalized)) return 'total_corners';
  if (/TOTAL/.test(normalized) && /CARDS?/.test(normalized)) return 'total_cards';
  return null;
}
function canonicalAlternativeSelection(value) {
  const normalized = clean(value).toLowerCase().replace(/\s+/g, '_');
  const aliases = { '1':'home', '2':'away', x:'draw', home:'home', away:'away', draw:'draw', yes:'yes', no:'no', over:'over', under:'under' };
  return aliases[normalized] || normalized || null;
}
function alternativeRows(market = {}) {
  if (Array.isArray(market.odds)) return market.odds;
  if (Array.isArray(market.selections)) return market.selections;
  if (market.odds && typeof market.odds === 'object') return [market.odds];
  return [];
}
function expandAlternativeRow(row = {}) {
  const explicit = row.selection ?? row.name ?? row.outcome ?? row.side;
  if (explicit !== undefined && explicit !== null) return [row];
  const expanded = [];
  for (const selection of ['yes','no','over','under','home','draw','away']) {
    const decimalOdd = Number(row[selection]);
    if (Number.isFinite(decimalOdd) && decimalOdd > 1) expanded.push({ ...row, selection, decimalOdd });
  }
  return expanded;
}
function normalizeAlternativeMarketsForBookmaker(bookmaker, markets = [], payload = {}, nowMs = Date.now()) {
  const quotes = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    const marketName = canonicalAlternativeMarket(market?.name || market?.market);
    const timestamp = freshMarketTimestamp(market, payload, nowMs);
    if (!marketName || !timestamp) continue;
    for (const row of alternativeRows(market)) {
      for (const expanded of expandAlternativeRow(row)) {
        const decimalOdd = Number(expanded.decimalOdd ?? expanded.odds ?? expanded.price ?? expanded.odd);
        const selection = canonicalAlternativeSelection(expanded.selection ?? expanded.name ?? expanded.outcome ?? expanded.side);
        const rawLine = expanded.line ?? expanded.handicap ?? expanded.total ?? expanded.hdp;
        const line = rawLine === undefined || rawLine === null || rawLine === '' ? null : Number(rawLine);
        if (!selection || !Number.isFinite(decimalOdd) || decimalOdd <= 1) continue;
        const quote = { market:marketName, period:'full_match', selection, decimalOdd, bookmaker:clean(bookmaker), timestamp };
        if (Number.isFinite(line)) quote.line = line;
        quotes.push(quote);
      }
    }
  }
  return quotes;
}
function normalizeAlternativeMarkets(payload = {}, nowMs = Date.now()) {
  const bookmakers = payload?.bookmakers || {};
  const bookmakerKey = Object.keys(bookmakers).find(name => name.toLowerCase() === 'bet365');
  return bookmakerKey ? normalizeAlternativeMarketsForBookmaker(bookmakerKey, bookmakers[bookmakerKey], payload, nowMs) : [];
}
function quoteIdentity(quote = {}) {
  return [clean(quote.bookmaker).toLowerCase(),clean(quote.market),clean(quote.period || 'full_match'),clean(quote.selection),quote.line ?? '',clean(quote.team),clean(quote.player)].join('|');
}
// Every family governed here except the two hand-special-cased ones above (match_winner, btts)
// and the fixed-2.5 total_goals_over_2_5 case below -- kept as ITS OWN set (not simply "every
// GOVERNED_PREMATCH_MARKETS entry") so a market added to GOVERNED_PREMATCH_MARKETS in the future
// must always be deliberately added here too, never silently inherited.
const EXPANDED_GOVERNED_FAMILIES = Object.freeze(new Set([
  'double_chance','draw_no_bet','asian_handicap','european_handicap','total_goals',
  'total_corners','asian_corners','corner_winner','team_corners',
  'total_cards','asian_cards','card_winner','team_cards',
  'total_shots','shots_on_target','team_shots','team_shots_on_target',
  'team_total_goals','first_team_to_score','last_team_to_score','odd_even_goals','clean_sheet','win_to_nil'
]));
function pipelineCanonicalQuote(quote = {}) {
  const family = marketTaxonomy.canonicalMarketFamily(quote.market || quote.family);
  if (family === 'match_winner') return { ...quote, market:'match_winner', family:'match_winner', period:quote.period || 'full_match' };
  if (family === 'btts') return { ...quote, market:'both_teams_to_score', family:'both_teams_to_score', period:quote.period || 'full_match' };
  // total_goals at exactly the 2.5 line keeps its historical, byte-identical mapping to the
  // dedicated total_goals_over_2_5 family (see the 11 real downstream consumers of that exact
  // family name). Any OTHER real Bet365-quoted line (1.5, 3.5, ...) previously had no path
  // through this module at all -- falls through below to be governed generically like every
  // other line-bearing family (asian_handicap, total_corners, ...), never merged with the 2.5 case.
  if (family === 'total_goals' && marketTaxonomy.finiteLine(quote.line) === 2.5) {
    return { ...quote, market:'total_goals_over_2_5', family:'total_goals_over_2_5', period:quote.period || 'full_match', line:2.5 };
  }
  if (!EXPANDED_GOVERNED_FAMILIES.has(family)) return null;
  const required = marketTaxonomy.requiredSelectionsForMarket({ family });
  const selection = clean(quote.selection);
  if (!required || !required.includes(selection)) return null;
  // A team-scoped family (e.g. team_corners) with no resolved team can never be identified as a
  // specific real market -- reject rather than guess which side it was about. The normalizer
  // (bet365-market-normalizer-base.js's teamFrom()) already resolves this from the real payload
  // whenever possible; ...quote below preserves whatever it found.
  if (TEAM_SCOPED_MARKETS.has(family) && !clean(quote.team)) return null;
  const lineRequired = marketTaxonomy.LINE_REQUIRED_FAMILIES.has(family);
  const line = lineRequired ? marketTaxonomy.finiteLine(quote.line) : null;
  if (lineRequired && line === null) return null;
  return { ...quote, market:family, family, period:quote.period || 'full_match', selection, ...(lineRequired ? { line } : {}) };
}
function normalizeGovernedMarketsForBookmaker(bookmaker, markets = [], payload = {}, nowMs = Date.now()) {
  const freshMarkets = markets.flatMap(market => {
    const timestamp = freshMarketTimestamp(market, payload, nowMs);
    return timestamp ? [{ ...market, timestamp, updatedAt:timestamp }] : [];
  });
  const full = fullMarketNormalizer.normalizeBet365MarketRows(freshMarkets, { bookmaker:clean(bookmaker), timestamp:payload?.updatedAt || null });
  const alternatives = normalizeAlternativeMarketsForBookmaker(bookmaker, markets, payload, nowMs);
  return [...full, ...alternatives].map(pipelineCanonicalQuote).filter(Boolean);
}
function normalizeFullBet365Markets(payload = {}, nowMs = Date.now()) {
  const bookmakers = payload?.bookmakers || {};
  const bookmakerKey = Object.keys(bookmakers).find(name => name.toLowerCase() === 'bet365');
  if (!bookmakerKey || !Array.isArray(bookmakers[bookmakerKey])) return [];
  return normalizeGovernedMarketsForBookmaker(bookmakerKey, bookmakers[bookmakerKey], payload, nowMs);
}
function normalizeBet365Markets(event, payload, nowMs = Date.now()) {
  const merged = new Map();
  for (const quote of [...normalizeMoneyline(event, payload, nowMs),...normalizeFullBet365Markets(payload, nowMs)]) {
    const canonical = pipelineCanonicalQuote(quote);
    if (canonical) merged.set(quoteIdentity(canonical), canonical);
  }
  return [...merged.values()];
}
function normalizeAllGovernedMarkets(event, payload, nowMs = Date.now()) {
  const quotes = [];
  for (const [bookmaker, markets] of Object.entries(payload?.bookmakers || {})) {
    if (canonicalBookmakerKey(bookmaker) !== 'bet365' || !Array.isArray(markets)) continue;
    const moneyline = markets.find(item => clean(item?.name).toUpperCase() === 'ML');
    const row = Array.isArray(moneyline?.odds) ? moneyline.odds[0] : null;
    const updatedAt = freshMarketTimestamp(moneyline, payload, nowMs);
    if (row && updatedAt) {
      for (const selection of ['home','draw','away']) {
        const decimalOdd = Number(row[selection]);
        if (Number.isFinite(decimalOdd) && decimalOdd > 1) quotes.push({ market:'match_winner', family:'match_winner', period:'full_match', selection, decimalOdd, bookmaker:clean(bookmaker), timestamp:updatedAt });
      }
    }
    quotes.push(...normalizeGovernedMarketsForBookmaker(bookmaker, markets, payload, nowMs));
  }
  // Provenance (issue #837 CTO directive): every quote sourced from odds-api.io's own /odds
  // response is tagged here, the single point where its raw payload becomes governed quote
  // rows, so a cross-provider merge (mergeConsensusOdds with an API-Football third bookmaker)
  // can report bookmakersByProvider truthfully.
  return mergeConsensusOdds([], quotes).map(quote => ({ ...quote, sourceProvider: quote.sourceProvider || 'odds-api-io' }));
}
function normalizeAllMoneylines(event, payload, nowMs = Date.now()) {
  return normalizeAllGovernedMarkets(event, payload, nowMs).filter(quote => quote.market === 'match_winner');
}
function mergeConsensusOdds(existingOdds = [], bet365Odds = []) {
  const merged = new Map();
  for (const raw of [...existingOdds, ...bet365Odds]) {
    const quote = pipelineCanonicalQuote(raw) || raw;
    const bookmaker = clean(quote?.bookmaker);
    const market = clean(quote?.market);
    const selection = clean(quote?.selection);
    const decimalOdd = Number(quote?.decimalOdd);
    if (canonicalBookmakerKey(bookmaker) !== 'bet365' || !GOVERNED_PREMATCH_MARKETS.has(market) || !selection || !Number.isFinite(decimalOdd) || decimalOdd <= 1) continue;
    merged.set(quoteIdentity({ ...quote, bookmaker, market, selection }), { ...quote, bookmaker, market, selection, decimalOdd });
  }
  return [...merged.values()];
}
// total_goals_over_2_5 / both_teams_to_score keep their historical literal required-selection
// lists for a byte-identical result on the two families this already worked for; every other
// governed family defers to the shared, already-tested taxonomy so a new family never needs
// its own hand-written selection list here.
function requiredSelectionsFor(market) {
  if (market === 'total_goals_over_2_5') return ['over','under'];
  if (market === 'both_teams_to_score') return ['yes','no'];
  return marketTaxonomy.requiredSelectionsForMarket({ family:marketTaxonomy.canonicalMarketFamily(market) });
}
// `line` is only meaningful for LINE_GROUPED_MARKETS -- passing one for any other market is a
// no-op. Omitting it (the historical default) considers every line together, which remains
// safe for diagnostic-only call sites (e.g. "was Bet365 present at all for this market,
// regardless of line") but must never be used to decide real consensus acceptance for a
// line-bearing family -- governedConsensusMarket() below always supplies an exact line for
// those.
function completeBookmakersForMarket(odds = [], market = 'match_winner', line = null, team = null) {
  const requiredSelections = requiredSelectionsFor(market) || ['home','draw','away'];
  const filterByLine = LINE_GROUPED_MARKETS.has(market) && line !== null;
  const filterByTeam = TEAM_SCOPED_MARKETS.has(market) && team !== null;
  const groups = new Map();
  for (const quote of odds) {
    if (clean(quote.market) !== market) continue;
    if (filterByLine && Number(quote.line) !== Number(line)) continue;
    if (filterByTeam && clean(quote.team) !== team) continue;
    // Canonicalized (issue #837, 2026-08-07): a Bet365 feed-tier duplicate (e.g. "Bet365 (no
    // latency)") from ANY provider must collapse into the same 'bet365' key here too, or a
    // cross-provider third-bookmaker attempt could count the same real brand twice.
    const key = canonicalBookmakerKey(quote.bookmaker);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key,new Set());
    groups.get(key).add(clean(quote.selection));
  }
  return new Set([...groups.entries()].filter(([,selections]) => requiredSelections.every(selection => selections.has(selection))).map(([bookmaker]) => bookmaker));
}
// Real bookmaker depth for a line-bearing family can only ever be judged one exact line at a
// time -- otherwise a 2.5 handicap quote and a 3.0 handicap quote could be counted as if they
// were the same market, exactly the identity-mixing this must never do. Anchored on Bet365's
// own quoted line(s) for that family (the "Bet365-line-first" principle already used
// elsewhere in this pipeline for the same reason): a line Bet365 never quotes could never
// pass Bet365 verification downstream anyway. `team` narrows to Bet365's own lines for that
// specific team on a team-scoped family (e.g. home team_corners might genuinely be quoted at a
// different line than away team_corners) -- omitted for non-team-scoped families.
function bet365LinesForMarket(odds = [], market, team = null) {
  const lines = new Set();
  for (const quote of odds) {
    if (clean(quote.market) !== market || canonicalBookmakerKey(quote.bookmaker) !== 'bet365') continue;
    if (team !== null && clean(quote.team) !== team) continue;
    if (quote.line !== undefined && quote.line !== null && Number.isFinite(Number(quote.line))) lines.add(Number(quote.line));
  }
  return [...lines];
}
// Same "anchor on Bet365's own real dimension" principle as bet365LinesForMarket, but for WHICH
// team a team-scoped family is about -- "home team corners" and "away team corners" are two
// distinct real markets that happen to share family/selection/line, so a team Bet365 never
// quotes for this market could never pass verification anyway.
function bet365TeamsForMarket(odds = [], market) {
  const teams = new Set();
  for (const quote of odds) {
    if (clean(quote.market) !== market || canonicalBookmakerKey(quote.bookmaker) !== 'bet365') continue;
    const team = clean(quote.team);
    if (team === 'home' || team === 'away') teams.add(team);
  }
  return [...teams];
}
function candidateMarketsFor(odds, market) {
  if (!TEAM_SCOPED_MARKETS.has(market)) {
    return LINE_GROUPED_MARKETS.has(market)
      ? bet365LinesForMarket(odds, market).map(line => ({ line, team:null }))
      : [{ line:null, team:null }];
  }
  const teams = bet365TeamsForMarket(odds, market);
  return LINE_GROUPED_MARKETS.has(market)
    ? teams.flatMap(team => bet365LinesForMarket(odds, market, team).map(line => ({ line, team })))
    : teams.map(team => ({ line:null, team }));
}
function governedConsensusMarket(odds = []) {
  for (const market of GOVERNED_PREMATCH_MARKETS) {
    for (const { line, team } of candidateMarketsFor(odds, market)) {
      const books = completeBookmakersForMarket(odds, market, line, team);
      if (books.has('bet365')) return { market, ...(line !== null ? { line } : {}), ...(team !== null ? { team } : {}), bookmakers:books };
    }
  }
  return null;
}
// OBJETIVO 4 (2026-08-03): governedConsensusMarket() above stops at the FIRST governed family
// that reaches real 3-bookmaker/Bet365 consensus (in GOVERNED_PREMATCH_MARKETS iteration
// order) -- it never asks whether another governed family ALSO reached genuine consensus on
// the same fixture. allGovernedConsensusMarkets() answers exactly that, using the identical
// per-family consensus/line/team rules as governedConsensusMarket(), so every entry it returns
// is a real, equally-verified alternative -- never a fabricated one. Selection behavior itself
// is deliberately left unchanged (still first-match, to avoid destabilizing the tested
// acceptance path); this only surfaces what else was ALSO real for honest comparison.
function allGovernedConsensusMarkets(odds = []) {
  const results = [];
  for (const market of GOVERNED_PREMATCH_MARKETS) {
    for (const { line, team } of candidateMarketsFor(odds, market)) {
      const books = completeBookmakersForMarket(odds, market, line, team);
      if (books.has('bet365')) results.push({ market, ...(line !== null ? { line } : {}), ...(team !== null ? { team } : {}), bookmakers:books });
    }
  }
  return results;
}
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
// Standard de-vig (overround-normalized) implied probability computed ONLY from the real
// average decimal odds of the exact consensus bookmakers already verified for this
// market/line -- plain arithmetic on observed prices, never a modeled or estimated
// probability. Used exclusively to describe REJECTED alternative markets for human-reviewer
// comparison; the selected market's own modelProbability (from the full sporting probability
// model) is never replaced by this.
function impliedProbabilitiesForMarket(odds = [], market, line, bookmakers) {
  const selections = requiredSelectionsFor(market) || [];
  const bookmakerNames = bookmakers instanceof Set ? bookmakers : new Set(bookmakers || []);
  return selections.map(selection => {
    const prices = odds
      .filter(quote => clean(quote.market) === market && clean(quote.selection) === selection && bookmakerNames.has(canonicalBookmakerKey(quote.bookmaker)) && (line === null || line === undefined || Number(quote.line) === Number(line)))
      .map(quote => Number(quote.decimalOdd))
      .filter(price => Number.isFinite(price) && price > 1);
    const averageOdd = prices.length ? round2(prices.reduce((sum, price) => sum + price, 0) / prices.length) : null;
    return { selection, averageOdd, rawImpliedProbability: averageOdd ? 1 / averageOdd : null };
  }).map((item, _index, all) => {
    const total = all.reduce((sum, entry) => sum + (entry.rawImpliedProbability || 0), 0);
    return { selection:item.selection, averageOdd:item.averageOdd, impliedProbabilityPct: item.rawImpliedProbability !== null && total > 0 ? round2((item.rawImpliedProbability / total) * 100) : null };
  });
}
// Every governed family that ALSO reached real consensus on this fixture, excluding the one
// actually selected -- each annotated with its real bookmaker count and de-vigged market
// implied probability (never the modeled probability, which was never computed for these).
function discardedMarketConsensus(odds = [], selectedMarket, selectedLine = null) {
  return allGovernedConsensusMarkets(odds)
    .filter(candidate => !(candidate.market === selectedMarket && (candidate.line ?? null) === (selectedLine ?? null)))
    .map(candidate => ({
      market: candidate.market,
      line: candidate.line ?? null,
      bookmakerCount: candidate.bookmakers.size,
      bookmakers: [...candidate.bookmakers],
      selections: impliedProbabilitiesForMarket(odds, candidate.market, candidate.line ?? null, candidate.bookmakers),
      reason: `Alcanzó consenso real de ${candidate.bookmakers.size} casas (incl. Bet365) pero no fue seleccionado: el mercado elegido completó la validación total del modelo deportivo y el comité con valor positivo verificado, mientras que esta alternativa solo alcanzó consenso de mercado sin esa evaluación completa.`
    }));
}
function peerBookmakerCount() { return 0; }
function consensusRequestMode() { return 'bet365_reference_only'; }
function takeConsensusReferenceFeed(apiKey, nowMs = Date.now()) {
  const cached = pendingConsensusReferenceFeed;
  pendingConsensusReferenceFeed = null;
  if (!cached || cached.apiKey !== apiKey || cached.expiresAt < nowMs) return null;
  return cached.feed;
}
// 2026-08-14 CEO diagnostic directive: real killed run 31824685360 stalled inside this exact call
// (last stage enrichWithBet365:oddsApiIoFallbackStarting, ~170s unaccounted for). Root cause: this
// function always fetched odds-api.io's OWN catalog (up to DEFAULT_EVENT_LIMIT=200 events) and
// issued one real, sequential /odds HTTP request PER catalog event -- completely unbounded by
// which real fixtures the caller still needs Bet365 for. joinBet365Feed's own match check already
// requires sameFixture() to pass before any candidate can join, so a catalog event that can never
// pass sameFixture() against any of the caller's real candidates could never have produced a real
// match anyway -- pre-filtering the catalog by the SAME predicate before spending a real network
// round-trip on it drops zero real coverage, it only stops paying for round-trips whose outcome is
// already decided. candidatesInput is optional and backward compatible: omitting it (existing
// callers/tests) preserves the prior full-catalog behavior exactly.
async function fetchBet365PrematchFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), candidatesInput = null) {
  const apiKey = requireKey(env);
  const cachedFeed = takeConsensusReferenceFeed(apiKey, nowMs);
  if (cachedFeed) return cachedFeed;
  const catalog = await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  const targeted = Array.isArray(candidatesInput) && candidatesInput.length
    ? catalog.filter(event => candidatesInput.some(candidate => sameFixture(candidate, event)))
    : catalog;
  const events = [];
  for (const event of targeted) {
    const oddsPayload = await fetchJson(apiUrl('/odds', { apiKey, eventId:event.id, bookmakers:'Bet365' }), fetchImpl);
    const odds = normalizeBet365Markets(event, oddsPayload, nowMs);
    if (odds.length) events.push({ ...event, odds });
  }
  return { source:'odds-api-io-bet365', fetchedAt:nowIso(nowMs), events, discovery:{catalogSize:catalog.length,targetedEvents:targeted.length,requestedEvents:targeted.length,candidatesInputCount:Array.isArray(candidatesInput)?candidatesInput.length:null} };
}
function consensusLimits(env = {}, candidateCount = 0) {
  return { acceptedLimit:Math.max(1, Math.min(10, Number(env.BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT || 5))), scanLimit:Math.max(1, Math.min(20, Number(env.BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT || candidateCount || 20))) };
}
async function fetchBet365Reference(apiKey, event, fetchImpl = fetch) {
  const payload = await fetchJson(apiUrl('/odds', { apiKey, eventId:event.id, bookmakers:'Bet365' }), fetchImpl);
  return { payload, requests:[{ bookmakers:['Bet365'], ok:true }] };
}
async function fetchMultiBookmakerConsensus(apiKey, event, requestedBookmakers, fetchImpl = fetch) {
  const bookmakers = requestedBookmakers.join(',');
  const payload = await fetchJson(apiUrl('/odds', { apiKey, eventId:event.id, bookmakers }), fetchImpl);
  return { payload, requests:[{ bookmakers:requestedBookmakers, ok:true }] };
}
async function fetchMultiEventConsensus(apiKey, events = [], requestedBookmakers = [], fetchImpl = fetch) {
  const batch = events.slice(0,MAX_MULTI_EVENT_IDS);
  const eventIds = batch.map(event => clean(event?.id)).filter(Boolean).join(',');
  if (!eventIds) return { payload:[], requests:[] };
  const bookmakers = requestedBookmakers.join(',');
  const payload = await fetchJson(apiUrl('/odds/multi', { apiKey, eventIds, bookmakers }), fetchImpl);
  if (!Array.isArray(payload)) throw new Error('odds_api_io_invalid_multi_odds_response');
  return { payload, requests:[{ eventIds:batch.map(event=>clean(event?.id)).filter(Boolean), bookmakers:requestedBookmakers, ok:true }] };
}
async function fetchOddsApiIoConsensusBatch(env = {}, fetchImpl = fetch, nowMs = Date.now(), candidatesInput = []) {
  const apiKey = requireKey(env);
  const requestedBookmakers = consensusBookmakers(env);
  const candidates = (Array.isArray(candidatesInput) ? candidatesInput : []).slice(0,MAX_MULTI_EVENT_IDS);
  const events = [];
  const failures = [];
  let candidatesExamined = 0, bookmakerRequests = 0, rateLimited = false, capabilityBlocked = false;
  if (candidates.length) {
    try {
      const result = await fetchMultiEventConsensus(apiKey,candidates,requestedBookmakers,fetchImpl);
      bookmakerRequests = result.requests.length;
      const byId = new Map(result.payload.map(item => [clean(item?.id),item]).filter(([id])=>id));
      for (const event of candidates) {
        candidatesExamined++;
        const oddsPayload = byId.get(clean(event?.id));
        if (!oddsPayload) {
          failures.push({eventId:clean(event?.id)||null,reason:'odds_payload_missing',requestMode:'batch_multi_bookmaker_consensus',bookmakerRequests:result.requests});
          continue;
        }
        const providerOdds = normalizeAllGovernedMarkets(event,oddsPayload,nowMs);
        const odds = mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds);
        const consensus = governedConsensusMarket(odds);
        if (consensus) events.push({...event,odds,consensusMarket:consensus.market,discardedMarketConsensus:discardedMarketConsensus(odds,consensus.market,consensus.line??null)});
        else {
          const hasBet365=[...GOVERNED_PREMATCH_MARKETS].some(market=>completeBookmakersForMarket(odds,market).has('bet365'));
          failures.push({eventId:clean(event?.id)||null,reason:hasBet365?'insufficient_bookmakers':'bet365_missing',requestMode:'batch_multi_bookmaker_consensus',bookmakerRequests:result.requests,bookmakersAvailable:[...new Set(odds.map(quote=>clean(quote.bookmaker).toLowerCase()).filter(Boolean))]});
          // Issue #837 (CEO directive): this narrow batch view alone (odds-api.io's own limited
          // account roster, requested for just this one candidate) not reaching a real 3-bookmaker
          // consensus on its own must never discard the merge -- event.odds already carries the
          // caller's OWN real peer bookmakers (e.g. The Odds API's own rich per-event feed, often
          // many more real distinct bookmakers than odds-api.io's account ever returns), and odds
          // already includes whatever real Bet365/peer quotes this call just added. Only the final
          // pipeline consensus (feed-pipeline.js buildMarketConsensus, exact market/line identity,
          // full multi-market visibility) is the source of truth for whether 3 real bookmakers
          // exist -- dropping a real, fresh, already-merged Bet365 quote here just because this
          // narrow check alone didn't pass was silently discarding it: enrichWithBet365's later,
          // separate reference-only join never re-folds Bet365 back into the bookmaker count, so a
          // real Bet365 quote lost here could never combine with the caller's real peers again.
          if (hasBet365) events.push({...event,odds,consensusMarket:null,discardedMarketConsensus:[]});
        }
      }
    } catch (error) {
      bookmakerRequests = 1;
      const reason = clean(error?.message || error);
      failures.push({eventId:clean(candidates[0]?.id)||null,reason,requestMode:'batch_multi_bookmaker_consensus',bookmakerRequests:[{eventIds:candidates.map(event=>clean(event?.id)).filter(Boolean),bookmakers:requestedBookmakers,ok:false,reason}]});
      rateLimited = reason === 'odds_api_io_http_429';
      capabilityBlocked = reason === 'odds_api_io_http_403';
    }
  }
  const feed = {source:'odds-api-io-consensus',fetchedAt:nowIso(nowMs),events,discovery:{mode:'batch_multi_bookmaker_consensus',batchRequest:true,candidatesReceived:candidates.length,candidatesExamined,acceptedLimit:candidates.length,scanLimit:candidates.length,eventsAccepted:events.length,requestedBookmakers,governedMarkets:[...GOVERNED_PREMATCH_MARKETS],bet365RequestOnly:false,bookmakerRequests,bet365ReferenceRequests:0,multiBookmakerFallbackRequests:bookmakerRequests,rateLimited,capabilityBlocked,failures}};
  if(events.length)pendingConsensusReferenceFeed={apiKey,expiresAt:nowMs+REFERENCE_CACHE_TTL_MS,feed:{source:'odds-api-io-bet365',fetchedAt:feed.fetchedAt,events}};
  return feed;
}
// 2026-08-06 (issue #837, CEO funnel-analysis directive): real production evidence -- two
// separate real scans 21 minutes apart both examined exactly 1 of 10 real candidates before a
// real 429 stopped the cycle, and BOTH times it was the exact same eventId. The scan order
// (prioritizeCandidates, liquidity+kickoff) is deterministic, so index 0 was always retried
// while the other 9 real candidates were never even attempted. A first 429 can reflect a real
// account-level per-minute limit already exhausted -- continuing to call within the same cycle
// would just produce more 429s, so the cycle must still stop immediately (unchanged). What was
// missing is memory ACROSS cycles: a KV-persisted rotation cursor tied to a fingerprint of the
// current candidate order, so the NEXT cycle starts right after wherever this one stopped
// instead of always retrying the same doomed first candidate. The fingerprint naturally expires
// the cursor the moment the catalog's real membership or order changes.
const CONSENSUS_CURSOR_KEY = 'provider:odds-api-io:consensus-cursor:v1';
const CONSENSUS_CURSOR_TTL_SECONDS = 6 * 60 * 60;
function candidateFingerprint(candidates = []) { return candidates.map(event => clean(event?.id)).join(','); }
async function readConsensusCursor(env = {}) {
  const store = catalogStore(env);
  if (!store?.get) return null;
  try { return JSON.parse(await store.get(CONSENSUS_CURSOR_KEY)); } catch (_) { return null; }
}
async function writeConsensusCursor(env = {}, cursor = {}) {
  const store = catalogStore(env);
  if (!store?.put) return;
  try { await store.put(CONSENSUS_CURSOR_KEY, JSON.stringify(cursor), { expirationTtl:CONSENSUS_CURSOR_TTL_SECONDS }); } catch (_) {}
}
function rotatedFromIndex(candidates = [], startIndex = 0) {
  if (!candidates.length) return [];
  const index = ((Math.floor(startIndex) % candidates.length) + candidates.length) % candidates.length;
  return [...candidates.slice(index), ...candidates.slice(0, index)];
}
async function fetchOddsApiIoConsensusFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), candidatesInput = null) {
  const apiKey = requireKey(env);
  const requestedBookmakers = consensusBookmakers(env);
  const candidates = Array.isArray(candidatesInput) ? candidatesInput : await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  const { acceptedLimit, scanLimit } = consensusLimits(env, candidates.length);
  const fingerprint = candidateFingerprint(candidates);
  const storedCursor = await readConsensusCursor(env);
  const candidateCursorBefore = storedCursor && storedCursor.fingerprint === fingerprint ? Math.max(0, Math.floor(Number(storedCursor.index) || 0)) : 0;
  const candidateStartIndex = candidates.length ? candidateCursorBefore % candidates.length : 0;
  const scanOrder = rotatedFromIndex(candidates, candidateStartIndex).slice(0, scanLimit);
  const events = [];
  const failures = [];
  const candidateIdsExamined = [];
  let candidatesExamined = 0, bookmakerRequests = 0, bet365ReferenceRequests = 0, multiBookmakerFallbackRequests = 0, rateLimited = false, capabilityBlocked = false;
  for (const event of scanOrder) {
    if (events.length >= acceptedLimit || rateLimited || capabilityBlocked) break;
    candidatesExamined++;
    candidateIdsExamined.push(clean(event?.id));
    const requestMode = consensusRequestMode(event);
    try {
      const result = requestMode === 'bet365_reference_only' ? await fetchBet365Reference(apiKey, event, fetchImpl) : await fetchMultiBookmakerConsensus(apiKey, event, requestedBookmakers, fetchImpl);
      const { payload:oddsPayload, requests } = result;
      bookmakerRequests += requests.length;
      if (requestMode === 'bet365_reference_only') bet365ReferenceRequests += requests.length; else multiBookmakerFallbackRequests += requests.length;
      const providerOdds = requestMode === 'bet365_reference_only' ? normalizeBet365Markets(event, oddsPayload, nowMs) : normalizeAllGovernedMarkets(event, oddsPayload, nowMs);
      const odds = mergeConsensusOdds(Array.isArray(event?.odds) ? event.odds : [], providerOdds);
      const consensus = governedConsensusMarket(odds);
      if (consensus) events.push({ ...event, odds, consensusMarket:consensus.market, discardedMarketConsensus:discardedMarketConsensus(odds,consensus.market,consensus.line??null) });
      else {
        const hasBet365 = [...GOVERNED_PREMATCH_MARKETS].some(market => completeBookmakersForMarket(odds,market).has('bet365'));
        failures.push({ eventId:event.id, reason:hasBet365 ? 'insufficient_bookmakers' : 'bet365_missing', requestMode, bookmakerRequests:requests, bookmakersAvailable:[...new Set(odds.map(quote=>clean(quote.bookmaker).toLowerCase()).filter(Boolean))] });
      }
    } catch (error) {
      bookmakerRequests++;
      if (requestMode === 'bet365_reference_only') bet365ReferenceRequests++; else multiBookmakerFallbackRequests++;
      const reason = clean(error?.message || error);
      failures.push({ eventId:event.id, reason, requestMode, bookmakerRequests:[{ bookmakers:requestMode === 'bet365_reference_only' ? ['Bet365'] : requestedBookmakers, ok:false, reason }] });
      if (reason === 'odds_api_io_http_429') rateLimited = true;
      if (reason === 'odds_api_io_http_403') capabilityBlocked = true;
    }
  }
  const candidateCursorAfter = candidates.length ? (candidateStartIndex + candidatesExamined) % candidates.length : 0;
  await writeConsensusCursor(env, { fingerprint, index:candidateCursorAfter, updatedAt:nowIso(nowMs) });
  const partialValidEventsPreserved = (rateLimited || capabilityBlocked) ? events.length : null;
  const mode = multiBookmakerFallbackRequests > 0 ? 'event_only_multi_bookmaker_consensus' : 'active_consensus_plus_bet365_reference';
  const feed = { source:'odds-api-io-consensus', fetchedAt:nowIso(nowMs), events, discovery:{ mode, candidatesReceived:candidates.length, candidatesExamined, acceptedLimit, scanLimit:Math.min(scanLimit,candidates.length), eventsAccepted:events.length, requestedBookmakers, governedMarkets:[...GOVERNED_PREMATCH_MARKETS], bet365RequestOnly:multiBookmakerFallbackRequests === 0, bookmakerRequests, bet365ReferenceRequests, multiBookmakerFallbackRequests, rateLimited, capabilityBlocked, failures, candidateStartIndex, candidateCursorBefore, candidateCursorAfter, candidateIdsExamined, partialValidEventsPreserved } };
  if (events.length) pendingConsensusReferenceFeed = { apiKey, expiresAt:nowMs + REFERENCE_CACHE_TTL_MS, feed:{ source:'odds-api-io-bet365', fetchedAt:feed.fetchedAt, events } };
  return feed;
}
function providerStatus(env = {}) {
  return { providerId:'odds-api-io-bet365', configured:!!clean(env.BETPRO_ODDS_API_IO_KEY), bookmaker:'Bet365', sport:'football', prematchHorizonHours:24, maxQuoteAgeMinutes:15, supportedPeriods:['full_match','first_half','second_half','live'], supportedMarketFamilies:[...GOVERNED_PREMATCH_MARKETS], externalEffects:false };
}

module.exports = { BASE_URL,MAX_PREMATCH_HORIZON_MS,MAX_QUOTE_AGE_MS,DEFAULT_EVENT_LIMIT,MAX_EVENT_LIMIT,MAX_MULTI_EVENT_IDS,DEFAULT_CONSENSUS_BOOKMAKERS,REFERENCE_CACHE_TTL_MS,CATALOG_CACHE_KEY,CATALOG_FRESH_TTL_MS,CATALOG_STALE_FALLBACK_TTL_MS,MARKET_ALIASES,GOVERNED_PREMATCH_MARKETS,LINE_GROUPED_MARKETS,HIGH_LIQUIDITY_COMPETITION_PATTERNS,competitionLiquidityScore,prioritizeCandidates,requiredSelectionsFor,bet365LinesForMarket,fetchBet365PrematchEvents,fetchBet365PrematchFeed,fetchOddsApiIoConsensusFeed,fetchOddsApiIoConsensusBatch,fetchBet365Reference,fetchMultiBookmakerConsensus,fetchMultiEventConsensus,mergeConsensusOdds,completeBookmakersForMarket,governedConsensusMarket,allGovernedConsensusMarkets,impliedProbabilitiesForMarket,discardedMarketConsensus,peerBookmakerCount,consensusRequestMode,normalizeCatalogEvent,normalizeMoneyline,normalizeAllMoneylines,normalizeAllGovernedMarkets,normalizeBet365Markets,normalizeFullBet365Markets,normalizeAlternativeMarkets,normalizeAlternativeMarketsForBookmaker,normalizeGovernedMarketsForBookmaker,pipelineCanonicalQuote,canonicalAlternativeMarket,canonicalAlternativeSelection,quoteIdentity,insidePrematchWindow,eventLimit,consensusLimits,consensusBookmakers,providerStatus,CONSENSUS_CURSOR_KEY,CONSENSUS_CURSOR_TTL_SECONDS,candidateFingerprint,readConsensusCursor,writeConsensusCursor,rotatedFromIndex };
