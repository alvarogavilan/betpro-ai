import { runLiveRadarScan } from './live-radar-admin.js';
import verifier from '../intelligence/live-radar-bet365-verifier.js';
import radarAdapter from '../intelligence/api-football-live-radar-adapter.js';
import liveAdapter from '../ingestion/odds-api-io-bet365-live-adapter.js';
import { loadPickLibraryEvidence } from '../knowledge/pick-library-evidence.js';
import { bootstrapLiveRegistrySnapshot } from '../knowledge/live-registry-bootstrap.js';

const { verifyRadarCandidates } = verifier;
const { buildApiFootballLiveRadar } = radarAdapter;
const { fetchBet365LivePayloads } = liveAdapter;

const API_FOOTBALL_BASE = 'https://v3.football.api-sports.io';
const DEFAULT_RATE_LIMIT_RETRY_DELAY_MS = 65_000;
const MAX_RATE_LIMIT_RETRY_DELAY_MS = 100_000;
const DEFAULT_EMPTY_STATS_RETRY_DELAY_MS = 15_000;
const MAX_EMPTY_STATS_RETRY_DELAY_MS = 30_000;
const DEFAULT_EMPTY_STATS_ATTEMPTS = 2;
const MAX_EMPTY_STATS_ATTEMPTS = 2;
const DEFAULT_STATS_RECOVERY_LIMIT = 3;
const MAX_STATS_RECOVERY_LIMIT = 10;

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function apiFootballRateLimitErrors(result = {}) { return Array.isArray(result?.providerErrors) ? result.providerErrors.filter(item => item?.error === 'API_FOOTBALL_RATE_LIMITED') : []; }
function rateLimitRetryDelayMs(result = {}, options = {}) {
  if (Number.isFinite(options.rateLimitRetryDelayMs)) return Math.max(0, Math.min(MAX_RATE_LIMIT_RETRY_DELAY_MS, Math.floor(options.rateLimitRetryDelayMs)));
  const retryAfterSeconds = apiFootballRateLimitErrors(result).map(item => Number(item?.quota?.retryAfter)).find(value => Number.isFinite(value) && value >= 0);
  return Number.isFinite(retryAfterSeconds) ? Math.min(MAX_RATE_LIMIT_RETRY_DELAY_MS, (retryAfterSeconds + 1) * 1_000) : DEFAULT_RATE_LIMIT_RETRY_DELAY_MS;
}
function matchedStatisticsRetryDelayMs(options = {}) { return Number.isFinite(options.matchedStatisticsRetryDelayMs) ? Math.max(0, Math.min(MAX_RATE_LIMIT_RETRY_DELAY_MS, Math.floor(options.matchedStatisticsRetryDelayMs))) : DEFAULT_RATE_LIMIT_RETRY_DELAY_MS; }
function emptyStatisticsRetryDelayMs(options = {}) { return Number.isFinite(options.emptyStatisticsRetryDelayMs) ? Math.max(0, Math.min(MAX_EMPTY_STATS_RETRY_DELAY_MS, Math.floor(options.emptyStatisticsRetryDelayMs))) : DEFAULT_EMPTY_STATS_RETRY_DELAY_MS; }
function emptyStatisticsAttempts(options = {}) { const configured = Number(options.emptyStatisticsAttempts); return Math.max(1, Math.min(MAX_EMPTY_STATS_ATTEMPTS, Number.isFinite(configured) ? Math.floor(configured) : DEFAULT_EMPTY_STATS_ATTEMPTS)); }
function statisticsRecoveryLimit(options = {}) { const configured = Number(options.statisticsRecoveryLimit); return Math.max(1, Math.min(MAX_STATS_RECOVERY_LIMIT, Number.isFinite(configured) ? Math.floor(configured) : DEFAULT_STATS_RECOVERY_LIMIT)); }
function payloadForFixture(payloads = {}, fixtureId) { if (!payloads || typeof payloads !== 'object') return {}; return payloads[String(fixtureId)] || payloads[fixtureId] || {}; }
function recoveryPriority(event = {}, payloads = {}) {
  const payload = payloadForFixture(payloads,event.fixtureId);
  const recommendedMarkets = Array.isArray(event?.radar?.recommendedMarkets) ? event.radar.recommendedMarkets.length : 0;
  const signalCount = Number(event?.radar?.signalCount || 0);
  const momentum = Math.abs(Number(event?.radar?.momentumScore || 0));
  const minute = Number(event?.minute || event?.fixture?.status?.elapsed || 0);
  return (Object.keys(payload).length ? 10_000 : 0) + (recommendedMarkets * 1_000) + (signalCount * 100) + (momentum * 10) + minute;
}
function prioritizedRecoveryTargets(events = [], payloads = {}, limit = DEFAULT_STATS_RECOVERY_LIMIT) { return [...events].sort((left,right) => recoveryPriority(right,payloads) - recoveryPriority(left,payloads) || Number(left?.fixtureId || 0) - Number(right?.fixtureId || 0)).slice(0,limit); }
function rateLimitFailureSince(diagnostics = {}, startIndex = 0) { return (diagnostics.failed || []).slice(startIndex).some(item => /too many requests|rate.?limit|requests per minute/i.test(String(item?.error || ''))); }
function apiFootballKey(env = {}) { return String(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY || '').trim(); }
function apiFootballError(payload = {}, status = 0) {
  const detail = payload?.errors && Object.keys(payload.errors).length ? JSON.stringify(payload.errors) : `http_${status || 'unknown'}`;
  const error = new Error(`api_football_error_${detail}`);
  error.rateLimited = status === 429 || /too many requests|rate.?limit|requests per minute/i.test(detail);
  return error;
}
async function apiFootballJson(fetchImpl, key, path) {
  const response = await fetchImpl(`${API_FOOTBALL_BASE}${path}`, { headers:{ 'x-apisports-key':key } });
  let payload = {};
  try { payload = await response.json(); } catch { payload = {}; }
  if (!response?.ok || (payload?.errors && Object.keys(payload.errors).length)) throw apiFootballError(payload,response?.status);
  return Array.isArray(payload?.response) ? payload.response : [];
}
function needsLiveStatisticsRecovery(event = {}) { const blockers = Array.isArray(event?.radar?.blockers) ? event.radar.blockers : []; return Boolean(event?.statisticsError) || blockers.includes('LIVE_STATS_MISSING'); }
async function requestWithOneRateLimitRetry(request, fixtureId, stage, diagnostics, options = {}) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try { return await request(); }
    catch (error) {
      if (error?.rateLimited && attempt === 1) {
        const delayMs = matchedStatisticsRetryDelayMs(options);
        diagnostics.rateLimitRetries.push({ fixtureId,stage,attempt,delayMs });
        await sleep(delayMs);
        continue;
      }
      diagnostics.failed.push({ fixtureId,stage,attempt,error:String(error?.message || error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]') });
      return null;
    }
  }
  return null;
}
async function requestStatisticsWithEmptyRetry(fetchImpl, key, fixtureId, diagnostics, options = {}) {
  const attempts = emptyStatisticsAttempts(options);
  for (let emptyAttempt = 1; emptyAttempt <= attempts; emptyAttempt += 1) {
    const statistics = await requestWithOneRateLimitRetry(() => apiFootballJson(fetchImpl,key,`/fixtures/statistics?fixture=${encodeURIComponent(fixtureId)}`),fixtureId,'statistics',diagnostics,options);
    if (!statistics) return null;
    if (statistics.length > 0) return statistics;
    if (emptyAttempt < attempts) {
      const delayMs = emptyStatisticsRetryDelayMs(options);
      diagnostics.emptyStatisticsRetries.push({ fixtureId,attempt:emptyAttempt,delayMs });
      await sleep(delayMs);
      continue;
    }
    diagnostics.failed.push({ fixtureId,stage:'statistics',attempt:emptyAttempt,error:'LIVE_STATS_EMPTY' });
  }
  return [];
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
  const restrictToBet365Matches = options.requireBet365Match === true || Object.keys(payloads || {}).length > 0;
  const eligible = events.filter(event => needsLiveStatisticsRecovery(event) && (!restrictToBet365Matches || Object.keys(payloadForFixture(payloads,event.fixtureId)).length > 0));
  const targets = prioritizedRecoveryTargets(eligible,payloads,limit);
  const diagnostics = { attempted:eligible.length > 0,eligibleFixtures:eligible.length,targetLimit:limit,emptyStatisticsAttemptsPerFixture:emptyStatisticsAttempts(options),targetedFixtureIds:[],recoveredFixtureIds:[],rateLimitRetries:[],emptyStatisticsRetries:[],stoppedAfterRateLimit:false,failed:[] };
  if (!eligible.length) return { events,diagnostics };
  const key = apiFootballKey(env);
  if (!key) return { events,diagnostics:{ ...diagnostics,targetedFixtureIds:targets.map(event=>event.fixtureId),failed:targets.map(event=>({ fixtureId:event.fixtureId,error:'API_FOOTBALL_KEY_MISSING' })) } };
  const fetchImpl = options.fetchImpl || fetch;
  const replacements = new Map();
  for (const event of targets) {
    const fixtureId = event.fixtureId;
    diagnostics.targetedFixtureIds.push(fixtureId);
    const statisticsFailureStart = diagnostics.failed.length;
    const statistics = await requestStatisticsWithEmptyRetry(fetchImpl,key,fixtureId,diagnostics,options);
    if (rateLimitFailureSince(diagnostics,statisticsFailureStart)) { diagnostics.stoppedAfterRateLimit=true; break; }
    if (!statistics || statistics.length === 0) continue;
    replacements.set(String(fixtureId),{ ...event,statisticsError:null,radar:buildApiFootballLiveRadar({ fixture:fixtureFromEvent(event),statistics }) });
    diagnostics.recoveredFixtureIds.push(fixtureId);
  }
  return { events:events.map(event=>replacements.get(String(event?.fixtureId)) || event), diagnostics };
}
function aggregateCoverage(events = []) {
  const quoted = new Set(); const verified = new Set(); let signalsGenerated = 0; let picksReady = 0;
  for (const event of events) {
    const radar = event?.radar || {}; const candidates = Array.isArray(radar.recommendedMarkets) ? radar.recommendedMarkets : [];
    signalsGenerated += candidates.length;
    for (const market of radar?.marketCoverage?.quoted || []) quoted.add(market);
    for (const market of radar?.marketCoverage?.bet365Verified || []) verified.add(market);
    if (radar?.marketCoverage?.completeForPick && candidates.length > 0) picksReady += 1;
  }
  return { quotedMarkets:quoted.size,bet365VerifiedMarkets:verified.size,signalsGenerated,picksReady,blocker:picksReady>0?null:'LIVE_MARKET_QUOTES_REQUIRED' };
}
function libraryCandidate(event = {}) { return { eventId:event.eventId || event.fixtureId,fixtureId:event.fixtureId,competition:event.competition || event.league?.name || event.fixture?.league?.name,competitionId:event.competitionId || event.league?.id || event.fixture?.league?.id,homeTeam:event.homeTeam || event.home || event.teams?.home?.name || event.fixture?.teams?.home?.name,awayTeam:event.awayTeam || event.away || event.teams?.away?.name || event.fixture?.teams?.away?.name,homeTeamId:event.homeTeamId || event.teams?.home?.id || event.fixture?.teams?.home?.id,awayTeamId:event.awayTeamId || event.teams?.away?.id || event.fixture?.teams?.away?.id }; }
async function attachLibraryEvidence(events = [], env = {}) {
  const enriched = await Promise.all(events.map(async event => ({ ...event,libraryEvidence:await loadPickLibraryEvidence(libraryCandidate(event),env) })));
  const joined = enriched.filter(event=>event.libraryEvidence?.joined === true);
  const matchedEntityCount = joined.reduce((sum,event)=>sum + Number(event.libraryEvidence?.matchedEntityCount || 0),0);
  const matchedTypes = [...new Set(joined.flatMap(event=>event.libraryEvidence?.matchedTypes || []))].sort();
  const blockers = [...new Set(enriched.flatMap(event=>event.libraryEvidence?.blockers || []))];
  return { events:enriched,metrics:{ requested:true,candidatesReceived:enriched.length,candidatesJoined:joined.length,candidatesUnmatched:enriched.length-joined.length,matchedEntityCount,matchedTypes,blockers,failClosed:true } };
}
export async function runVerifiedLiveRadarScan(env = {}, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const explicitPayloads = Object.prototype.hasOwnProperty.call(options,'bet365Payloads');
  const deferStatistics = !explicitPayloads;
  let base = await runLiveRadarScan(env, { ...options,deferStatistics });
  let apiFootballRetry = { attempted:false,delayMs:0,recovered:false };
  const rateLimitErrors = apiFootballRateLimitErrors(base);
  if (base?.ok && rateLimitErrors.length > 0 && Number(base?.actionableEvents || 0) === 0) {
    const delayMs = rateLimitRetryDelayMs(base, options);
    apiFootballRetry = { attempted:true,delayMs,recovered:false };
    await sleep(delayMs);
    const retried = await runLiveRadarScan(env, { ...options,deferStatistics });
    if (retried?.ok) { base = retried; apiFootballRetry.recovered = apiFootballRateLimitErrors(retried).length === 0 && Number(retried?.eventsAnalyzed || 0) > 0; }
  }
  if (!base?.ok) return base;
  let payloads = explicitPayloads && options.bet365Payloads && typeof options.bet365Payloads === 'object' ? options.bet365Payloads : {};
  let automaticFeed = { attempted:false,provider:'odds-api-io-bet365-live',diagnostics:null,error:null };
  if (!explicitPayloads && env?.BETPRO_ODDS_API_IO_KEY) {
    automaticFeed.attempted=true;
    try { const fetched=await fetchBet365LivePayloads(env,base.events,options.fetchImpl || fetch); payloads=fetched.payloads; automaticFeed.diagnostics=fetched.diagnostics; }
    catch (error) { automaticFeed.error=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]'); }
  }
  const recovered = await recoverMatchedFixtureStatistics(env,base,payloads,{ ...options,requireBet365Match:automaticFeed.attempted });
  const recoveredBase = { ...base,events:recovered.events };
  const verifiedEvents = recovered.events.map(event => ({ ...event,radar: verifyRadarCandidates(event.radar || {}, payloadForFixture(payloads, event.fixtureId), nowMs) }));
  const registryBootstrap = await bootstrapLiveRegistrySnapshot(verifiedEvents.filter(event => Object.keys(payloadForFixture(payloads,event.fixtureId)).length > 0),env,{ nowMs });
  const library = await attachLibraryEvidence(verifiedEvents,env);
  const events = library.events;
  const candidates = events.filter(event => event?.radar?.allowed && Array.isArray(event?.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length > 0);
  const verifiedCandidates = candidates.filter(event => event?.radar?.marketCoverage?.completeForPick === true);
  return { ...recoveredBase,mode:'api-football-live-radar-bet365-verified-v4',events,candidates,verifiedCandidates,actionableEvents:candidates.length,picksReady:verifiedCandidates.length,marketCoverage:{ ...(base.marketCoverage || {}), ...aggregateCoverage(events) },libraryCoverage:library.metrics,registryBootstrap,apiFootballRetry,matchedStatisticsRecovery:recovered.diagnostics,bet365Verification:{ source:explicitPayloads?'request_payloads':'automatic_odds_api_io',automaticFeed,payloadFixturesReceived:Object.keys(payloads).length,candidateFixtures:candidates.length,verifiedFixtures:verifiedCandidates.length,allCandidateFixturesVerified:candidates.length>0&&verifiedCandidates.length===candidates.length,humanReviewRequired:true },safety:{ ...(base.safety || {}), publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true } };
}
export { statisticsRecoveryLimit, emptyStatisticsAttempts, recoverMatchedFixtureStatistics, attachLibraryEvidence, libraryCandidate, fixtureFromEvent };
export default { runVerifiedLiveRadarScan };