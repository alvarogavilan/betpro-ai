const LAST_KEY='prematch:forensic:last:v1';
const INDEX_KEY='prematch:forensic:index:v1';
const RUN_KEY_PREFIX='prematch:forensic:run:v1:';
const TTL_SECONDS=60*60*24*90;
const INDEX_LIMIT=120;

function text(value){return String(value??'').trim();}
function numberOrNull(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function unique(values=[]){return[...new Set(values.filter(Boolean).map(String))];}
function safeJson(raw,fallback=null){try{return JSON.parse(raw);}catch{return fallback;}}
function keyPart(value){return encodeURIComponent(text(value)||'unknown');}
function evidence(item={}){
  return{
    historical:item.historicalEvidence??item.evidence?.historical??item.sportingEvidence?.historical??null,
    sporting:item.sportingEvidence??item.evidence?.sporting??item.intelligenceEvidence??null,
    market:item.marketEvidence??item.evidence?.market??item.consensusTrace??null,
    news:item.newsEvidence??item.currentTeamNews??item.evidence?.news??null
  };
}
function canonicalRow(item={},origin='blocked'){
  const odd=numberOrNull(item.odd??item.entryOdd??item.currentOdd??item.odds?.price);
  const modelProbabilityPct=numberOrNull(item.modelProbabilityPct??item.model?.probabilityPct??item.probabilityPct);
  const breakEvenPct=odd&&odd>0?Math.round((100/odd)*10000)/10000:null;
  const expectedEdge=numberOrNull(item.expectedEdge??item.edge??item.expectedEdgePct);
  const expectedValue=numberOrNull(item.expectedValue??item.ev??item.expectedValuePct);
  const blockedReasons=unique([...(Array.isArray(item.blockedReasons)?item.blockedReasons:[]),...(Array.isArray(item.reasonCodes)?item.reasonCodes:[]),item.blockedReason,item.reason]);
  return{
    origin,
    opportunityId:item.opportunityId??item.id??null,
    eventId:item.eventId??item.fixture?.id??null,
    competition:item.competition??item.league??item.fixture?.competition??item.leagueName??null,
    homeTeam:item.homeTeam??item.fixture?.home??null,
    awayTeam:item.awayTeam??item.fixture?.away??null,
    kickoff:item.kickoff??item.startTime??item.startsAt??item.fixture?.kickoff??null,
    market:item.market?.name??item.market??item.family??null,
    family:item.family??item.market?.family??null,
    selection:item.market?.selection??item.selection??null,
    line:numberOrNull(item.line??item.market?.line),
    period:item.period??item.market?.period??'full_match',
    bookmaker:item.bookmaker??item.provider??item.odds?.referenceBookmaker??null,
    bet365Odd:odd,
    bet365BreakEvenProbabilityPct:breakEvenPct,
    modelProbabilityPct,
    fairOdd:numberOrNull(item.fairOdd??item.model?.fairOdd),
    expectedEdge,
    expectedValue,
    confidence:numberOrNull(item.confidence),
    dataQuality:numberOrNull(item.dataQuality),
    risk:numberOrNull(item.risk),
    historicalSampleSize:numberOrNull(item.historicalSampleSize??item.sampleSize??item.model?.sampleSize??item.metrics?.sampleSize),
    modelState:item.modelState??item.model?.state??item.metricsSource?.mode??item.consensusTrace?.model??null,
    metricsSource:item.metricsSource??null,
    blockedReasons,
    consensusTrace:item.consensusTrace??null,
    availableOdds:Array.isArray(item.availableOdds)?item.availableOdds:null,
    bet365Reference:item.bet365Reference??null,
    evidence:evidence(item),
    raw:item
  };
}
function buildLedger(pipeline={},meta={}){
  const blocked=Array.isArray(pipeline.blocked)?pipeline.blocked.map(item=>canonicalRow(item,'blocked')):[];
  const preCoverageBlocked=Array.isArray(pipeline.preCoverageBlocked)?pipeline.preCoverageBlocked.map(item=>canonicalRow(item,'preCoverageBlocked')):[];
  const picks=Array.isArray(pipeline.picks)?pipeline.picks.map(item=>canonicalRow(item,'pick')):[];
  const runAt=pipeline.completedAt||pipeline.fetchedAt||meta.finishedAt||new Date().toISOString();
  return{
    version:'prematch-forensic-ledger-v1',
    runAt,
    capturedAt:new Date().toISOString(),
    schedulerRunId:meta.runId||null,
    source:pipeline.source||meta.source||null,
    requestedProvider:pipeline.requestedProvider||null,
    selectedProvider:pipeline.selectedProvider||null,
    eventsReceived:numberOrNull(pipeline.eventsReceived),
    opportunitiesAccepted:numberOrNull(pipeline.opportunitiesAccepted),
    opportunitiesRejected:numberOrNull(pipeline.opportunitiesRejected),
    bestPick:pipeline.bestPick??null,
    blocked,
    preCoverageBlocked,
    picks,
    blockers:Array.isArray(pipeline.blockers)?pipeline.blockers:[],
    rejectionReasons:pipeline.rejectionReasons??null,
    marketFamilySurvival:pipeline.marketFamilySurvival??null,
    expectedValueDecomposition:pipeline.expectedValueDecomposition??null,
    metrics:pipeline.metrics??null,
    freshness:pipeline.freshness??null,
    stageDurationsMs:pipeline.stageDurationsMs??null,
    safety:pipeline.safety??null,
    externalEffects:pipeline.externalEffects??null
  };
}
async function persistPrematchForensicLedger(env={},pipeline={},meta={}){
  const store=env?.LIVE_KV||env?.BETPRO_MEMORY;
  if(!store?.put)return{ok:false,persisted:false,error:'KV_UNAVAILABLE'};
  const ledger=buildLedger(pipeline,meta),runKey=`${RUN_KEY_PREFIX}${keyPart(ledger.runAt)}`;
  try{
    await store.put(runKey,JSON.stringify(ledger),{expirationTtl:TTL_SECONDS});
    await store.put(LAST_KEY,JSON.stringify({...ledger,runKey}),{expirationTtl:TTL_SECONDS});
    let index=[];
    if(store.get)index=safeJson(await store.get(INDEX_KEY),[])||[];
    index=[{runAt:ledger.runAt,runKey,schedulerRunId:ledger.schedulerRunId,eventsReceived:ledger.eventsReceived,opportunitiesAccepted:ledger.opportunitiesAccepted,blockedCount:ledger.blocked.length},...index.filter(row=>row?.runKey!==runKey)].slice(0,INDEX_LIMIT);
    await store.put(INDEX_KEY,JSON.stringify(index),{expirationTtl:TTL_SECONDS});
    return{ok:true,persisted:true,runKey,blockedCount:ledger.blocked.length};
  }catch(error){return{ok:false,persisted:false,error:text(error?.message||error)};}
}

module.exports={LAST_KEY,INDEX_KEY,RUN_KEY_PREFIX,TTL_SECONDS,INDEX_LIMIT,canonicalRow,buildLedger,persistPrematchForensicLedger};
