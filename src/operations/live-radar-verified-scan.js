import radarAdmin from './live-radar-admin.js';
import verifier from '../intelligence/live-radar-bet365-verifier.js';

const { runLiveRadarScan } = radarAdmin;
const { verifyRadarCandidates } = verifier;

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
  const base = await runLiveRadarScan(env, options);
  if (!base?.ok) return base;
  const payloads = options.bet365Payloads && typeof options.bet365Payloads === 'object' ? options.bet365Payloads : {};
  const events = (Array.isArray(base.events) ? base.events : []).map(event => ({
    ...event,
    radar: verifyRadarCandidates(event.radar || {}, payloadForFixture(payloads, event.fixtureId), nowMs)
  }));
  const candidates = events.filter(event => event?.radar?.allowed && Array.isArray(event?.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length > 0);
  const verifiedCandidates = candidates.filter(event => event?.radar?.marketCoverage?.completeForPick === true);
  return {
    ...base,
    mode:'api-football-live-radar-bet365-verified-v1',
    events,
    candidates,
    verifiedCandidates,
    actionableEvents:candidates.length,
    picksReady:verifiedCandidates.length,
    marketCoverage:{ ...(base.marketCoverage || {}), ...aggregateCoverage(events) },
    bet365Verification:{ payloadFixturesReceived:Object.keys(payloads).length, candidateFixtures:candidates.length, verifiedFixtures:verifiedCandidates.length, allCandidateFixturesVerified:candidates.length>0&&verifiedCandidates.length===candidates.length, humanReviewRequired:true },
    safety:{ ...(base.safety || {}), publish:false, telegram:false, x:false, betting:false, payments:false, externalEffectsExecuted:false, humanReviewRequired:true }
  };
}

export default { runVerifiedLiveRadarScan };
