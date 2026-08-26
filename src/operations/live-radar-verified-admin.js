import { runVerifiedLiveRadarScan } from './live-radar-verified-scan.js';

const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };
const API_FOOTBALL_RATE_LIMIT_RETRY_DELAY_MS = 95_000;
const LIVE_BET365_STATS_RECOVERY_LIMIT = 2;
const DEFAULT_LIVE_EMPTY_STATS_ATTEMPTS_PER_FIXTURE = 1;
const MAX_LIVE_EMPTY_STATS_ATTEMPTS_PER_FIXTURE = 2;
const VERIFIED_LIVE_RUNTIME_REVISION = '2026-08-26-live-admin-empty-stats-env-v7';

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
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
  return { dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true };
}
function numeric(value){ const parsed=Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function configuredEmptyStatisticsAttempts(env={}){
  const configured=Number(env.BETPRO_LIVE_EMPTY_STATS_ATTEMPTS);
  return Math.max(
    1,
    Math.min(
      MAX_LIVE_EMPTY_STATS_ATTEMPTS_PER_FIXTURE,
      Number.isFinite(configured) ? Math.floor(configured) : DEFAULT_LIVE_EMPTY_STATS_ATTEMPTS_PER_FIXTURE
    )
  );
}

// Provider quote ingestion and verified market signals are intentionally different stages.
// Production can have fresh Bet365 quote rows but zero signals when LIVE sporting evidence is
// missing. Expose both stages separately so watchers do not misdiagnose that state as a quote miss.
export function verifiedLiveDiagnostics(result={}){
  const automatic=result?.bet365Verification?.automaticFeed?.diagnostics||{};
  const recovery=result?.matchedStatisticsRecovery||{};
  const failed=Array.isArray(recovery?.failed)?recovery.failed:[];
  const statisticsEmpty=failed.some(item=>text(item?.error)==='LIVE_STATS_EMPTY');
  const statisticsMissing=statisticsEmpty || (Array.isArray(result?.events) && result.events.some(event=>text(event?.statisticsError).length>0));
  const providerQuoteCount=Math.max(
    numeric(automatic?.bookmakerQuoteCount),
    numeric(automatic?.bet365QuoteCount),
    numeric(automatic?.quoteCount),
    numeric(automatic?.lineCount)
  );
  const signalsGenerated=numeric(result?.marketCoverage?.signalsGenerated);
  const quotedMarkets=numeric(result?.marketCoverage?.quotedMarkets);
  const payloadFixturesReceived=numeric(result?.bet365Verification?.payloadFixturesReceived);
  let nearestBlocker=result?.marketCoverage?.blocker||null;
  if(providerQuoteCount>0 && signalsGenerated===0 && statisticsMissing) nearestBlocker='LIVE_STATS_MISSING';
  else if(providerQuoteCount>0 && signalsGenerated===0) nearestBlocker='LIVE_MARKET_SIGNAL_REQUIRED';
  return {
    providerQuoteCount,
    bet365QuoteCount:numeric(automatic?.bet365QuoteCount),
    payloadFixturesReceived,
    signalsGenerated,
    quotedMarkets,
    statisticsRecoveryAttempted:recovery?.attempted===true,
    statisticsTargetedFixtures:Array.isArray(recovery?.targetedFixtureIds)?recovery.targetedFixtureIds.length:0,
    statisticsRecoveredFixtures:Array.isArray(recovery?.recoveredFixtureIds)?recovery.recoveredFixtureIds.length:0,
    statisticsEmpty,
    nearestBlocker
  };
}

export function verifiedLiveScanOptions(body={},env={}){
  return {
    limit:body?.limit,
    nowMs:Number.isFinite(body?.nowMs)?body.nowMs:undefined,
    rateLimitRetryDelayMs:API_FOOTBALL_RATE_LIMIT_RETRY_DELAY_MS,
    matchedStatisticsRetryDelayMs:API_FOOTBALL_RATE_LIMIT_RETRY_DELAY_MS,
    statisticsRecoveryLimit:LIVE_BET365_STATS_RECOVERY_LIMIT,
    emptyStatisticsAttempts:configuredEmptyStatisticsAttempts(env)
  };
}

export async function handleVerifiedLiveRadarAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let body={};
  try{ body=await request.json(); }catch(_){ return json({ ok:false,error:'invalid_json',safety:fixedSafety },400); }
  const hasPayloads=Object.prototype.hasOwnProperty.call(body,'bet365Payloads');
  const bet365Payloads=body?.bet365Payloads;
  if(hasPayloads && (!bet365Payloads || typeof bet365Payloads!=='object' || Array.isArray(bet365Payloads))){
    return json({ ok:false,error:'invalid_bet365_payloads',safety:fixedSafety },400);
  }
  try{
    const options=verifiedLiveScanOptions(body,env);
    if(hasPayloads) options.bet365Payloads=bet365Payloads;
    const result=await runVerifiedLiveRadarScan(env,options);
    const runtimeConfig={
      revision:VERIFIED_LIVE_RUNTIME_REVISION,
      apiFootballRateLimitRetryDelayMs:API_FOOTBALL_RATE_LIMIT_RETRY_DELAY_MS,
      statisticsRecoveryLimit:LIVE_BET365_STATS_RECOVERY_LIMIT,
      emptyStatisticsAttemptsPerFixture:options.emptyStatisticsAttempts
    };
    return json({ ...result,runtimeConfig,liveDiagnostics:verifiedLiveDiagnostics(result) },result?.ok?200:424);
  }catch(error){
    const detail=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    return json({ ok:false,error:'VERIFIED_LIVE_RADAR_SCAN_FAILED',detail,safety:fixedSafety },424);
  }
}

export default { handleVerifiedLiveRadarAdmin,verifiedLiveScanOptions,verifiedLiveDiagnostics };
