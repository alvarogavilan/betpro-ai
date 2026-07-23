import bet365Adapter from '../ingestion/odds-api-io-bet365-adapter.js';
import activeFootball from '../ingestion/the-odds-api-active-football.js';
import feedPipeline from '../ingestion/feed-pipeline.js';
import pickPipeline from '../orchestration/pick-pipeline-orchestrator.js';

const {
  fetchBet365PrematchEvents,
  fetchMultiEventConsensus,
  normalizeBet365Markets,
  normalizeAllGovernedMarkets,
  mergeConsensusOdds,
  governedConsensusMarket,
  completeBookmakersForMarket,
  consensusBookmakers,
  GOVERNED_PREMATCH_MARKETS
}=bet365Adapter;
const { fetchActiveTheOddsApiFootball, sameFixture }=activeFootball;
const {
  normalizeFeed,
  crossProviderCoverage,
  enrichWithIntelligence,
  governedConsensusCandidate
}=feedPipeline;
const { orchestratePickPipeline }=pickPipeline;

const VERSION='betpro-manual-prematch-market-audit-v41';
const STATE_KEY='operations:manual-prematch-market-audit:v41';
const FEED_CACHE_KEY='feed:ingestion:last-preview:v1';
const MAX_CATALOG_EVENTS=250;
const DEFAULT_BATCH_SIZE=8;
const MAX_BATCH_SIZE=10;
const STATE_TTL_SECONDS=60*60*24*2;
const PEER_RATE_LIMIT_RETRY_MS=15*60*1000;
const MAX_PREMATCH_HORIZON_MS=24*60*60*1000;
const MADRID_TIME_ZONE='Europe/Madrid';

function clean(value){return String(value??'').trim();}
function numeric(value,fallback){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function batchSize(env={}){return Math.max(1,Math.min(MAX_BATCH_SIZE,Math.floor(numeric(env.BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE,DEFAULT_BATCH_SIZE))));}
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function safeJson(value){try{return JSON.parse(value);}catch{return null;}}
function nowIso(nowMs=Date.now()){return new Date(nowMs).toISOString();}
function madridDateKey(value){
  const date=value instanceof Date?value:new Date(value);
  if(!Number.isFinite(date.getTime()))return null;
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:MADRID_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const map=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}
function compactCatalogEvent(event={}){
  return{ id:clean(event.id),sport:'football',competition:clean(event.competition),startsAt:event.startsAt,homeTeam:clean(event.homeTeam),awayTeam:clean(event.awayTeam),status:'scheduled',odds:Array.isArray(event.odds)?event.odds:[] };
}
function eventKey(event={}){return clean(event.id)||[clean(event.homeTeam),clean(event.awayTeam),clean(event.startsAt)].join('|');}
function dedupeEvents(events=[]){return[...new Map(events.map(event=>[eventKey(event),event]).filter(([key])=>key)).values()];}
function reasonCounts(failures=[]){return failures.reduce((acc,item)=>{const reason=clean(item?.reason)||'unknown';acc[reason]=(acc[reason]||0)+1;return acc;},{});}
function errorCounts(failures=[]){return failures.reduce((acc,item)=>{const reason=clean(item?.error)||'unknown';acc[reason]=(acc[reason]||0)+1;return acc;},{});}
function rateLimitedReason(value){const reason=clean(value).toLowerCase();return reason.includes('429')||reason.includes('rate_limit')||reason.includes('rate limited')||reason.includes('too many requests');}
function capabilityReason(value){const reason=clean(value).toLowerCase();return reason.includes('401')||reason.includes('403')||reason.includes('unauthorized')||reason.includes('forbidden')||reason.includes('api key');}
function rateLimitedBatchIndex(batch=[],failures=[],examined=0){
  const failedIds=new Set(failures.filter(item=>rateLimitedReason(item?.reason)).map(item=>clean(item?.eventId)).filter(Boolean));
  const exact=batch.findIndex(event=>failedIds.has(clean(event?.id)));
  if(exact>=0)return exact;
  return Math.max(0,Math.min(batch.length-1,Number(examined||1)-1));
}
function marketCoverage(events=[]){
  const byMarket=Object.fromEntries([...GOVERNED_PREMATCH_MARKETS].map(market=>[market,{events:0,quotes:0}]));
  for(const event of events){
    const seen=new Set();
    for(const quote of Array.isArray(event?.odds)?event.odds:[]){
      const market=clean(quote?.market);
      if(!byMarket[market])continue;
      byMarket[market].quotes++;
      seen.add(market);
    }
    for(const market of seen)byMarket[market].events++;
  }
  return byMarket;
}
function attachActivePeerOdds(catalog=[],activeEvents=[]){
  return (Array.isArray(catalog)?catalog:[]).map(target=>{
    const peer=(Array.isArray(activeEvents)?activeEvents:[]).find(event=>sameFixture(event,target));
    return compactCatalogEvent({...target,odds:Array.isArray(peer?.odds)?peer.odds:[]});
  });
}
function completePeerBookmakerCount(event={}){
  return Math.max(0,...[...GOVERNED_PREMATCH_MARKETS].map(market=>{
    const books=completeBookmakersForMarket(Array.isArray(event?.odds)?event.odds:[],market);
    books.delete('bet365');
    return books.size;
  }));
}
function peerCoverageSummary(events=[]){
  const rows=Array.isArray(events)?events:[];
  const depths=rows.map(completePeerBookmakerCount);
  return{
    matchedEvents:rows.filter(event=>Array.isArray(event?.odds)&&event.odds.length>0).length,
    eventsWithNoCompletePeer:depths.filter(value=>value===0).length,
    eventsWithOnePeer:depths.filter(value=>value===1).length,
    eventsWithTwoPeers:depths.filter(value=>value>=2).length,
    maxCompletePeers:depths.length?Math.max(...depths):0
  };
}
function discoveryErrors(active={},peerError=null){
  const discovery=active?.discovery||{};
  return [peerError,...(Array.isArray(discovery.oddsRequestFailures)?discovery.oddsRequestFailures.map(item=>item?.error):[]),...(Array.isArray(discovery.eventRequestFailures)?discovery.eventRequestFailures.map(item=>item?.error):[])].map(clean).filter(Boolean);
}
function peerAcquisitionBlocker(active={},peerError=null){
  if(Number(active?.events?.length||0)>0)return null;
  const errors=discoveryErrors(active,peerError);
  if(errors.some(rateLimitedReason))return'THE_ODDS_API_RATE_LIMITED';
  if(errors.some(capabilityReason))return'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED';
  if(errors.some(reason=>reason.includes('422')))return'THE_ODDS_API_REQUEST_REJECTED';
  return errors[0]||'THE_ODDS_API_NO_ODDS_EVENTS';
}
function providerFallbackEligible(catalog=[],blocker=null){return Array.isArray(catalog)&&catalog.length>0&&!!clean(blocker);}
function recoverableLegacyPeerState(state={}){
  const blocker=clean(state?.peerDiscovery?.blocker||state?.preflightBlocker||state?.result?.nearestBlocker);
  return clean(state?.status)==='blocked'&&!clean(state?.peerDiscovery?.fallbackMode)&&['THE_ODDS_API_AUTH_OR_PLAN_BLOCKED','THE_ODDS_API_REQUEST_REJECTED','THE_ODDS_API_NO_ODDS_EVENTS'].includes(blocker);
}
async function readState(env={}){
  const kv=store(env);
  if(!kv?.get)return null;
  try{
    const state=safeJson(await kv.get(STATE_KEY));
    return recoverableLegacyPeerState(state)?null:state;
  }catch{return null;}
}
async function writeState(env={},state={}){
  const kv=store(env);
  if(!kv?.put)return false;
  await kv.put(STATE_KEY,JSON.stringify(state),{expirationTtl:STATE_TTL_SECONDS});
  return true;
}
function publicManualPrematchAuditStatus(state={}){
  const accepted=Array.isArray(state.acceptedEvents)?state.acceptedEvents:[];
  const failures=Array.isArray(state.failures)?state.failures:[];
  const fallbackMode=clean(state.peerDiscovery?.fallbackMode)||null;
  return{
    version:VERSION,
    status:state.status||'not_started',
    dateMadrid:state.dateMadrid||null,
    window:{startsAt:state.windowStartsAt||null,endsAt:state.windowEndsAt||null,horizonHours:24},
    startedAt:state.startedAt||null,
    updatedAt:state.updatedAt||null,
    completedAt:state.completedAt||null,
    progress:{catalogEvents:Number(state.catalog?.length||state.total||0),examined:Number(state.cursor||0),remaining:Math.max(0,Number(state.catalog?.length||state.total||0)-Number(state.cursor||0)),consensusEvents:accepted.length,batches:Number(state.batches?.length||0)},
    governedMarkets:[...GOVERNED_PREMATCH_MARKETS],
    marketCoverage:marketCoverage(accepted),
    failures:reasonCounts(failures),
    provider:{rateLimited:state.rateLimited===true,capabilityBlocked:state.capabilityBlocked===true,retryAt:state.retryAt||null,preflightBlocker:state.preflightBlocker??state.peerDiscovery?.blocker??null,peerSource:fallbackMode||'the-odds-api-targeted-h2h',referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:state.peerDiscovery||null},
    result:state.result||null,
    safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false}
  };
}
async function initializeState(env={},fetchImpl=fetch,nowMs=Date.now()){
  const dateMadrid=madridDateKey(nowMs);
  const windowStartsAt=nowIso(nowMs),windowEndsAt=nowIso(nowMs+MAX_PREMATCH_HORIZON_MS);
  const catalog=await fetchBet365PrematchEvents({...env,BETPRO_ODDS_API_IO_EVENT_LIMIT:String(MAX_CATALOG_EVENTS)},fetchImpl,nowMs);
  let active={events:[],discovery:null},peerError=null;
  const regions=clean(env.BETPRO_THE_ODDS_API_REGIONS)||'eu,uk';
  try{
    active=await fetchActiveTheOddsApiFootball({...env,BETPRO_THE_ODDS_API_BOOKMAKERS:'',BETPRO_THE_ODDS_API_REGIONS:regions,BETPRO_THE_ODDS_API_MARKETS:'h2h',BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'40',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:clean(env.BETPRO_MANUAL_PREMATCH_PEER_SPORT_LIMIT)||'20'},fetchImpl,nowMs,catalog);
  }catch(error){peerError=clean(error?.message||error);}
  const joined=attachActivePeerOdds(catalog,active?.events||[]);
  const windowCatalog=dedupeEvents(joined).slice(0,MAX_CATALOG_EVENTS);
  const coverage=peerCoverageSummary(windowCatalog);
  const upstreamBlocker=peerAcquisitionBlocker(active,peerError);
  const fallbackMode=providerFallbackEligible(windowCatalog,upstreamBlocker)?'odds-api-io-multi-bookmaker':null;
  const errors=discoveryErrors(active,peerError);
  const rateLimited=!fallbackMode&&upstreamBlocker==='THE_ODDS_API_RATE_LIMITED';
  const capabilityBlocked=!fallbackMode&&(upstreamBlocker==='THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'||upstreamBlocker==='THE_ODDS_API_REQUEST_REJECTED');
  const status=rateLimited?'rate_limited':capabilityBlocked?'blocked':windowCatalog.length?'pending':'completed';
  const discovery=active?.discovery||{};
  const peerDiscovery={
    catalogEvents:windowCatalog.length,
    activeEvents:Number(active?.events?.length||0),
    ...coverage,
    blocker:fallbackMode?null:upstreamBlocker,
    upstreamBlocker,
    fallbackMode,
    nearestError:errors[0]||null,
    sportsScanned:Number(discovery.sportsScanned||0),
    sportsInside24h:Number(discovery.sportsInside24h||0),
    oddsSportsRequested:Number(discovery.oddsSportsRequested||0),
    successfulSports:Number(discovery.successfulSportKeys?.length||0),
    competitionTargetedSports:Number(discovery.competitionTargetedSports||0),
    overlappingSports:Number(discovery.overlappingSports||0),
    selectionMode:clean(discovery.selectionMode)||null,
    eventFailureReasons:errorCounts(discovery.eventRequestFailures||[]),
    oddsFailureReasons:errorCounts(discovery.oddsRequestFailures||[]),
    sourceMode:fallbackMode||'targeted_regions_h2h',
    regions,
    markets:'h2h'
  };
  const emptyResult=rateLimited||capabilityBlocked?{ready:false,nearestBlocker:upstreamBlocker,picksReadyForReview:0}:windowCatalog.length?null:{ready:false,nearestBlocker:'NO_PREMATCH_EVENTS_NEXT_24H',picksReadyForReview:0};
  const state={version:VERSION,initialized:!rateLimited,status,dateMadrid,windowStartsAt,windowEndsAt,startedAt:nowIso(nowMs),updatedAt:nowIso(nowMs),completedAt:status==='completed'||status==='blocked'?nowIso(nowMs):null,catalog:windowCatalog,total:windowCatalog.length,cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited,capabilityBlocked,retryAt:rateLimited?new Date(nowMs+PEER_RATE_LIMIT_RETRY_MS).toISOString():null,preflightBlocker:fallbackMode?null:upstreamBlocker,peerDiscovery,result:emptyResult};
  await writeState(env,state);
  return state;
}
function attachBet365Reference(item={}){
  if(item?.bet365Reference?.bookmaker==='Bet365')return item;
  const quote=(Array.isArray(item?.availableOdds)?item.availableOdds:[]).find(row=>clean(row?.bookmaker).toLowerCase()==='bet365');
  const decimalOdd=Number(quote?.decimalOdd);
  if(!quote||!Number.isFinite(decimalOdd)||decimalOdd<=1||!quote.quoteTimestamp)return item;
  return{...item,bet365Reference:{eventId:item.eventId||null,bookmaker:'Bet365',market:item.market,selection:item.selection,decimalOdd,quoteTimestamp:quote.quoteTimestamp,source:'manual_consensus_available_odds'},bet365JoinDiagnostics:{source:'manual_consensus_available_odds',reused:true,remoteRequestAvoided:true}};
}
async function finalizePipeline(env={},state={},fetchImpl=fetch,nowMs=Date.now()){
  const raw={source:'governed-multi-provider-prematch-manual-audit',fetchedAt:nowIso(nowMs),events:dedupeEvents(state.acceptedEvents||[])};
  const normalized=normalizeFeed(raw,{requireRealMetrics:true});
  const withReferences=normalized.accepted.map(attachBet365Reference);
  const coverage=crossProviderCoverage(withReferences,{required:true});
  let intelligence;
  try{intelligence=await enrichWithIntelligence({accepted:coverage.covered,env,source:'remote',fetchImpl});}
  catch(error){intelligence={accepted:coverage.covered,metrics:{requested:true,joined:0,failed:coverage.covered.length,uniqueFixtures:0,blocked:true,nearestError:clean(error?.message||error),errors:[clean(error?.message||error).slice(0,160)]}};}
  const accepted=intelligence.accepted||[];
  const acceptedForReview=accepted.filter(governedConsensusCandidate);
  const pipeline=await orchestratePickPipeline(accepted);
  const rejected=normalized.rejected||[];
  const rejections=reasonCounts(rejected);
  const blockers=[...new Set((pipeline.discarded||[]).flatMap(item=>item.blockedReasons||item.reasonCodes||[]))];
  const result={
    ok:true,ready:!!pipeline.bestPick,blockers,source:raw.source,fetchedAt:raw.fetchedAt,dryRun:true,
    requestedProvider:'manual-next-24h-prematch-audit',selectedProvider:state.peerDiscovery?.fallbackMode||'the-odds-api-targeted-h2h-plus-odds-api-io-bet365',fallbackUsed:!!state.peerDiscovery?.fallbackMode,attempts:[],providerHealth:null,
    startedAt:state.startedAt,completedAt:nowIso(nowMs),durationMs:Math.max(0,nowMs-Date.parse(state.startedAt||nowIso(nowMs))),freshness:null,
    eventsReceived:raw.events.length,opportunitiesAccepted:acceptedForReview.length,opportunitiesRejected:rejected.length,rejectionReasons:rejections,
    bestPick:pipeline.bestPick,picks:pipeline.picks,blocked:pipeline.discarded,
    metrics:{...pipeline.metrics,eventsReceived:raw.events.length,picksReadyForReview:pipeline.picks.length,providerError:null,manualAudit:{catalogEvents:state.catalog.length,candidatesExamined:state.cursor,consensusEvents:raw.events.length,failures:reasonCounts(state.failures),marketCoverage:marketCoverage(raw.events),peerDiscovery:state.peerDiscovery||null,coverage:coverage.metrics,intelligenceEvidence:intelligence.metrics}},
    twitterPreview:pipeline.tweetPreview,telegramPreview:pipeline.telegramPreview,safety:pipeline.safety,
    externalEffects:{xPublished:false,telegramSent:false,betPlaced:false,paymentExecuted:false}
  };
  const kv=store(env);
  if(kv?.put)await kv.put(FEED_CACHE_KEY,JSON.stringify(result),{expirationTtl:300});
  return result;
}
async function processBatch(env={},state={},fetchImpl=fetch,nowMs=Date.now()){
  const size=batchSize(env);
  const batch=state.catalog.slice(state.cursor,state.cursor+size);
  if(!batch.length)return state;
  const events=[];
  const useFallback=clean(state.peerDiscovery?.fallbackMode)==='odds-api-io-multi-bookmaker';
  const requestMode=useFallback?'odds_api_io_multi_bookmaker_consensus':'targeted_h2h_peers_plus_bet365_reference';
  const peerReady=useFallback?batch:batch.filter(event=>completePeerBookmakerCount(event)>=2);
  const failures=useFallback?[]:batch.filter(event=>completePeerBookmakerCount(event)<2).map(event=>({eventId:clean(event?.id)||null,reason:'insufficient_peer_bookmakers',requestMode}));
  let examined=batch.length,providerRequests=0,rateLimited=false,capabilityBlocked=false;
  if(peerReady.length){
    try{
      const requestedBookmakers=useFallback?consensusBookmakers(env):['Bet365'];
      const result=await fetchMultiEventConsensus(clean(env.BETPRO_ODDS_API_IO_KEY),peerReady,requestedBookmakers,fetchImpl);
      providerRequests=result.requests.length;
      const byId=new Map((Array.isArray(result.payload)?result.payload:[]).map(item=>[clean(item?.id),item]).filter(([id])=>id));
      for(const event of peerReady){
        const payload=byId.get(clean(event?.id));
        if(!payload){failures.push({eventId:clean(event?.id)||null,reason:'odds_payload_missing',requestMode});continue;}
        const providerOdds=useFallback?normalizeAllGovernedMarkets(event,payload,nowMs):normalizeBet365Markets(event,payload,nowMs);
        const odds=mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds);
        const consensus=governedConsensusMarket(odds);
        if(consensus)events.push({...event,odds,consensusMarket:consensus.market});
        else{
          const hasBet365=[...GOVERNED_PREMATCH_MARKETS].some(market=>completeBookmakersForMarket(odds,market).has('bet365'));
          failures.push({eventId:clean(event?.id)||null,reason:hasBet365?'insufficient_bookmakers':'bet365_missing',requestMode});
        }
      }
    }catch(error){
      providerRequests=1;
      const reason=clean(error?.message||error);
      failures.push({eventId:clean(peerReady[0]?.id)||null,reason,requestMode});
      rateLimited=reason==='odds_api_io_http_429';
      capabilityBlocked=reason==='odds_api_io_http_401'||reason==='odds_api_io_http_403';
    }
  }
  const advanced=rateLimited||capabilityBlocked?0:batch.length;
  const permanentFailures=failures.filter(item=>!rateLimitedReason(item.reason));
  state.acceptedEvents=dedupeEvents([...(state.acceptedEvents||[]),...events]);
  state.failures=[...(state.failures||[]),...permanentFailures].slice(-MAX_CATALOG_EVENTS);
  state.cursor=Math.min(state.catalog.length,state.cursor+advanced);
  state.rateLimited=rateLimited;
  state.capabilityBlocked=capabilityBlocked;
  state.retryAt=state.rateLimited?new Date(nowMs+60_000).toISOString():null;
  state.preflightBlocker=null;
  state.result=null;
  state.status=state.capabilityBlocked?'blocked':state.rateLimited?'rate_limited':state.cursor>=state.catalog.length?'finalizing':'pending';
  state.updatedAt=nowIso(nowMs);
  state.batches=[...(state.batches||[]),{at:state.updatedAt,stage:requestMode,requestMode,requested:batch.length,peerReady:peerReady.length,examined,advanced,accepted:events.length,providerRequests,rateLimited:state.rateLimited,retryingBatch:state.rateLimited,capabilityBlocked:state.capabilityBlocked}].slice(-50);
  await writeState(env,state);
  return state;
}
function terminalNoPickBlocker(state={},pipelineResult={}){
  const pipelineBlocker=pipelineResult.blockers?.[0]||pipelineResult.metrics?.manualAudit?.intelligenceEvidence?.nearestError;
  if(pipelineBlocker)return pipelineBlocker;
  if(clean(state.peerDiscovery?.fallbackMode))return'NO_ODDS_API_IO_CONSENSUS_EVENTS';
  if(Number(state.peerDiscovery?.matchedEvents||0)===0)return'NO_CROSS_PROVIDER_FIXTURE_MATCHES';
  if(Number(state.peerDiscovery?.eventsWithTwoPeers||0)===0)return'NO_EVENTS_WITH_TWO_PEER_BOOKMAKERS';
  return'NO_VALID_PREMATCH_PICK';
}
async function runManualPrematchAuditStep({env={},fetchImpl=fetch,nowMs=Date.now()}={}){
  let state=await readState(env);
  if(state?.version===VERSION&&state.status==='rate_limited'&&Date.parse(state.retryAt||'')>nowMs)return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  if(!state||state.version!==VERSION||state.initialized!==true||!Array.isArray(state.catalog))state=await initializeState(env,fetchImpl,nowMs);
  if(state.status==='completed'||state.status==='blocked')return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  if(state.status==='rate_limited'&&Date.parse(state.retryAt||'')>nowMs)return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  if(state.status==='rate_limited'){state.status=state.cursor>=state.catalog.length?'finalizing':'pending';state.rateLimited=false;state.retryAt=null;state.result=null;}
  state=await processBatch(env,state,fetchImpl,nowMs);
  if(state.status!=='finalizing')return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  const pipelineResult=await finalizePipeline(env,state,fetchImpl,Date.now());
  state.status='completed';
  state.updatedAt=nowIso();
  state.completedAt=state.updatedAt;
  state.result={ready:!!pipelineResult.bestPick,picksReadyForReview:Number(pipelineResult?.metrics?.picksReadyForReview||0),nearestBlocker:pipelineResult.bestPick?null:terminalNoPickBlocker(state,pipelineResult),eventsReceived:Number(pipelineResult.eventsReceived||0),opportunitiesAccepted:Number(pipelineResult.opportunitiesAccepted||0),opportunitiesRejected:Number(pipelineResult.opportunitiesRejected||0)};
  await writeState(env,state);
  return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult};
}

export{VERSION,STATE_KEY,FEED_CACHE_KEY,MAX_CATALOG_EVENTS,DEFAULT_BATCH_SIZE,MAX_BATCH_SIZE,STATE_TTL_SECONDS,PEER_RATE_LIMIT_RETRY_MS,MAX_PREMATCH_HORIZON_MS,MADRID_TIME_ZONE,madridDateKey,compactCatalogEvent,dedupeEvents,reasonCounts,errorCounts,rateLimitedReason,capabilityReason,rateLimitedBatchIndex,marketCoverage,attachActivePeerOdds,completePeerBookmakerCount,peerCoverageSummary,discoveryErrors,peerAcquisitionBlocker,providerFallbackEligible,recoverableLegacyPeerState,readState,writeState,publicManualPrematchAuditStatus,initializeState,attachBet365Reference,finalizePipeline,processBatch,terminalNoPickBlocker,runManualPrematchAuditStep};
