const SCHEMA_VERSION='pick-status-observability-v1';
const COMMON_STAGES=['fixturesReceived','fixturesIdentityMatched','fixturesWithinWindow','marketsReceived','exactMarketsMatched','bet365Fresh','marketDepthEligible','historicalEvidenceComplete','sportingEvidenceComplete','marketEvidenceComplete','probabilitiesCalculated','valuePassed','committeeApproved','shadowLedgerPersisted','shadowPendingHumanReview','telegramDelivered','pendingHumanReview'];
const LIVE_STAGES=['fixturesReceived','fixturesIdentityMatched','fixturesWithinWindow','marketsReceived','exactMarketsMatched','bet365Fresh','marketDepthEligible','historicalEvidenceComplete','sportingEvidenceComplete','marketEvidenceComplete','currentStatisticsComplete','currentSignalsGenerated','probabilitiesCalculated','valuePassed','committeeApproved','shadowLedgerPersisted','shadowPendingHumanReview','telegramDelivered','pendingHumanReview'];

function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function list(value){return Array.isArray(value)?value:[];}
function text(value){return String(value??'').trim();}
function number(value,fallback=0){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function nullableNumber(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function zeroStages(stages){return Object.fromEntries(stages.map(stage=>[stage,0]));}
function unavailableStages(stages){return Object.fromEntries(stages.map(stage=>[stage,'NOT_EVALUATED']));}
function routeName(lane,selected,hasCandidate){if(!hasCandidate)return `${lane}_NO_CANDIDATE`;if(selected==='NORMAL'||selected==='BET365_INDEPENDENT')return `${lane}_${selected}`;return `${lane}_NO_LANE_APPLICABLE`;}
function providerStatus({provider,purpose,attempted=false,response='NOT_ATTEMPTED',requestCount=0,rateLimited=false,remaining=null,resetAt=null,cooldownRemainingSeconds=null,freshDataObtained=false,cacheUsed=false,cacheAgeSeconds=null}={}){return{provider,purpose,attempted:attempted===true,requestCount:Number.isFinite(Number(requestCount))?Number(requestCount):0,response,rateLimit:provider==='CACHE'?null:{limited:rateLimited===true,remaining:nullableNumber(remaining),resetAt:resetAt||null},cooldownRemainingSeconds:provider==='CACHE'?null:nullableNumber(cooldownRemainingSeconds),freshDataObtained:freshDataObtained===true,cacheUsed:cacheUsed===true,cacheAgeSeconds:nullableNumber(cacheAgeSeconds)};}
function inferStatusFromBlocker(blocker){const code=text(blocker);if(!code)return null;return /RATE_LIMIT|TIMEOUT|PROVIDER|AUTH|COOLDOWN|UNAVAILABLE|HTTP_429/i.test(code)?'PROVIDER_UNAVAILABLE':'EVALUATED_AND_FAILED';}
function laneCounts(raw={},lane='PREMATCH'){
  const live=lane==='LIVE';
  const stages=live?LIVE_STAGES:COMMON_STAGES;
  const funnel=zeroStages(stages);
  const fixtures=number(raw.fixturesReceived,number(raw.eventsReceived));
  funnel.fixturesReceived=fixtures;
  funnel.fixturesIdentityMatched=number(raw.fixturesIdentityMatched,live?number(raw.bet365MatchedFixtures,number(raw.eventsAnalyzed)):number(raw.eventsAnalyzed));
  funnel.fixturesWithinWindow=number(raw.fixturesWithinWindow,funnel.fixturesIdentityMatched);
  funnel.marketsReceived=number(raw.marketsReceived,number(raw.quotedMarkets));
  funnel.exactMarketsMatched=number(raw.exactMarketsMatched,number(raw.verifiedMarkets));
  funnel.bet365Fresh=number(raw.bet365Fresh,number(raw.verifiedCandidates));
  funnel.marketDepthEligible=number(raw.marketDepthEligible,number(raw.verifiedCandidates));
  funnel.historicalEvidenceComplete=number(raw.historicalEvidenceComplete,number(raw.committeeApproved));
  funnel.sportingEvidenceComplete=number(raw.sportingEvidenceComplete,number(raw.committeeApproved));
  funnel.marketEvidenceComplete=number(raw.marketEvidenceComplete,number(raw.committeeApproved));
  if(live){funnel.currentStatisticsComplete=number(raw.currentStatisticsComplete,number(raw.statisticsRecovered));funnel.currentSignalsGenerated=number(raw.currentSignalsGenerated,number(raw.marketSignals));}
  funnel.probabilitiesCalculated=number(raw.probabilitiesCalculated,number(raw.valuePassed));
  funnel.valuePassed=number(raw.valuePassed);
  funnel.committeeApproved=number(raw.committeeApproved);
  funnel.shadowLedgerPersisted=number(raw.shadowLedgerPersisted);
  funnel.shadowPendingHumanReview=number(raw.shadowPendingHumanReview,number(raw.reviewsRequested));
  funnel.telegramDelivered=number(raw.telegramDelivered,number(raw.verifiedReceipts));
  funnel.pendingHumanReview=number(raw.pendingHumanReview,number(raw.verifiedReceipts));
  return funnel;
}
function cycleBlockers(raw={},lane='PREMATCH'){
  const blockers=list(raw.providerErrors).map(item=>text(item?.error||item?.code||item)).filter(Boolean);
  const fixtures=number(raw.fixturesReceived,number(raw.eventsReceived));
  const nearest=text(raw.nearestBlocker);
  if(!blockers.length&&lane==='LIVE'&&fixtures===0){
    if(nearest&&inferStatusFromBlocker(nearest)==='PROVIDER_UNAVAILABLE')blockers.push(nearest);
    else blockers.push('NO_LIVE_FIXTURES');
  }else if(!blockers.length&&nearest&&fixtures===0)blockers.push(nearest);
  return [...new Set(blockers)].slice(0,12).map(code=>({stage:'fixturesReceived',code,detail:null,status:inferStatusFromBlocker(code)||'EVALUATED_AND_FAILED'}));
}
function mappedBlockerStage(blocker,stages=[]){
  const code=text(blocker).toUpperCase();
  if(!code)return null;
  const mapping=[
    [['FIXTURE','EVENT_NOT_ALLOWED','EVENT_ELIGIBILITY'],'fixturesIdentityMatched'],
    [['WINDOW'],'fixturesWithinWindow'],
    [['MARKET_IDENTITY'],'exactMarketsMatched'],
    [['BET365'],'bet365Fresh'],
    [['CONSENSUS','INDEPENDENT_MODEL','INSUFFICIENT_BOOKMAKERS'],'marketDepthEligible'],
    [['HISTORICAL'],'historicalEvidenceComplete'],
    [['SPORTING','TEAM_NEWS'],'sportingEvidenceComplete'],
    [['MARKET_EVIDENCE'],'marketEvidenceComplete'],
    [['STAT'],'currentStatisticsComplete'],
    [['SIGNAL'],'currentSignalsGenerated'],
    [['EXPECTED_VALUE','NON_POSITIVE_EDGE','EDGE_NOT_POSITIVE','VALUE'],'valuePassed'],
    [['COMMITTEE'],'committeeApproved'],
    [['SHADOW_LEDGER'],'shadowLedgerPersisted'],
    [['TELEGRAM'],'telegramDelivered']
  ];
  for(const [needles,stage] of mapping){if(stages.includes(stage)&&needles.some(needle=>code.includes(needle)))return stage;}
  return null;
}
function candidateBlockerCounts(raw={},stages=[]){
  const counts=zeroStages(stages);
  const total=number(raw.fixturesReceived,number(raw.eventsReceived));
  if(total<=0)return counts;
  const stage=mappedBlockerStage(raw.nearestBlocker,stages);
  if(stage&&counts[stage]!==undefined)counts[stage]=1;
  return counts;
}
function furthestCandidate(raw={},funnel={},stages=[]){
  if(number(funnel.fixturesReceived)<=0)return null;
  let lastPassed=null;
  for(const stage of stages){if(number(funnel[stage])>0)lastPassed=stage;else break;}
  const nextIndex=lastPassed===null?0:stages.indexOf(lastPassed)+1;
  const lane=text(raw.selectedLane||raw.lane);
  return{stableFixtureRef:null,stageReached:lastPassed,nextRequiredStage:stages[nextIndex]||null,lane:['NORMAL','BET365_INDEPENDENT'].includes(lane)?lane:null,marketIdentity:null,evidenceCompleteness:{historical:number(funnel.historicalEvidenceComplete)>0?'COMPLETE':'NOT_EVALUATED',sporting:number(funnel.sportingEvidenceComplete)>0?'COMPLETE':'NOT_EVALUATED',market:number(funnel.marketEvidenceComplete)>0?'COMPLETE':'NOT_EVALUATED'},currentStatisticsComplete:stages.includes('currentStatisticsComplete')?(number(funnel.currentStatisticsComplete)>0?'COMPLETE':'NOT_EVALUATED'):undefined,currentSignalsGenerated:stages.includes('currentSignalsGenerated')?(number(funnel.currentSignalsGenerated)>0?'COMPLETE':'NOT_EVALUATED'):undefined,value:{calculated:Number.isFinite(Number(raw.edge))&&Number.isFinite(Number(raw.fairPrice)),edge:nullableNumber(raw.edge),fairPrice:nullableNumber(raw.fairPrice)}};
}
function nearestBlocker(raw={},lane='PREMATCH',candidate=null,cycles=[]){
  if(!candidate){const blocker=cycles[0]||null;return{route:`${lane}_NO_CANDIDATE`,stage:blocker?.stage||'fixturesReceived',status:blocker?.status||null,blockerCode:blocker?.code||null,blockerDetail:blocker?.detail||null};}
  const code=text(raw.nearestBlocker)||null;
  const stages=lane==='LIVE'?LIVE_STAGES:COMMON_STAGES;
  const mappedStage=mappedBlockerStage(code,stages);
  return{route:routeName(lane,candidate.lane,true),stage:mappedStage||candidate.nextRequiredStage,status:inferStatusFromBlocker(code),blockerCode:code,blockerDetail:null};
}
function downstream(candidate,stages){if(!candidate)return stages.slice();const index=candidate.stageReached?stages.indexOf(candidate.stageReached):-1;return stages.slice(index+1);}
function schedulerEntry(raw={},fallbackRoute){return{lastRun:raw.lastRun||raw.lastRunAt||raw.at||null,nextRun:raw.nextRun||raw.nextRunAt||null,routeExecuted:text(raw.routeExecuted||raw.cron)||fallbackRoute,conclusion:text(raw.conclusion)||(raw.skipped===true?'SKIPPED':raw.ok===false?'FAILED':'COMPLETED')};}
function providerEntries(status={}){
  const live=object(status.pickLanes?.live),prematch=object(status.pickLanes?.prematch),prematchRecovery=object(prematch.bet365ReferenceRecovery),prematchSelectedProvider=text(status.scheduler?.selectedProvider).toLowerCase(),prematchApiFootballAttempted=prematch.attempted===true&&prematchSelectedProvider==='api-football',prematchTheOddsApiAttempted=prematch.attempted===true&&prematchSelectedProvider==='the-odds-api',liveNearest=text(live.nearestBlocker).toUpperCase(),liveProviderErrors=list(live.providerErrors).map(item=>text(item?.error||item?.code||item).toUpperCase()).filter(Boolean),apiFootballRateLimited=liveNearest.includes('API_FOOTBALL_RATE_LIMIT')||liveProviderErrors.some(code=>code.includes('API_FOOTBALL_RATE_LIMIT')),apiFootballAttempted=live.attempted===true||prematchApiFootballAttempted,oddsApiIoRateLimited=liveNearest.includes('ODDS_API_IO_RATE_LIMIT')||liveProviderErrors.some(code=>code.includes('ODDS_API_IO_RATE_LIMIT')),prematchOddsApiIoAttempted=prematch.oddsApiIoAttempted===true||prematchRecovery.requested===true||prematchRecovery.rateLimited===true||number(prematchRecovery.joined)>0,oddsApiIoAttempted=number(live.bet365QueryTargets)>0||prematchOddsApiIoAttempted,cacheAttempted=live.attempted===true&&oddsApiIoRateLimited,cacheMiss=cacheAttempted&&number(live.bet365CatalogEvents)===0&&number(live.bet365PayloadFixtures)===0;return[
  providerStatus({provider:'THE_ODDS_API',purpose:'PREMATCH_PRIMARY_CATALOG_AND_ODDS_INCLUDING_BET365',attempted:prematchTheOddsApiAttempted,response:prematchTheOddsApiAttempted&&text(prematch.providerError)?'ERROR':prematchTheOddsApiAttempted?'OK':'NOT_ATTEMPTED',freshDataObtained:prematchTheOddsApiAttempted&&number(prematch.eventsReceived,number(prematch.fixturesReceived))>0}),
  providerStatus({provider:'API_FOOTBALL',purpose:'PREMATCH_SECONDARY_WHEN_CONFIGURED; LIVE_PRIMARY_FIXTURES_AND_STATS',attempted:apiFootballAttempted,response:apiFootballRateLimited?'RATE_LIMITED':prematchApiFootballAttempted&&text(prematch.providerError)?'ERROR':apiFootballAttempted?'OK':'NOT_ATTEMPTED',rateLimited:apiFootballRateLimited,freshDataObtained:number(live.fixturesReceived)>0||(prematchApiFootballAttempted&&number(prematch.eventsReceived,number(prematch.fixturesReceived))>0)}),
  providerStatus({provider:'ODDS_API_IO',purpose:'EXACT_MARKET_DEPTH_RECOVERY',attempted:oddsApiIoAttempted,response:oddsApiIoRateLimited?'RATE_LIMITED':oddsApiIoAttempted?'OK':'NOT_ATTEMPTED',rateLimited:oddsApiIoRateLimited,freshDataObtained:number(live.bet365PayloadFixtures)>0||number(prematchRecovery.joined)>0}),
  providerStatus({provider:'CACHE',purpose:'REUSE_PREVIOUSLY_ACQUIRED_DATA_WITHIN_GOVERNED_WINDOW',attempted:cacheAttempted,response:cacheAttempted?(cacheMiss?'MISS':'ATTEMPTED'):'NOT_ATTEMPTED',requestCount:0,freshDataObtained:false,cacheUsed:false,cacheAgeSeconds:null})
];}

export function buildPickStatusObservability(status={},env={}){
  const pickLanes=object(status.pickLanes),prematchRaw=object(pickLanes.prematch),liveRaw=object(pickLanes.live),prematchFunnel=laneCounts(prematchRaw,'PREMATCH'),liveFunnel=laneCounts(liveRaw,'LIVE'),prematchCycles=cycleBlockers(prematchRaw,'PREMATCH'),liveCycles=cycleBlockers(liveRaw,'LIVE'),prematchCandidate=furthestCandidate(prematchRaw,prematchFunnel,COMMON_STAGES),liveCandidate=furthestCandidate(liveRaw,liveFunnel,LIVE_STAGES);
  return{schemaVersion:SCHEMA_VERSION,evidenceAvailable:true,observedAt:new Date().toISOString(),runtimeVersion:text(status.version||env.BETPRO_RUNTIME_BUILD)||null,deploymentSha:text(env.BETPRO_DEPLOYMENT_SHA||env.CF_VERSION_METADATA?.id)||null,schedulers:{prematch:schedulerEntry(object(status.scheduler?.prematch),'prematch-governed-cycle'),live:schedulerEntry(object(status.scheduler?.live),'live-governed-cycle')},providers:providerEntries(status),cycleBlockers:{prematch:prematchCycles,live:liveCycles},funnel:{prematch:prematchFunnel,live:liveFunnel},furthestCandidate:{prematch:prematchCandidate,live:liveCandidate},candidateBlockerCounts:{prematch:candidateBlockerCounts(prematchRaw,COMMON_STAGES),live:candidateBlockerCounts(liveRaw,LIVE_STAGES)},nearestBlocker:{prematch:nearestBlocker(prematchRaw,'PREMATCH',prematchCandidate,prematchCycles),live:nearestBlocker(liveRaw,'LIVE',liveCandidate,liveCycles)},downstreamNotEvaluated:{prematch:downstream(prematchCandidate,COMMON_STAGES),live:downstream(liveCandidate,LIVE_STAGES)},privacy:{stableFixtureRefsExposed:false,teamNamesExposed:false,playerNamesExposed:false,telegramReceiptIdsExposed:false}};
}

export{SCHEMA_VERSION,COMMON_STAGES,LIVE_STAGES,zeroStages,inferStatusFromBlocker,laneCounts,cycleBlockers,mappedBlockerStage,candidateBlockerCounts,furthestCandidate,nearestBlocker,downstream};