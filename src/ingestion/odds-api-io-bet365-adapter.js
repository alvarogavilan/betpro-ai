const fullMarketNormalizer = require('./bet365-market-normalizer.js');

const BASE_URL = 'https://api.odds-api.io/v3';
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const DEFAULT_EVENT_LIMIT = 200;
const MAX_EVENT_LIMIT = 250;
const MAX_MULTI_EVENT_IDS = 10;
const DEFAULT_CONSENSUS_BOOKMAKERS = 'Bet365,SingBet,Unibet,William Hill,Betway';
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
const GOVERNED_PREMATCH_MARKETS = Object.freeze(new Set(['match_winner','both_teams_to_score','total_goals_over_2_5']));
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
function consensusBookmakers(env = {}) {
  const configured = clean(env.BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS);
  const bookmakers = (configured || DEFAULT_CONSENSUS_BOOKMAKERS).split(',').map(clean).filter(Boolean);
  if (!bookmakers.some(name => name.toLowerCase() === 'bet365')) bookmakers.unshift('Bet365');
  const unique = [...new Map(bookmakers.map(name => [name.toLowerCase(), name])).values()];
  unique.sort((a, b) => (a.toLowerCase() === 'bet365' ? -1 : b.toLowerCase() === 'bet365' ? 1 : 0));
  return unique;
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
  if (freshCached) return freshCached;
  try {
    const payload = await fetchJson(apiUrl('/events', { apiKey, sport:'football', status:'pending', bookmaker:'Bet365', limit:eventLimit(env) }), fetchImpl);
    if (!Array.isArray(payload)) throw new Error('odds_api_io_invalid_events_response');
    const events = payload.filter(event => insidePrematchWindow(event, nowMs)).map(normalizeCatalogEvent);
    await writeCatalogCache(env, events, nowMs);
    return events;
  } catch (error) {
    if (clean(error?.message || error) === 'odds_api_io_http_429') {
      const staleCached = usableCachedCatalog(cached, nowMs, CATALOG_STALE_FALLBACK_TTL_MS);
      if (staleCached) return staleCached;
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
function pipelineCanonicalQuote(quote = {}) {
  const family = clean(quote.market || quote.family);
  if (family === 'match_winner') return { ...quote, market:'match_winner', family:'match_winner', period:quote.period || 'full_match' };
  if (family === 'btts' || family === 'both_teams_to_score') return { ...quote, market:'both_teams_to_score', family:'both_teams_to_score', period:quote.period || 'full_match' };
  if (family === 'total_goals' || family === 'total_goals_over_2_5') {
    if (Number(quote.line) !== 2.5) return null;
    return { ...quote, market:'total_goals_over_2_5', family:'total_goals_over_2_5', period:quote.period || 'full_match', line:2.5 };
  }
  return null;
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
    if (!Array.isArray(markets)) continue;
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
  return mergeConsensusOdds([], quotes);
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
    if (!bookmaker || !GOVERNED_PREMATCH_MARKETS.has(market) || !selection || !Number.isFinite(decimalOdd) || decimalOdd <= 1) continue;
    merged.set(quoteIdentity({ ...quote, bookmaker, market, selection }), { ...quote, bookmaker, market, selection, decimalOdd });
  }
  return [...merged.values()];
}
function completeBookmakersForMarket(odds = [], market = 'match_winner') {
  const requiredSelections = market === 'match_winner' ? ['home','draw','away'] : market === 'both_teams_to_score' ? ['yes','no'] : ['over','under'];
  const groups = new Map();
  for (const quote of odds) {
    if (clean(quote.market) !== market) continue;
    const key = clean(quote.bookmaker).toLowerCase();
    if (!key) continue;
    if (!groups.has(key)) groups.set(key,new Set());
    groups.get(key).add(clean(quote.selection));
  }
  return new Set([...groups.entries()].filter(([,selections]) => requiredSelections.every(selection => selections.has(selection))).map(([bookmaker]) => bookmaker));
}
function governedConsensusMarket(odds = []) {
  for (const market of GOVERNED_PREMATCH_MARKETS) {
    const books = completeBookmakersForMarket(odds, market);
    if (books.has('bet365') && books.size >= 3) return { market, bookmakers:books };
  }
  return null;
}
function peerBookmakerCount(odds = []) {
  return Math.max(...[...GOVERNED_PREMATCH_MARKETS].map(market => {
    const books = completeBookmakersForMarket(odds,market);
    books.delete('bet365');
    return books.size;
  }),0);
}
function consensusRequestMode(event = {}) { return peerBookmakerCount(event?.odds) >= 2 ? 'bet365_reference_only' : 'multi_bookmaker_fallback'; }
function takeConsensusReferenceFeed(apiKey, nowMs = Date.now()) {
  const cached = pendingConsensusReferenceFeed;
  pendingConsensusReferenceFeed = null;
  if (!cached || cached.apiKey !== apiKey || cached.expiresAt < nowMs) return null;
  return cached.feed;
}
async function fetchBet365PrematchFeed(env = {}, fetchImpl = fetch, nowMs = Date.now()) {
  const apiKey = requireKey(env);
  const cachedFeed = takeConsensusReferenceFeed(apiKey, nowMs);
  if (cachedFeed) return cachedFeed;
  const candidates = await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  const events = [];
  for (const event of candidates) {
    const oddsPayload = await fetchJson(apiUrl('/odds', { apiKey, eventId:event.id, bookmakers:'Bet365' }), fetchImpl);
    const odds = normalizeBet365Markets(event, oddsPayload, nowMs);
    if (odds.length) events.push({ ...event, odds });
  }
  return { source:'odds-api-io-bet365', fetchedAt:nowIso(nowMs), events };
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
        if (consensus) events.push({...event,odds,consensusMarket:consensus.market});
        else {
          const hasBet365=[...GOVERNED_PREMATCH_MARKETS].some(market=>completeBookmakersForMarket(odds,market).has('bet365'));
          failures.push({eventId:clean(event?.id)||null,reason:hasBet365?'insufficient_bookmakers':'bet365_missing',requestMode:'batch_multi_bookmaker_consensus',bookmakerRequests:result.requests,bookmakersAvailable:[...new Set(odds.map(quote=>clean(quote.bookmaker).toLowerCase()).filter(Boolean))]});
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
async function fetchOddsApiIoConsensusFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), candidatesInput = null) {
  const apiKey = requireKey(env);
  const requestedBookmakers = consensusBookmakers(env);
  const candidates = Array.isArray(candidatesInput) ? candidatesInput : await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  const { acceptedLimit, scanLimit } = consensusLimits(env, candidates.length);
  const events = [];
  const failures = [];
  let candidatesExamined = 0, bookmakerRequests = 0, bet365ReferenceRequests = 0, multiBookmakerFallbackRequests = 0, rateLimited = false, capabilityBlocked = false;
  for (const event of candidates.slice(0, scanLimit)) {
    if (events.length >= acceptedLimit || rateLimited || capabilityBlocked) break;
    candidatesExamined++;
    const requestMode = consensusRequestMode(event);
    try {
      const result = requestMode === 'bet365_reference_only' ? await fetchBet365Reference(apiKey, event, fetchImpl) : await fetchMultiBookmakerConsensus(apiKey, event, requestedBookmakers, fetchImpl);
      const { payload:oddsPayload, requests } = result;
      bookmakerRequests += requests.length;
      if (requestMode === 'bet365_reference_only') bet365ReferenceRequests += requests.length; else multiBookmakerFallbackRequests += requests.length;
      const providerOdds = requestMode === 'bet365_reference_only' ? normalizeBet365Markets(event, oddsPayload, nowMs) : normalizeAllGovernedMarkets(event, oddsPayload, nowMs);
      const odds = mergeConsensusOdds(Array.isArray(event?.odds) ? event.odds : [], providerOdds);
      const consensus = governedConsensusMarket(odds);
      if (consensus) events.push({ ...event, odds, consensusMarket:consensus.market });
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
  const mode = multiBookmakerFallbackRequests > 0 ? 'event_only_multi_bookmaker_consensus' : 'active_consensus_plus_bet365_reference';
  const feed = { source:'odds-api-io-consensus', fetchedAt:nowIso(nowMs), events, discovery:{ mode, candidatesReceived:candidates.length, candidatesExamined, acceptedLimit, scanLimit:Math.min(scanLimit,candidates.length), eventsAccepted:events.length, requestedBookmakers, governedMarkets:[...GOVERNED_PREMATCH_MARKETS], bet365RequestOnly:multiBookmakerFallbackRequests === 0, bookmakerRequests, bet365ReferenceRequests, multiBookmakerFallbackRequests, rateLimited, capabilityBlocked, failures } };
  if (events.length) pendingConsensusReferenceFeed = { apiKey, expiresAt:nowMs + REFERENCE_CACHE_TTL_MS, feed:{ source:'odds-api-io-bet365', fetchedAt:feed.fetchedAt, events } };
  return feed;
}
function providerStatus(env = {}) {
  return { providerId:'odds-api-io-bet365', configured:!!clean(env.BETPRO_ODDS_API_IO_KEY), bookmaker:'Bet365', sport:'football', prematchHorizonHours:24, maxQuoteAgeMinutes:15, supportedPeriods:['full_match','first_half','second_half','live'], supportedMarketFamilies:[...GOVERNED_PREMATCH_MARKETS], externalEffects:false };
}

module.exports = { BASE_URL,MAX_PREMATCH_HORIZON_MS,MAX_QUOTE_AGE_MS,DEFAULT_EVENT_LIMIT,MAX_EVENT_LIMIT,MAX_MULTI_EVENT_IDS,DEFAULT_CONSENSUS_BOOKMAKERS,REFERENCE_CACHE_TTL_MS,CATALOG_CACHE_KEY,CATALOG_FRESH_TTL_MS,CATALOG_STALE_FALLBACK_TTL_MS,MARKET_ALIASES,GOVERNED_PREMATCH_MARKETS,fetchBet365PrematchEvents,fetchBet365PrematchFeed,fetchOddsApiIoConsensusFeed,fetchOddsApiIoConsensusBatch,fetchBet365Reference,fetchMultiBookmakerConsensus,fetchMultiEventConsensus,mergeConsensusOdds,completeBookmakersForMarket,governedConsensusMarket,peerBookmakerCount,consensusRequestMode,normalizeCatalogEvent,normalizeMoneyline,normalizeAllMoneylines,normalizeAllGovernedMarkets,normalizeBet365Markets,normalizeFullBet365Markets,normalizeAlternativeMarkets,normalizeAlternativeMarketsForBookmaker,normalizeGovernedMarketsForBookmaker,pipelineCanonicalQuote,canonicalAlternativeMarket,canonicalAlternativeSelection,quoteIdentity,insidePrematchWindow,eventLimit,consensusLimits,consensusBookmakers,providerStatus };
