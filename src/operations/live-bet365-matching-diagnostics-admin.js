import { runVerifiedLiveRadarScan } from './live-radar-verified-scan.js';
import { verifiedLiveScanOptions } from './live-radar-verified-admin.js';
import { readPickLaneOperationalStatus } from './pick-lane-operational-status.js';

const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function list(value){ return Array.isArray(value) ? value : []; }
function object(value){ return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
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

export async function handleLiveBet365MatchingDiagnosticsAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='GET') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let rejectionReasons=[];
  try{
    const pickLaneStatus=await readPickLaneOperationalStatus(env);
    rejectionReasons=list(object(pickLaneStatus?.scheduler).rejectionReasons);
  }catch(_){}
  try{
    const result=await runVerifiedLiveRadarScan(env,verifiedLiveScanOptions({}));
    const diagnostics=object(object(object(result?.bet365Verification).automaticFeed).diagnostics);
    return json({
      ok:true,
      at:new Date().toISOString(),
      matches:list(diagnostics.matches),
      queryTargets:list(diagnostics.queryTargetDetails),
      catalogEvents:list(diagnostics.catalogEventDetails),
      pipelineTrace:list(result?.bet365PipelineTrace),
      pipelineTraceSummary:object(result?.bet365PipelineTraceSummary),
      verificationTrace:verificationTraceEntries(result),
      scheduler:{ rejectionReasons },
      safety:fixedSafety
    });
  }catch(error){
    const detail=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    return json({ ok:false,error:'LIVE_BET365_MATCHING_DIAGNOSTICS_FAILED',detail,scheduler:{ rejectionReasons },safety:fixedSafety },424);
  }
}

export { verificationTraceEntries };
export default { handleLiveBet365MatchingDiagnosticsAdmin, verificationTraceEntries };
