import { runLiveRadarScan } from './live-radar-admin.js';
import verifier from '../intelligence/live-radar-bet365-verifier.js';
import radarAdapter from '../intelligence/api-football-live-radar-adapter.js';
import backpressure from '../intelligence/api-football-backpressure.js';
import liveAdapter from '../ingestion/odds-api-io-live-consensus-prefetch-v85.js';
import { getLiveHistoricalContext } from '../intelligence/live-historical-context.js';
import { detectBet365EarlyDislocations } from '../intelligence/bet365-early-dislocation-radar.js';
import { loadPickLibraryEvidence } from '../knowledge/pick-library-evidence.js';
import { bootstrapLiveRegistrySnapshot } from '../knowledge/live-registry-bootstrap.js';
import { criticalWindowActive } from '../intelligence/api-football-priority-reservation.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { recoverApiFootballLiveEventsFromBet365Catalog } from './live-catalog-api-football-recovery.js';

const { verifyRadarCandidates } = verifier;
const { buildApiFootballLiveRadar } = radarAdapter;
const { requestApiFootballRows } = backpressure;
const { fetchBet365LivePayloads, readLiveCatalogCache, matchLiveEvent } = liveAdapter;

const API_FOOTBALL_BASE = 'https://v3.football.api-sports.io';
const DEFAULT_EMPTY_STATS_ATTEMPTS = 1;
const MAX_EMPTY_STATS_ATTEMPTS = 2;
const DEFAULT_STATS_RECOVERY_LIMIT = 2;
// 2026-09-06 (CTO P0, real production evidence): this ceiling was sized for the exhausted/Pro-tier
// API-Football quota (daily-limit errors were real and frequent). The owner has since upgraded to
// the Ultra plan (75,000 requests/day, confirmed via real response headers) -- a real forced cycle
// today showed 12 LIVE fixtures received and 19-20 genuinely eligible for statistics recovery, but
// only 1 (the caller-configured value, itself bounded by the old ceiling of 2) ever got real
// statistics per minute, so LIVE_STATS_MISSING/LIVE_STATS_RECOVERY_NOT_ELIGIBLE persisted even
// though real signal was available. Raising the CEILING only (DEFAULT_STATS_RECOVERY_LIMIT stays
// 2 for any caller that doesn't explicitly opt into more) lets live-fast-cycle-v53.js's own
// explicit per-minute configuration (below) actually use the now-real quota headroom -- worst
// case ~10 fixtures x up to 2 statistics attempts each = 20 real API-Football calls/minute,
// nowhere near either the account's real per-minute limit or its new daily one. No evidence,
// Bet365, EV, committee or human-review gate is touched -- this only changes how many real
// fixtures get a chance to have their real statistics checked.
const MAX_STATS_RECOVERY_LIMIT = 10;
const DEFAULT_LIVE_SCAN_LIMIT = 20;
const MAX_LIVE_SCAN_LIMIT = 20;
const DEFAULT_BET365_QUERY_LIMIT = 8;
const MAX_BET365_QUERY_LIMIT = 8;
const DEFAULT_HISTORICAL_CONTEXT_LIMIT = 2;
const MAX_HISTORICAL_CONTEXT_LIMIT = 4;
const VERIFIED_SCAN_SNAPSHOT_KEY = 'betpro:live-api:verified-scan-snapshot-v1';
const VERIFIED_SCAN_SNAPSHOT_KV_TTL_SECONDS = 1_500;

function apiFootballRateLimitErrors(result = {}) { return Array.isArray(result?.providerErrors) ? result.providerErrors.filter(item => item?.error === 'API_FOOTBALL_RATE_LIMITED') : []; }
function emptyStatisticsAttempts(options = {}) { const configured = Number(options.emptyStatisticsAttempts); return Math.max(1, Math.min(MAX_EMPTY_STATS_ATTEMPTS, Number.isFinite(configured) ? Math.floor(configured) : DEFAULT_EMPTY_STATS_ATTEMPTS)); }
function statisticsRecoveryLimit(options = {}) { const configured = Number(options.statisticsRecoveryLimit); return Math.max(1, Math.min(MAX_STATS_RECOVERY_LIMIT, Number.isFinite(configured) ? Math.floor(configured) : DEFAULT_STATS_RECOVERY_LIMIT)); }
function boundedLimit(value,fallback,maximum){ const configured=Number(value); return Math.max(1,Math.min(maximum,Number.isFinite(configured)?Math.floor(configured):fallback)); }
function liveScanLimit(env={},options={}){ return boundedLimit(options.scanLimit ?? env.BETPRO_LIVE_SCAN_LIMIT,DEFAULT_LIVE_SCAN_LIMIT,MAX_LIVE_SCAN_LIMIT); }
function bet365QueryLimit(env={},options={}){ return boundedLimit(options.bet365QueryLimit ?? env.BETPRO_LIVE_BET365_QUERY_LIMIT,DEFAULT_BET365_QUERY_LIMIT,MAX_BET365_QUERY_LIMIT); }
function historicalContextLimit(env={},options={}){ return boundedLimit(options.historicalContextLimit ?? env.BETPRO_LIVE_HISTORICAL_CONTEXT_LIMIT,DEFAULT_HISTORICAL_CONTEXT_LIMIT,MAX_HISTORICAL_CONTEXT_LIMIT); }
function payloadForFixture(payloads = {}, fixtureId) { if (!payloads || typeof payloads !== 'object') return {}; return payloads[String(fixtureId)] || payloads[fixtureId] || {}; }
function hasPayloadEntry(payloads = {}, fixtureId) { if (!payloads || typeof payloads !== 'object') return false; return Object.prototype.hasOwnProperty.call(payloads, String(fixtureId)) || Object.prototype.hasOwnProperty.call(payloads, fixtureId); }
function recoveryPriority(event = {}, payloads = {}) {
  const recommendedMarkets = Array.isArray(event?.radar?.recommendedMarkets) ? event.radar.recommendedMarkets.length : 0;
  const signalCount = Number(event?.radar?.signalCount || 0);
  const momentum = Math.abs(Number(event?.radar?.momentumScore || 0));
  const minute = Number(event?.minute || event?.fixture?.status?.elapsed || 0);
  return (hasPayloadEntry(payloads,event.fixtureId) ? 10_000 : 0) + (recommendedMarkets * 1_000) + (signalCount * 100) + (momentum * 10) + minute;
}
function currentRecoverySignalReady(event = {}) {
  const recommendedMarkets = Array.isArray(event?.radar?.recommendedMarkets) ? event.radar.recommendedMarkets.length : 0;
  const signalCount = Number(event?.radar?.signalCount || 0);
  return recommendedMarkets > 0 || signalCount > 0 || event?.radar?.marketCoverage?.completeForPick === true;
}
function recentNoSignalRecoveryFixtureIds(snapshot = {}) {
  const result = snapshot?.result && typeof snapshot.result === 'object' ? snapshot.result : snapshot;
  const targeted = new Set((Array.isArray(result?.matchedStatisticsRecovery?.targetedFixtureIds) ? result.matchedStatisticsRecovery.targetedFixtureIds : []).map(value=>String(value)));
  const events = Array.isArray(result?.events) ? result.events : [];
  const byFixtureId = new Map(events.map(event=>[String(event?.fixtureId),event]));
  const recent = new Set();
  for (const fixtureId of targeted) {
    const event = byFixtureId.get(fixtureId);
    if (event && !currentRecoverySignalReady(event)) recent.add(fixtureId);
  }
  return recent;
}
function recoveryRotationPenalty(event = {}, recentNoSignalFixtureIds = new Set()) {
  const recent = recentNoSignalFixtureIds instanceof Set ? recentNoSignalFixtureIds : new Set((recentNoSignalFixtureIds || []).map(value=>String(value)));
  return recent.has(String(event?.fixtureId)) && !currentRecoverySignalReady(event) ? -100_000 : 0;
}
function fixtureQueryPriority(event = {}) {
  const minute = Number(event?.minute || event?.fixture?.status?.elapsed || 0);
  const status = String(event?.status || event?.fixture?.status?.short || '').toUpperCase();
  const recommendedMarkets = Array.isArray(event?.radar?.recommendedMarkets) ? event.radar.recommendedMarkets.length : 0;
  const signalCount = Number(event?.radar?.signalCount || 0);
  const momentum = Math.abs(Number(event?.radar?.momentumScore || 0));
  const playableMinute = Number.isFinite(minute) && minute >= 8 && minute <= 80;
  const firstHalfWindow = ['1H','FIRST_HALF','1ST_HALF'].includes(status) || (minute >= 8 && minute <= 40);
  const secondHalfWindow = ['2H','SECOND_HALF','2ND_HALF'].includes(status) || (minute >= 46 && minute <= 78);
  return (playableMinute ? 100_000 : 0)
    + (firstHalfWindow ? 12_000 : 0)
    + (secondHalfWindow ? 10_000 : 0)
    + (recommendedMarkets * 1_000)
    + (signalCount * 100)
    + (momentum * 10)
    + Math.max(0,90-Math.abs(44-minute));
}
function prioritizedBet365Candidates(events = []) {
  return [...events]
    .map((event,index)=>({event,index,priority:fixtureQueryPriority(event)}))
    .sort((left,right)=>right.priority-left.priority || left.index-right.index)
    .map(item=>item.event);
}
function prioritizedBet365Targets(events = [],limit = DEFAULT_BET365_QUERY_LIMIT) {
  return prioritizedBet365Candidates(events)
    .slice(0,Math.max(1,Math.min(MAX_BET365_QUERY_LIMIT,Number(limit)||DEFAULT_BET365_QUERY_LIMIT)));
}
function catalogMatchedBet365Candidates(events = [], catalogEvents = []) {
  const priorityPool=prioritizedBet365Candidates(events);
  const matched=[];
  const unmatched=[];
  for(const event of priorityPool){
    const match=matchLiveEvent(event,catalogEvents);
    (match?.matched===true?matched:unmatched).push(event);
  }
  return [...matched,...unmatched];
}
function catalogMatchedBet365Targets(events = [], catalogEvents = [], limit = DEFAULT_BET365_QUERY_LIMIT) {
  return catalogMatchedBet365Candidates(events,catalogEvents)
    .slice(0,Math.max(1,Math.min(MAX_BET365_QUERY_LIMIT,Number(limit)||DEFAULT_BET365_QUERY_LIMIT)));
}
function bet365AutomaticQueryPlan(events = [], queryLimit = DEFAULT_BET365_QUERY_LIMIT) {
  // A Bet365 request is useful only after independent LIVE statistics have produced a
  // candidate market. Querying quote-less/no-signal fixtures every minute exhausts the
  // provider plan without any path to PENDING_HUMAN_REVIEW.
  const targets=prioritizedBet365Candidates(events).filter(currentRecoverySignalReady);
  return {
    targets,
    maxOddsQueries:targets.length?Math.max(1,Math.min(MAX_BET365_QUERY_LIMIT,Number(queryLimit)||DEFAULT_BET365_QUERY_LIMIT)):0,
    skippedReason:targets.length?null:'NO_CURRENT_LIVE_SIGNAL_CANDIDATES'
  };
}
function prioritizedRecoveryTargets(events = [], payloads = {}, limit = DEFAULT_STATS_RECOVERY_LIMIT, recentNoSignalFixtureIds = new Set()) {
  return [...events]
    .sort((left,right) =>
      (recoveryPriority(right,payloads)+recoveryRotationPenalty(right,recentNoSignalFixtureIds))
      - (recoveryPriority(left,payloads)+recoveryRotationPenalty(left,recentNoSignalFixtureIds))
      || Number(left?.fixtureId || 0) - Number(right?.fixtureId || 0))
    .slice(0,limit);
}
function rateLimitFailureSince(diagnostics = {}, startIndex = 0) { return (diagnostics.failed || []).slice(startIndex).some(item => /too many requests|rate.?limit|requests per minute/i.test(String(item?.error || ''))); }
function bet365PipelineTrace(baseEvents = [],queryTargets = [],matchesDiagnostics = [],finalEvents = []) {
  const queryTargetIds = new Set(queryTargets.map(target => String(target.fixtureId)));
  const matchByFixtureId = new Map(matchesDiagnostics.map(match => [String(match.fixtureId),match]));
  const finalEventByFixtureId = new Map(finalEvents.map(event => [String(event.fixtureId),event]));
  return baseEvents.map(fixture => {
    const fixtureId = String(fixture.fixtureId);
    const identity = { fixtureId:fixture.fixtureId,homeTeam:fixture.homeTeam||null,awayTeam:fixture.awayTeam||null };
    if (!queryTargetIds.has(fixtureId)) return { ...identity,lostAt:'query_target_selection',reason:'BET365_QUERY_TARGET_LIMIT_EXCLUDED' };
    const match = matchByFixtureId.get(fixtureId);
    if (!match) return { ...identity,lostAt:'matching',reason:'BET365_MATCH_RESULT_MISSING' };
    if (match.matched !== true) return { ...identity,lostAt:'matching',reason:match.reason||'BET365_LIVE_EVENT_NOT_FOUND',nearestCandidates:match.nearestCandidates||[] };
    if (match.bet365Payload !== true) return { ...identity,lostAt:'bet365_payload',reason:match.reason||'BET365_LIVE_PAYLOAD_FETCH_FAILED',eventId:match.eventId||null };
    const finalEvent = finalEventByFixtureId.get(fixtureId);
    const quotedMarkets = Array.isArray(finalEvent?.radar?.marketCoverage?.quoted) ? finalEvent.radar.marketCoverage.quoted : [];
    if (!quotedMarkets.length) return { ...identity,lostAt:'markets_received',reason:finalEvent?.radar?.marketCoverage?.blocker||'LIVE_MARKET_QUOTES_REQUIRED',eventId:match.eventId||null };
    return { ...identity,lostAt:null,eventId:match.eventId||null,quotedMarkets:quotedMarkets.length };
  });
}
function bet365PipelineTraceSummary(trace = []) {
  const summary = { total:trace.length,fullyMatched:0,lostAt:{} };
  for (const entry of trace) {
    if (!entry.lostAt) { summary.fullyMatched += 1; continue; }
    summary.lostAt[entry.lostAt] = (summary.lostAt[entry.lostAt]||0) + 1;
  }
  return summary;
}
function apiFootballKey(env = {}) { return String(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY || '').trim(); }
async function apiFootballJson(fetchImpl,key,path,requestRows=requestApiFootballRows,store=null,apiBase=API_FOOTBALL_BASE) {
  return requestRows({ url:`${apiBase}${path}`,headers:{ 'x-apisports-key':key },fetchImpl,store,lane:'live' });
}
function needsLiveStatisticsRecovery(event = {}) { const blockers = Array.isArray(event?.radar?.blockers) ? event.radar.blockers : []; return Boolean(event?.statisticsError) || blockers.includes('LIVE_STATS_MISSING'); }
function statisticsRecoveryEligibilityDiagnostics(events = [], payloads = {}, restrictToBet365Matches = false) {
  const normalizedEvents = Array.isArray(events) ? events : [];
  const normalizedPayloads = payloads && typeof payloads === 'object' ? payloads : {};
  const payloadKeys = Object.keys(normalizedPayloads);
  const eventFixtureIds = new Set(normalizedEvents.map(event => String(event?.fixtureId)));
  const eligibilityReasons = { NO_PAYLOAD_ENTRY:0,STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING:0,ELIGIBLE:0 };
  let needsStatisticsRecovery = 0;
  for (const event of normalizedEvents) {
    const needsStatistics = needsLiveStatisticsRecovery(event);
    const payloadPresent = hasPayloadEntry(normalizedPayloads,event?.fixtureId);
    if (needsStatistics) needsStatisticsRecovery += 1;
    if (!needsStatistics) eligibilityReasons.STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING += 1;
    else if (restrictToBet365Matches && !payloadPresent) eligibilityReasons.NO_PAYLOAD_ENTRY += 1;
    else eligibilityReasons.ELIGIBLE += 1;
  }
  return {
    eventsReceived:normalizedEvents.length,
    payloadEntries:payloadKeys.length,
    payloadEntriesMatchingEventFixtureIds:payloadKeys.filter(key=>eventFixtureIds.has(String(key))).length,
    needsStatisticsRecovery,
    eligibilityReasons
  };
}
async function requestStatisticsOnce(fetchImpl,key,fixtureId,diagnostics,requestRows=requestApiFootballRows,store=null,apiBase=API_FOOTBALL_BASE,attempt=1) {
  try {
    return await apiFootballJson(fetchImpl,key,`/fixtures/statistics?fixture=${encodeURIComponent(fixtureId)}`,requestRows,store,apiBase);
  } catch (error) {
    diagnostics.failed.push({ fixtureId,stage:'statistics',attempt,error:String(error?.message || error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]') });
    return null;
  }
}
function scoreGoals(scoreline = '') {
  const match = String(scoreline).match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
  return match ? { home:Number(match[1]),away:Number(match[2]) } : { home:null,away:null };
}
function fixtureFromEvent(event = {}) {
  const goals = scoreGoals(event.scoreline);
  return {
    fixture:{ id:event.fixtureId,status:{ short:event.status,elapsed:event.minute } },
    teams:{ home:{ id:event.homeTeamId,name:event.homeTeam },away:{ id:event.awayTeamId,name:event.awayTeam } },
    goals
  };
}
async function recoverMatchedFixtureStatistics(env = {}, base = {}, payloads = {}, options = {}) {
  const events = Array.isArray(base?.events) ? base.events : [];
  const limit = statisticsRecoveryLimit(options);
  const attemptsPerFixture = emptyStatisticsAttempts(options);
  const restrictToBet365Matches = options.requireBet365Match === true || Object.keys(payloads || {}).length > 0;
  const eligibilityDiagnostics = statisticsRecoveryEligibilityDiagnostics(events,payloads,restrictToBet365Matches);
  // Hard, same-cycle exclusion -- distinct from recentNoSignalFixtureIds below, which only applies
  // a soft cross-cycle rotation penalty (by design: a fixture with no signal last cycle should
  // still be retried this cycle once other candidates are exhausted). Within a single cycle, a
  // fixture already targeted by an earlier recoverMatchedFixtureStatistics call this same tick
  // (the pre-automatic-feed pass in runVerifiedLiveRadarScan) must never be targeted again by a
  // later call: the provider's live statistics response cannot meaningfully change in the
  // milliseconds between the two calls, so a fixture whose fetched statistics happened to be real
  // but still short of buildApiFootballLiveRadar's metric-coverage threshold (still flagged
  // LIVE_STATS_MISSING, so still "needsLiveStatisticsRecovery") would otherwise have its
  // /fixtures/statistics endpoint hit twice for the exact same fixture in one cycle for nothing.
  const excludeFixtureIds = options.excludeFixtureIds instanceof Set ? options.excludeFixtureIds : new Set((options.excludeFixtureIds || []).map(value=>String(value)));
  const eligible = events.filter(event => needsLiveStatisticsRecovery(event) && !excludeFixtureIds.has(String(event?.fixtureId)) && (!restrictToBet365Matches || hasPayloadEntry(payloads,event.fixtureId)));
  const recentNoSignalFixtureIds = options.recentNoSignalFixtureIds instanceof Set ? options.recentNoSignalFixtureIds : new Set((options.recentNoSignalFixtureIds || []).map(value=>String(value)));
  const targets = prioritizedRecoveryTargets(eligible,payloads,limit,recentNoSignalFixtureIds);
  const targetedIds = new Set(targets.map(event=>String(event?.fixtureId)));
  const rotatedOutFixtureIds = eligible.filter(event=>recentNoSignalFixtureIds.has(String(event?.fixtureId)) && !targetedIds.has(String(event?.fixtureId)) && !currentRecoverySignalReady(event)).map(event=>event.fixtureId);
  const diagnostics = { attempted:eligible.length > 0,...eligibilityDiagnostics,eligibleFixtures:eligible.length,targetLimit:limit,emptyStatisticsAttemptsPerFixture:attemptsPerFixture,targetedFixtureIds:[],recoveredFixtureIds:[],rateLimitRetries:[],emptyStatisticsRetries:[],stoppedAfterRateLimit:false,sharedBackpressure:true,rotation:{recentNoSignalFixtureIds:[...recentNoSignalFixtureIds],rotatedOutFixtureIds,requestLimitUnchanged:true},failed:[] };
  if (!eligible.length) return { events,diagnostics };
  const key = apiFootballKey(env);
  if (!key) return { events,diagnostics:{ ...diagnostics,targetedFixtureIds:targets.map(event=>event.fixtureId),failed:targets.map(event=>({ fixtureId:event.fixtureId,error:'API_FOOTBALL_KEY_MISSING' })) } };
  const fetchImpl = options.fetchImpl || fetch;
  const requestRows = options.requestRows || requestApiFootballRows;
  const apiBase = resolveApiFootballBaseUrl(env);
  const replacements = new Map();
  for (const event of targets) {
    const fixtureId = event.fixtureId;
    diagnostics.targetedFixtureIds.push(fixtureId);
    let statistics = null;
    for (let attempt = 1; attempt <= attemptsPerFixture; attempt += 1) {
      const statisticsFailureStart = diagnostics.failed.length;
      statistics = await requestStatisticsOnce(fetchImpl,key,fixtureId,diagnostics,requestRows,env?.LIVE_KV,apiBase,attempt);
      if (rateLimitFailureSince(diagnostics,statisticsFailureStart)) { diagnostics.stoppedAfterRateLimit=true; break; }
      if (statistics === null || statistics.length > 0) break;
      if (attempt < attemptsPerFixture) {
        diagnostics.emptyStatisticsRetries.push({ fixtureId,fromAttempt:attempt,toAttempt:attempt+1,reason:'LIVE_STATS_EMPTY' });
        continue;
      }
      diagnostics.failed.push({ fixtureId,stage:'statistics',attempt,error:'LIVE_STATS_EMPTY' });
    }
    if (diagnostics.stoppedAfterRateLimit) break;
    if (!statistics || statistics.length === 0) continue;
    replacements.set(String(fixtureId),{ ...event,statisticsError:null,radar:buildApiFootballLiveRadar({ fixture:fixtureFromEvent(event),statistics }) });
    diagnostics.recoveredFixtureIds.push(fixtureId);
  }
  return { events:events.map(event=>replacements.get(String(event?.fixtureId)) || event), diagnostics };
}
function aggregateCoverage(events = []) {
  const quoted = new Set(); const verified = new Set(); let signalsGenerated = 0; let picksReady = 0; let normalizedQuotes = 0; let bet365NormalizedQuotes = 0;
  for (const event of events) {
    const radar = event?.radar || {}; const candidates = Array.isArray(radar.recommendedMarkets) ? radar.recommendedMarkets : [];
    signalsGenerated += candidates.length;
    normalizedQuotes += Number(radar?.bet365SignalDiagnostics?.totalNormalizedQuotes || 0);
    bet365NormalizedQuotes += Number(radar?.bet365SignalDiagnostics?.totalBet365Quotes || 0);
    for (const market of radar?.marketCoverage?.quoted || []) quoted.add(market);
    for (const market of radar?.marketCoverage?.bet365Verified || []) verified.add(market);
    if (radar?.marketCoverage?.completeForPick && candidates.length > 0) picksReady += 1;
  }
  return { quotedMarkets:quoted.size,bet365VerifiedMarkets:verified.size,normalizedQuotes,bet365NormalizedQuotes,signalsGenerated,picksReady,blocker:picksReady>0?null:'LIVE_MARKET_QUOTES_REQUIRED' };
}
function providerQuoteCount(diagnostics = {}) {
  const matches = Array.isArray(diagnostics?.matches) ? diagnostics.matches : [];
  const returnedBookmakers = matches.reduce((maximum,item) => Math.max(maximum,Array.isArray(item?.returnedBookmakers) ? item.returnedBookmakers.length : 0),0);
  return Math.max(Number(diagnostics?.bookmakerQuoteCount || 0),Number(diagnostics?.bet365QuoteCount || 0),Number(diagnostics?.quoteCount || 0),Number(diagnostics?.lineCount || 0),returnedBookmakers);
}
function resolveCoverageBlocker(coverage = {}, recovery = {}, automatic = {}) {
  if (Number(coverage?.picksReady || 0) > 0) return null;
  const signalsGenerated = Number(coverage?.signalsGenerated || 0);
  const quoteCount = Math.max(providerQuoteCount(automatic),Number(coverage?.normalizedQuotes || 0),Number(coverage?.bet365NormalizedQuotes || 0),Number(coverage?.quotedMarkets || 0),Number(coverage?.bet365VerifiedMarkets || 0));
  const failed = Array.isArray(recovery?.failed) ? recovery.failed : [];
  const recoveredFixtureIds = Array.isArray(recovery?.recoveredFixtureIds) ? recovery.recoveredFixtureIds : [];
  const statisticsMissing = failed.some(item => String(item?.error || '') === 'LIVE_STATS_EMPTY') || recovery?.stoppedAfterRateLimit === true || (Number(recovery?.needsStatisticsRecovery || 0) > 0 && recoveredFixtureIds.length === 0);
  if (quoteCount > 0 && signalsGenerated === 0 && statisticsMissing) return 'LIVE_STATS_MISSING';
  if (quoteCount > 0 && signalsGenerated === 0) return 'LIVE_MARKET_SIGNAL_REQUIRED';
  return 'LIVE_MARKET_QUOTES_REQUIRED';
}
function libraryCandidate(event = {}) { return { eventId:event.eventId || event.fixtureId,fixtureId:event.fixtureId,competition:event.competition || event.league?.name || event.fixture?.league?.name,competitionId:event.competitionId || event.league?.id || event.fixture?.league?.id,homeTeam:event.homeTeam || event.home || event.teams?.home?.name || event.fixture?.teams?.home?.name,awayTeam:event.awayTeam || event.away || event.teams?.away?.name || event.fixture?.teams?.away?.name,homeTeamId:event.homeTeamId || event.teams?.home?.id || event.fixture?.teams?.home?.id,awayTeamId:event.awayTeamId || event.teams?.away?.id || event.fixture?.teams?.away?.id }; }
async function writeVerifiedScanSnapshot(env = {}, result = {}, now = Date.now()) {
  if (!env?.LIVE_KV?.put) return;
  try { await env.LIVE_KV.put(VERIFIED_SCAN_SNAPSHOT_KEY, JSON.stringify({ savedAt: now, result }), { expirationTtl: VERIFIED_SCAN_SNAPSHOT_KV_TTL_SECONDS }); }
  catch (_) {}
}
async function readVerifiedScanSnapshot(env = {}) {
  if (!env?.LIVE_KV?.get) return null;
  try {
    const stored = await env.LIVE_KV.get(VERIFIED_SCAN_SNAPSHOT_KEY, { type: 'json' });
    if (stored && Number.isFinite(stored.savedAt) && stored.result && typeof stored.result === 'object') return stored;
  } catch (_) {}
  return null;
}
async function attachLibraryEvidence(events = [], env = {}) {
  const enriched = await Promise.all(events.map(async event => ({ ...event,libraryEvidence:await loadPickLibraryEvidence(libraryCandidate(event),env) })));
  const joined = enriched.filter(event=>event.libraryEvidence?.joined === true);
  const matchedEntityCount = joined.reduce((sum,event)=>sum + Number(event.libraryEvidence?.matchedEntityCount || 0),0);
  const matchedTypes = [...new Set(joined.flatMap(event=>event.libraryEvidence?.matchedTypes || []))].sort();
  const blockers = [...new Set(enriched.flatMap(event=>event.libraryEvidence?.blockers || []))];
  return { events:enriched,metrics:{ requested:true,candidatesReceived:enriched.length,candidatesJoined:joined.length,candidatesUnmatched:enriched.length-joined.length,matchedEntityCount,matchedTypes,blockers,failClosed:true } };
}
function historicalContextEligible(event = {}) {
  return event?.radar?.allowed === true
    && Array.isArray(event?.radar?.recommendedMarkets)
    && event.radar.recommendedMarkets.length > 0
    && event?.radar?.marketCoverage?.completeForPick === true;
}
async function attachLiveHistoricalContext(events = [], env = {}, options = {}) {
  const normalized = Array.isArray(events) ? events : [];
  const limit = historicalContextLimit(env,options);
  const loader = options.historicalLoader || getLiveHistoricalContext;
  const eligible = prioritizedBet365Candidates(normalized.filter(historicalContextEligible));
  const targets = eligible.slice(0,limit);
  const targetIds = new Set(targets.map(event=>String(event?.fixtureId)));
  const contexts = new Map();
  const errors = [];
  for (const event of targets) {
    const candidate = libraryCandidate(event);
    try {
      const context = await loader(env,{ ...candidate,season:event?.season || event?.league?.season || event?.fixture?.league?.season,limit:100 },{ nowMs:Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),fetchImpl:options.fetchImpl || fetch });
      contexts.set(String(event?.fixtureId),context);
    } catch (error) {
      const message=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]').slice(0,300);
      errors.push({ fixtureId:event?.fixtureId||null,error:message });
      contexts.set(String(event?.fixtureId),{ model:'live-historical-context-v2',available:false,blockers:['LIVE_HISTORICAL_CONTEXT_FAILED'],error:message,homeFixtures:[],awayFixtures:[],headToHead:[] });
    }
  }
  const enriched = normalized.map(event=>targetIds.has(String(event?.fixtureId)) ? { ...event,liveHistoricalContext:contexts.get(String(event?.fixtureId)) || null } : event);
  const attached = enriched.filter(event=>targetIds.has(String(event?.fixtureId)) && event?.liveHistoricalContext);
  const available = attached.filter(event=>event.liveHistoricalContext?.available===true && (!Array.isArray(event.liveHistoricalContext?.blockers) || event.liveHistoricalContext.blockers.length===0));
  const blockers = [...new Set(attached.flatMap(event=>Array.isArray(event.liveHistoricalContext?.blockers)?event.liveHistoricalContext.blockers:[]))];
  const providerCalls = attached.reduce((sum,event)=>sum+Number(event.liveHistoricalContext?.warehouse?.hotPathProviderCalls||0),0);
  const identityFor=event=>event?.liveHistoricalContext?.warehouse?.identityJoin||event?.liveHistoricalContext?.identityJoin||null;
  const exactIdentityHits=attached.filter(event=>identityFor(event)?.exact===true).length,identityRejectedRows=attached.reduce((sum,event)=>sum+Number(identityFor(event)?.rejectedRows||0),0),seasonCount=fixtures=>new Set((Array.isArray(fixtures)?fixtures:[]).map(item=>String(item?.season||item?.data?.season||'').trim()).filter(Boolean)).size,canonicalPickEvidenceReady=available.filter(event=>identityFor(event)?.exact===true&&seasonCount(event?.liveHistoricalContext?.homeFixtures)>=2&&seasonCount(event?.liveHistoricalContext?.awayFixtures)>=2).length;
  return { events:enriched,metrics:{ requested:true,eligibleCandidates:eligible.length,targetLimit:limit,targetedFixtures:targets.map(event=>event.fixtureId),attached:attached.length,available:available.length,unavailable:attached.length-available.length,cacheHits:attached.filter(event=>event.liveHistoricalContext?.cacheHit===true).length,privateWarehouseHits:attached.filter(event=>event.liveHistoricalContext?.privateWarehouse===true || event.liveHistoricalContext?.warehouse?.source==='betpro-private-football-warehouse').length,exactIdentityHits,canonicalPickEvidenceReady,minimumSeasonsPerTeam:2,identityRejectedRows,identityStrategy:'API_FOOTBALL_CANONICAL_TEAM_IDS',hotPathProviderCalls:providerCalls,blockers,errors,failClosed:true } };
}
async function attachBet365EarlyDislocations(events = [], env = {}, options = {}) {
  const normalized=Array.isArray(events)?events:[],enriched=[],errors=[];let eventsAnalyzed=0,signals=0,watches=0,confirmed=0,pickGateReady=0,tapesPersisted=0;
  for(const event of normalized){
    if(!Array.isArray(event?.radar?.verifiedMarkets)||event.radar.verifiedMarkets.length===0){enriched.push(event);continue;}
    eventsAnalyzed+=1;
    try{
      const detection=await detectBet365EarlyDislocations(event,env,{nowMs:Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),store:options.dislocationStore});
      signals+=Number(detection?.signals?.length||0);if(detection?.tape?.persisted)tapesPersisted+=1;
      for(const signal of detection?.signals||[]){if(signal.level==='EARLY_VALUE_WATCH')watches+=1;else if(signal.level==='CONFIRMED_DISLOCATION')confirmed+=1;else if(signal.level==='PICK_GATE_READY')pickGateReady+=1;}
      enriched.push({...event,radar:{...event.radar,bet365EarlyDislocation:detection}});
    }catch(error){const message=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]').slice(0,300);errors.push({fixtureId:event?.fixtureId||null,error:message});enriched.push({...event,radar:{...event.radar,bet365EarlyDislocation:{model:'bet365-early-dislocation-radar-v1',available:false,signals:[],bestSignal:null,blockers:['BET365_EARLY_DISLOCATION_FAILED'],error:message,providerCallsExecuted:0,humanReviewRequired:true}}});}
  }
  return{events:enriched,metrics:{requested:true,eventsReceived:normalized.length,eventsAnalyzed,signals,watches,confirmed,pickGateReady,tapesPersisted,providerCallsExecuted:0,errors,humanReviewRequired:true,failClosed:true}};
}
export async function runVerifiedLiveRadarScan(env = {}, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const explicitPayloads = Object.prototype.hasOwnProperty.call(options,'bet365Payloads');
  const deferStatistics = !explicitPayloads;
  const scanLimit = liveScanLimit(env,options);
  const queryLimit = bet365QueryLimit(env,options);
  const base = await runLiveRadarScan(env, { ...options,limit:scanLimit,deferStatistics });
  const rateLimitErrors = apiFootballRateLimitErrors(base);
  const apiFootballRetry = { attempted:false,delayMs:0,recovered:false,deferredToNextCron:rateLimitErrors.length > 0,reason:rateLimitErrors.length > 0 ? 'RATE_LIMIT_RETRY_DEFERRED_TO_NEXT_CRON' : null };
  if (!base?.ok) return base;

  let workingBase = base;
  let catalogCache = null;
  let catalogFirstRecovery = { attempted:false,source:'bet365_live_catalog_to_api_football_date_fixtures_v1',catalogEvents:0,recoveredEvents:0,failClosed:true,reason:null };
  let priorityWindowActive = false;
  if (!explicitPayloads && env?.BETPRO_ODDS_API_IO_KEY) {
    catalogCache = await readLiveCatalogCache(env,nowMs);
    priorityWindowActive = await criticalWindowActive(env,nowMs);
    if (!(base?.events || []).length && catalogCache?.events?.length && !priorityWindowActive) {
      const recoveredCatalogBase = await recoverApiFootballLiveEventsFromBet365Catalog(env,catalogCache.events,{ ...options,nowMs,limit:scanLimit });
      catalogFirstRecovery = recoveredCatalogBase.diagnostics;
      if (recoveredCatalogBase.events.length) {
        workingBase = {
          ...base,
          mode:'api-football-live-radar-catalog-recovered-v1',
          liveFixturesReceived:recoveredCatalogBase.events.length,
          eventsAnalyzed:recoveredCatalogBase.events.length,
          actionableEvents:0,
          events:recoveredCatalogBase.events,
          candidates:[]
        };
      }
    } else if (!(base?.events || []).length && !catalogCache?.events?.length) {
      catalogFirstRecovery = { ...catalogFirstRecovery,reason:'BET365_LIVE_CATALOG_CACHE_EMPTY' };
    } else if (!(base?.events || []).length && priorityWindowActive) {
      catalogFirstRecovery = { ...catalogFirstRecovery,catalogEvents:Number(catalogCache?.events?.length||0),reason:'PREMATCH_PRIORITY_WINDOW_ACTIVE' };
    }
  }

  let payloads = explicitPayloads && options.bet365Payloads && typeof options.bet365Payloads === 'object' ? options.bet365Payloads : {};
  const previousVerifiedScan = await readVerifiedScanSnapshot(env);
  const recentNoSignalFixtureIds = recentNoSignalRecoveryFixtureIds(previousVerifiedScan || {});
  // f97e3fe7 real bug: runLiveRadarScan's base scan always runs with deferStatistics:true here
  // (statistics:[] per fixture, so every event.radar.signalCount/recommendedMarkets comes back
  // empty) whenever bet365Payloads isn't explicitly supplied -- i.e. every real automatic cron
  // cycle. bet365AutomaticQueryPlan below filters targets by currentRecoverySignalReady(event),
  // which reads exactly those always-empty fields, so bet365Targets was always [] and the
  // automatic odds-api.io Bet365 fetch could structurally never fire. Recover real statistics for
  // a small, budgeted sample of fixtures FIRST (unrestricted -- requireBet365Match stays false
  // and payloads stays {} here, exactly like the existing post-fetch call below when
  // automaticFeed.attempted is still false) so bet365AutomaticQueryPlan sees genuine signals
  // instead of the deferred/empty ones.
  let preAutomaticFeedRecovery = null;
  // Fixtures this pre-pass targeted but could not recover real statistics for -- carried into the
  // post-fetch call's rotation penalty below so a second, still-unrestricted pass (e.g. the
  // automatic feed ends up skipped/deferred this same cycle) prefers different candidates instead
  // of retrying the exact fixtures that just failed a few lines up, bounding the real extra
  // statistics-call cost this two-pass fix can add per cycle.
  let sameCycleNoSignalFixtureIds = new Set();
  // Every fixture this pre-pass actually queried (real provider call made), regardless of outcome
  // -- passed to the post-fetch call below as a hard excludeFixtureIds set so that call can never
  // re-target the exact same fixture in this same cycle. This is a stricter, distinct guard from
  // sameCycleNoSignalFixtureIds above: a fixture can be in recoveredFixtureIds (a real, non-empty
  // statistics response was returned) yet still fail buildApiFootballLiveRadar's metric-coverage
  // threshold and keep the LIVE_STATS_MISSING blocker -- so it would remain needsLiveStatisticsRecovery-eligible
  // and get double-fetched in the same cycle without this hard exclusion (confirmed empirically:
  // a fixture with only 2 of the 6 tracked live metrics populated was queried twice, back to back,
  // for an identical response).
  let sameCycleTargetedFixtureIds = new Set();
  if (!explicitPayloads) {
    preAutomaticFeedRecovery = await recoverMatchedFixtureStatistics(env,workingBase,{},{ ...options,emptyStatisticsAttempts:options.emptyStatisticsAttempts ?? env.BETPRO_LIVE_EMPTY_STATS_ATTEMPTS,recentNoSignalFixtureIds });
    workingBase = { ...workingBase,events:preAutomaticFeedRecovery.events };
    const recoveredThisPass = new Set((preAutomaticFeedRecovery.diagnostics.recoveredFixtureIds || []).map(value=>String(value)));
    sameCycleNoSignalFixtureIds = new Set((preAutomaticFeedRecovery.diagnostics.targetedFixtureIds || []).map(value=>String(value)).filter(id=>!recoveredThisPass.has(id)));
    sameCycleTargetedFixtureIds = new Set((preAutomaticFeedRecovery.diagnostics.targetedFixtureIds || []).map(value=>String(value)));
  }
  let automaticFeed = { attempted:false,provider:'odds-api-io-live-consensus-prefetch-v85',diagnostics:null,error:null,deferredForPriority:false };
  const automaticPlan = bet365AutomaticQueryPlan(workingBase.events || [],queryLimit);
  let bet365Targets = automaticPlan.targets;
  if (!explicitPayloads && env?.BETPRO_ODDS_API_IO_KEY) {
    if (!catalogCache) catalogCache=await readLiveCatalogCache(env,nowMs);
    if(catalogCache?.events?.length) bet365Targets=catalogMatchedBet365Candidates(automaticPlan.targets,catalogCache.events);
    // f97e3fe7 also introduced a real ordering regression here: it inserted the "no targets"
    // skip branch ahead of the pre-existing priority-window check, so a reservation active
    // during a cold cache (base scan itself returns zero events while deferring to the
    // reservation, see runLiveRadarScan) reported the generic NO_CURRENT_LIVE_SIGNAL_CANDIDATES
    // skip instead of the more specific, budget-protection-relevant deferredForPriority signal.
    // Check the reservation first, exactly as before f97e3fe7, so it always wins regardless of
    // why bet365Targets is currently empty.
    if (priorityWindowActive || await criticalWindowActive(env,nowMs)) {
      automaticFeed.deferredForPriority=true;
    } else if (!bet365Targets.length) {
      automaticFeed.diagnostics={provider:'odds-api-io-live-consensus-prefetch-v92',skipped:true,reason:automaticPlan.skippedReason,scanFixtures:Number(workingBase?.events?.length||0),queryTargetLimit:queryLimit,queryTargets:[],queryTargetDetails:[],oddsQueryCount:0,requestedBookmakers:['Bet365']};
    } else {
      automaticFeed.attempted=true;
      try {
        const fetched=await fetchBet365LivePayloads(env,bet365Targets,options.fetchImpl || fetch,nowMs,{ maxOddsQueries:automaticPlan.maxOddsQueries });
        payloads=fetched.payloads;
        automaticFeed.diagnostics={...fetched.diagnostics,scanFixtures:Number(workingBase?.events?.length||0),queryTargetLimit:queryLimit,queryTargets:bet365Targets.map(event=>event.fixtureId),queryTargetDetails:bet365Targets.map(event=>({ fixtureId:event.fixtureId,homeTeam:event.homeTeam||null,awayTeam:event.awayTeam||null,competition:event.competition||event.league?.name||null }))};
      } catch (error) {
        automaticFeed.error=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
      }
    }
  }
  const recovered = await recoverMatchedFixtureStatistics(env,workingBase,payloads,{ ...options,emptyStatisticsAttempts:options.emptyStatisticsAttempts ?? env.BETPRO_LIVE_EMPTY_STATS_ATTEMPTS,requireBet365Match:automaticFeed.attempted,recentNoSignalFixtureIds:new Set([...recentNoSignalFixtureIds,...sameCycleNoSignalFixtureIds]),excludeFixtureIds:sameCycleTargetedFixtureIds });
  const recoveredBase = { ...workingBase,events:recovered.events };
  const verifiedEvents = recovered.events.map(event => ({ ...event,radar: verifyRadarCandidates(event.radar || {}, payloadForFixture(payloads, event.fixtureId), nowMs) }));
  const registryBootstrap = await bootstrapLiveRegistrySnapshot(verifiedEvents.filter(event => Object.keys(payloadForFixture(payloads,event.fixtureId)).length > 0),env,{ nowMs });
  const library = await attachLibraryEvidence(verifiedEvents,env);
  const historical = await attachLiveHistoricalContext(library.events,env,{ ...options,nowMs,fetchImpl:options.fetchImpl || fetch });
  const dislocation = await attachBet365EarlyDislocations(historical.events,env,{...options,nowMs});
  const events = dislocation.events;
  const candidates = events.filter(event => event?.radar?.allowed && Array.isArray(event?.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length > 0);
  const verifiedCandidates = candidates.filter(event => event?.radar?.marketCoverage?.completeForPick === true);
  const pipelineTrace = automaticFeed.attempted ? bet365PipelineTrace(workingBase.events || [],bet365Targets,automaticFeed?.diagnostics?.matches || [],events) : [];
  const coverage = aggregateCoverage(events);
  coverage.blocker = resolveCoverageBlocker(coverage,recovered.diagnostics,automaticFeed.diagnostics || {});
  const result = { ...recoveredBase,mode:'api-football-live-radar-bet365-verified-v9-dislocation',events,candidates,verifiedCandidates,actionableEvents:candidates.length,picksReady:verifiedCandidates.length,marketCoverage:{ ...(workingBase.marketCoverage || {}), ...coverage },libraryCoverage:library.metrics,liveHistoricalCoverage:historical.metrics,bet365EarlyDislocation:dislocation.metrics,registryBootstrap,apiFootballRetry,catalogFirstRecovery,preAutomaticFeedStatisticsRecovery:preAutomaticFeedRecovery?.diagnostics||null,matchedStatisticsRecovery:recovered.diagnostics,bet365Verification:{ source:explicitPayloads?'request_payloads':'automatic_odds_api_io',automaticFeed,payloadFixturesReceived:Object.keys(payloads).length,candidateFixtures:candidates.length,verifiedFixtures:verifiedCandidates.length,allCandidateFixturesVerified:candidates.length>0&&verifiedCandidates.length===candidates.length,humanReviewRequired:true },coverageBudget:{scanLimit,fixturesAcquired:Number(workingBase?.events?.length||0),bet365QueryLimit:queryLimit,bet365QueryTargets:bet365Targets.length,historicalContextLimit:historicalContextLimit(env,options),privateReviewLimit:Number(env.BETPRO_LIVE_PRIVATE_REVIEW_LIMIT||8)},bet365PipelineTrace:pipelineTrace,bet365PipelineTraceSummary:bet365PipelineTraceSummary(pipelineTrace),safety:{ ...(workingBase.safety || {}), publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true } };
  await writeVerifiedScanSnapshot(env,result,nowMs);
  return result;
}
export { statisticsRecoveryLimit, emptyStatisticsAttempts, liveScanLimit, bet365QueryLimit, historicalContextLimit, fixtureQueryPriority, prioritizedBet365Candidates, prioritizedBet365Targets, catalogMatchedBet365Candidates, catalogMatchedBet365Targets, bet365AutomaticQueryPlan, prioritizedRecoveryTargets, recentNoSignalRecoveryFixtureIds, recoverMatchedFixtureStatistics, attachLibraryEvidence, attachLiveHistoricalContext, attachBet365EarlyDislocations, historicalContextEligible, libraryCandidate, fixtureFromEvent, hasPayloadEntry, bet365PipelineTrace, bet365PipelineTraceSummary, providerQuoteCount, resolveCoverageBlocker, readVerifiedScanSnapshot, writeVerifiedScanSnapshot, VERIFIED_SCAN_SNAPSHOT_KEY };
export default { runVerifiedLiveRadarScan };
