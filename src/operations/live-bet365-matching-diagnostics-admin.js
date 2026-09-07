import { readVerifiedScanSnapshot } from './live-radar-verified-scan.js';
import { readPickLaneOperationalStatus } from './pick-lane-operational-status.js';

const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function list(value){ return Array.isArray(value) ? value : []; }
function object(value){ return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:0; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status,headers:JSON_HEADERS }); }
function tokenFrom(request){
  const bearer=text(request.headers.get('authorization'));
  return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token'));
}
function sameText(left,right){
  const a=text(left),b=text(right);
  if(!a||!b||a.length!==b.length) return false;
  let mismatch=0;
  for(let index=0;index<a.length;index++) mismatch|=a.charCodeAt(index)^b.charCodeAt(index);
  return mismatch===0;
}
function safety(){
  return { dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true,teamNamesExposed:true,oddsExposed:false,scopeAdminOnly:true };
}
function operationalLiveSummary(status={}){
  const live=object(status?.live);
  return {
    lastRealRunAt:text(live.lastRealRunAt)||text(status?.lastRealLiveRunAt)||null,
    fixturesReceived:number(live.fixturesReceived),
    eventsAnalyzed:number(live.eventsAnalyzed),
    catalogEvents:number(live.bet365CatalogEvents),
    queryTargets:number(live.bet365QueryTargets),
    matchedFixtures:number(live.bet365MatchedFixtures),
    payloadFixtures:number(live.bet365PayloadFixtures),
    statisticsRecovered:number(live.statisticsRecovered),
    marketSignals:number(live.marketSignals),
    quotedMarkets:number(live.quotedMarkets),
    verifiedMarkets:number(live.verifiedMarkets),
    blockers:list(live.blockers).map(text).filter(Boolean),
    nearestBlocker:text(live.nearestBlocker)||null
  };
}
function statisticsRecoverySummary(result={}){
  const recovery=object(result?.matchedStatisticsRecovery);
  const reasons=object(recovery.eligibilityReasons);
  return {
    attempted:recovery.attempted===true,
    eventsReceived:number(recovery.eventsReceived),
    payloadEntries:number(recovery.payloadEntries),
    payloadEntriesMatchingEventFixtureIds:number(recovery.payloadEntriesMatchingEventFixtureIds),
    needsStatisticsRecovery:number(recovery.needsStatisticsRecovery),
    eligibleFixtures:number(recovery.eligibleFixtures),
    targetedFixtureIds:list(recovery.targetedFixtureIds),
    recoveredFixtureIds:list(recovery.recoveredFixtureIds),
    stoppedAfterRateLimit:recovery.stoppedAfterRateLimit===true,
    failed:list(recovery.failed).map(item=>({ fixtureId:item?.fixtureId??null,stage:text(item?.stage)||null,attempt:number(item?.attempt),error:text(item?.error)||null })),
    eligibilityReasons:{
      NO_PAYLOAD_ENTRY:number(reasons.NO_PAYLOAD_ENTRY),
      STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING:number(reasons.STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING),
      ELIGIBLE:number(reasons.ELIGIBLE)
    }
  };
}
// Redacted read-only trace: counts and canonical market/selection/line/period identifiers only,
// derived entirely from data this same scan already computed in memory (no new provider call, no
// raw odds values, no API keys, no chat IDs). Explains LIVE_MARKET_QUOTES_REQUIRED vs
// LIVE_MARKET_SIGNAL_REQUIRED with evidence instead of inference.
function verificationTraceEntries(result={}){
  const events=list(result?.events);
  const pipelineByFixture=new Map(list(result?.bet365PipelineTrace).map(entry=>[String(entry.fixtureId),entry]));
  return events
    .filter(event=>object(object(event).radar).bet365SignalDiagnostics)
    .map(event=>{
      const fixtureId=String(event.fixtureId);
      const pipelineEntry=pipelineByFixture.get(fixtureId)||{};
      const diagnostics=object(event.radar).bet365SignalDiagnostics||{};
      return {
        fixtureId,
        eventId:pipelineEntry.eventId||null,
        stageReached:pipelineEntry.lostAt||'fully_matched',
        recommendedMarketsCount:diagnostics.recommendedMarketsCount??0,
        expandedCandidatesCount:diagnostics.expandedCandidatesCount??0,
        totalNormalizedQuotes:diagnostics.totalNormalizedQuotes??0,
        totalBet365Quotes:diagnostics.totalBet365Quotes??0,
        rawPayload:diagnostics.rawPayload||null,
        candidateFilters:diagnostics.candidateFilters||[],
        finalBlocker:diagnostics.finalBlocker??null
      };
    });
}

// Genuinely read-only: serves the last real, persisted verified-scan snapshot instead of
// triggering a fresh one. This endpoint used to call runVerifiedLiveRadarScan directly, which
// unconditionally attempts real API-Football statistics-recovery calls on every invocation --
// real evidence showed it being polled 4x/hour (production-verified-live-pick-watch.yml's
// schedule) plus on every push touching src/runtime/**|src/operations/**, silently competing
// with the PREMATCH/third-bookmaker recovery path for the same shared per-minute budget despite
// that workflow's own comment promising it reads status "without triggering providers".
export async function handleLiveBet365MatchingDiagnosticsAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='GET') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let rejectionReasons=[];
  let pickLaneStatus=null;
  try{
    pickLaneStatus=await readPickLaneOperationalStatus(env);
    rejectionReasons=list(object(pickLaneStatus?.scheduler).rejectionReasons);
  }catch(_){}
  const snapshot=await readVerifiedScanSnapshot(env);
  const result=snapshot?.result||null;
  const diagnostics=object(object(object(result?.bet365Verification).automaticFeed).diagnostics);
  const operationalLive=operationalLiveSummary(pickLaneStatus||{});
  return json({
    ok:true,
    at:new Date().toISOString(),
    snapshotAvailable:Boolean(snapshot),
    snapshotAgeSeconds:snapshot?Math.round(Math.max(0,Date.now()-snapshot.savedAt)/1000):null,
    snapshotMissingReason:snapshot?null:'VERIFIED_SCAN_SNAPSHOT_UNAVAILABLE',
    operationalLive,
    preAutomaticFeedStatisticsRecovery:statisticsRecoverySummary({ matchedStatisticsRecovery:result?.preAutomaticFeedStatisticsRecovery }),
    statisticsRecovery:statisticsRecoverySummary(result||{}),
    matches:list(diagnostics.matches),
    queryTargets:list(diagnostics.queryTargetDetails),
    catalogEvents:list(diagnostics.catalogEventDetails),
    pipelineTrace:list(result?.bet365PipelineTrace),
    pipelineTraceSummary:object(result?.bet365PipelineTraceSummary),
    verificationTrace:verificationTraceEntries(result||{}),
    scheduler:{ rejectionReasons },
    safety:fixedSafety
  });
}

export { verificationTraceEntries, operationalLiveSummary, statisticsRecoverySummary };
export default { handleLiveBet365MatchingDiagnosticsAdmin, verificationTraceEntries, operationalLiveSummary, statisticsRecoverySummary };