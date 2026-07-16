import { runLiveRadarScan } from './live-radar-admin.js';
import verifier from '../intelligence/live-radar-bet365-verifier.js';
import liveAdapter from '../ingestion/odds-api-io-bet365-live-adapter.js';

const { verifyRadarCandidates } = verifier;
const { fetchBet365LivePayloads } = liveAdapter;

const DEFAULT_RATE_LIMIT_RETRY_DELAY_MS = 65_000;
const MAX_RATE_LIMIT_RETRY_DELAY_MS = 70_000;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function apiFootballRateLimitErrors(result = {}) {
  return Array.isArray(result?.providerErrors)
    ? result.providerErrors.filter(item => item?.error === 'API_FOOTBALL_RATE_LIMITED')
    : [];
}

function rateLimitRetryDelayMs(result = {}, options = {}) {
  if (Number.isFinite(options.rateLimitRetryDelayMs)) {
    return Math.max(0, Math.min(MAX_RATE_LIMIT_RETRY_DELAY_MS, Math.floor(options.rateLimitRetryDelayMs)));
  }
  const retryAfterSeconds = apiFootballRateLimitErrors(result)
    .map(item => Number(item?.quota?.retryAfter))
    .find(value => Number.isFinite(value) && value >= 0);
  if (Number.isFinite(retryAfterSeconds)) {
    return Math.min(MAX_RATE_LIMIT_RETRY_DELAY_MS, (retryAfterSeconds + 1) * 1_000);
  }
  return DEFAULT_RATE_LIMIT_RETRY_DELAY_MS;
}

function payloadForFixture(payloads = {}, fixtureId) {
  if (!payloads || typeof payloads !== 'object') return {};
  return payloads[String(fixtureId)] || payloads[fixtureId] || {};
}

function aggregateCoverage(events = []) {
  const quoted = new Set();
  const verified = new Set();
  let signalsGenerated = 0;
  let picksReady = 0;
  for (const event of events) {
    const radar = event?.radar || {};
    const candidates = Array.isArray(radar.recommendedMarkets) ? radar.recommendedMarkets : [];
    signalsGenerated += candidates.length;
    for (const market of radar?.marketCoverage?.quoted || []) quoted.add(market);
    for (const market of radar?.marketCoverage?.bet365Verified || []) verified.add(market);
    if (radar?.marketCoverage?.completeForPick && candidates.length > 0) picksReady += 1;
  }
  return { quotedMarkets:quoted.size, bet365VerifiedMarkets:verified.size, signalsGenerated, picksReady, blocker:picksReady>0?null:'LIVE_MARKET_QUOTES_REQUIRED' };
}

export async function runVerifiedLiveRadarScan(env = {}, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  let base = await runLiveRadarScan(env, options);
  let apiFootballRetry = { attempted:false,delayMs:0,recovered:false };
  const rateLimitErrors = apiFootballRateLimitErrors(base);

  if (base?.ok && rateLimitErrors.length > 0 && Number(base?.actionableEvents || 0) === 0) {
    const delayMs = rateLimitRetryDelayMs(base, options);
    apiFootballRetry = { attempted:true,delayMs,recovered:false };
    await sleep(delayMs);
    const retried = await runLiveRadarScan(env, options);
    if (retried?.ok) {
      base = retried;
      apiFootballRetry.recovered = apiFootballRateLimitErrors(retried).length === 0
        && Number(retried?.eventsAnalyzed || 0) > 0;
    }
  }

  if (!base?.ok) return base;
  const explicitPayloads = Object.prototype.hasOwnProperty.call(options,'bet365Payloads');
  let payloads = explicitPayloads && options.bet365Payloads && typeof options.bet365Payloads === 'object' ? options.bet365Payloads : {};
  let automaticFeed = { attempted:false,provider:'odds-api-io-bet365-live',diagnostics:null,error:null };
  if (!explicitPayloads && env?.BETPRO_ODDS_API_IO_KEY) {
    automaticFeed.attempted=true;
    try {
      const fetched=await fetchBet365LivePayloads(env,Array.isArray(base.events)?base.events:[],options.fetchImpl || fetch);
      payloads=fetched.payloads;
      automaticFeed.diagnostics=fetched.diagnostics;
    } catch (error) {
      automaticFeed.error=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    }
  }
  const events = (Array.isArray(base.events) ? base.events : []).map(event => ({
    ...event,
    radar: verifyRadarCandidates(event.radar || {}, payloadForFixture(payloads, event.fixtureId), nowMs)
  }));
  const candidates = events.filter(event => event?.radar?.allowed && Array.isArray(event?.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length > 0);
  const verifiedCandidates = candidates.filter(event => event?.radar?.marketCoverage?.completeForPick === true);
  return {
    ...base,
    mode:'api-football-live-radar-bet365-verified-v2',
    events,
    candidates,
    verifiedCandidates,
    actionableEvents:candidates.length,
    picksReady:verifiedCandidates.length,
    marketCoverage:{ ...(base.marketCoverage || {}), ...aggregateCoverage(events) },
    apiFootballRetry,
    bet365Verification:{ source:explicitPayloads?'request_payloads':'automatic_odds_api_io',automaticFeed,payloadFixturesReceived:Object.keys(payloads).length,candidateFixtures:candidates.length,verifiedFixtures:verifiedCandidates.length,allCandidateFixturesVerified:candidates.length>0&&verifiedCandidates.length===candidates.length,humanReviewRequired:true },
    safety:{ ...(base.safety || {}), publish:false, telegram:false, x:false, betting:false, payments:false, externalEffectsExecuted:false, humanReviewRequired:true }
  };
}

export default { runVerifiedLiveRadarScan };
