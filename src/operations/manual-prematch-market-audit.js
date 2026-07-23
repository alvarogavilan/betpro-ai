import bet365Adapter from '../ingestion/odds-api-io-bet365-adapter.js';
import activeFootball from '../ingestion/the-odds-api-active-football.js';
import providerAdapters from '../ingestion/provider-adapters.js';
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
const { fetchProviderFeed }=providerAdapters;
const {
  normalizeFeed,
  crossProviderCoverage,
  enrichWithIntelligence,
  governedConsensusCandidate
}=feedPipeline;
const { orchestratePickPipeline }=pickPipeline;

const VERSION='betpro-manual-prematch-market-audit-v42';
const STATE_KEY='operations:manual-prematch-market-audit:v42';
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
function enabled(value){return value===true||clean(value).toLowerCase()==='true';}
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
    const odds=(Array.isArray(activeEvents)?activeEvents:[])
      .filter(event=>sameFixture(event,target))
      .flatMap(event=>Array.isArray(event?.odds)?event.odds:[]);
    return compactCatalogEvent({...target,odds:mergeConsensusOdds([],odds)});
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
function providerFallbackEligible(catalog=[],blocker=null,coverage={}){
  return Array.isArray(catalog)&&catalog.length>0&&(!!clean(blocker)||Number(coverage?.eventsWithTwoPeers||0)<catalog.length);
}
function recoverableLegacyPeerState(state={}){
  const blocker=clean(state?.peerDiscovery?.blocker||state?.preflightBlocker||state?.result?.nearestBlocker);
  return clean(state?.status)==='blocked'&&!clean(state?.peerDiscovery?.fallbackMode)&&['THE_ODDS_API_AUTH_OR_PLAN_BLOCKED','THE_ODDS_API_REQUEST_REJECTED','THE_ODDS_API_NO_ODDS_EVENTS'].includes(blocker);
}
function apiFootballFallbackEnabled(env={}){return env.BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED===undefined||enabled(env.BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED);}
async function fetchApiFootballPeerFeed(env={},fetchImpl=fetch,nowMs=Date.now()){
  if(!apiFootballFallbackEnabled(env))return{events:[],discovery:null,error:'API_FOOTBALL_PREMATCH_FALLBACK_DISABLED'};
  if(!clean(env.BETPRO_API_FOOTBALL_KEY))return{events:[],discovery:null,error:'API_FOOTBALL_PREMATCH_KEY_MISSING'};
  try{
    const feed=await fetchProviderFeed({...env,BETPRO_FEED_PROVIDER:'api-football',BETPRO_FEED_PROVIDER_ENABLED:'true'},fetchImpl,nowMs);
    return{events:Array.isArray(feed?.events)?feed.events:[],discovery:feed?.discovery||null,error:null};
  }catch(error){return{events:[],discovery:null,error:clean(error?.message||error)||'API_FOOTBALL_PREMATCH_FALLBACK_FAILED'};}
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
    provider:{rateLimited:state.rateLimited===true,capabilityBlocked:state.capabilityBlocked===true,retryAt:state.retryAt||null,preflightBlocker:state.preflightBlocker??state.peerDiscovery?.blocker??null,peerSource:fallbackMode||'the-odds-api-plus-api-football-peers',referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:state.peerDiscovery||null},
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
  const theOddsJoined=attachActivePeerOdds(catalog,active?.events||[]);
  const theOddsCoverage=peerCoverageSummary(theOddsJoined);
  const upstreamBlocker=peerAcquisitionBlocker(active,peerError);
  const shouldProbeApiFootball=Array.isArray(catalog)&&catalog.length>0&&theOddsCoverage.eventsWithTwoPeers<catalog.length;
  const apiFootball=shouldProbeApiFootball?await fetchApiFootballPeerFeed(env,fetchImpl,nowMs):{events:[],discovery:null,error:null};
  const allPeerEvents=[...(Array.isArray(active?.events)?active.events:[]),...(Array.isArray(apiFootball.events)?apiFootball.events:[])];
  const joined=attachActivePeerOdds(catalog,allPeerEvents);
  const windowCatalog=dedupeEvents(joined).slice(0,MAX_CATALOG_EVENTS);
  const coverage=peerCoverageSummary(windowCatalog);
  const fallbackMode=providerFallbackEligible(windowCatalog,upstreamBlocker,coverage)?'odds-api-io-multi-bookmaker':null;
  const errors=discoveryErrors(active,peerError);
  const rateLimited=!fallbackMode&&upstreamBlocker==='THE_ODDS_API_RATE_LIMITED';
  const capabilityBlocked=!fallbackMode&&(upstreamBlocker==='THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'||upstreamBlocker==='THE_ODDS_API_REQUEST_REJECTED');
  const status=rateLimited?'rate_limited':capabilityBlocked?'blocked':windowCatalog.length?'pending':'completed';
  const discovery=active?.discovery||{};
  const peerDiscovery={
    catalogEvents:windowCatalog.length,
    activeEvents:allPeerEvents.length,
    theOddsApiEvents:Number(active?.events?.length||0),
    apiFootballEvents:Number(apiFootball.events?.length||0),
    apiFootballError:apiFootball.error||null,
    apiFootballAttempts:Number(apiFootball.discovery?.attempts?.length||0),
    ...coverage,
    blocker:fallbackMode?null:upstreamBlocker,
    upstreamBlocker,
    fallbackMode,
    nearestError:errors[0]||apiFootball.error||null,
    sportsScanned:Number(discovery.sportsScanned||0),
    sportsInside24h:Number(discovery.sportsInside24h||0),
    oddsSportsRequested:Number(discovery.oddsSportsRequested||0),
    successfulSports:Number(discovery.successfulSportKeys?.length||0),
    competitionTargetedSports:Number(discovery.competitionTargetedSports||0),
    overlappingSports:Number(discovery.overlappingSports||0),
    selectionMode:clean(discovery.selectionMode)||null,
    eventFailureReasons:errorCounts(discovery.eventRequestFailures||[]),
    oddsFailureReasons:errorCounts(discovery.oddsRequestFailures||[]),
    sourceMode:fallbackMode||'the-odds-api-plus-api-football-peers',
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
    requestedProvider:'manual-next-24h-prematch-audit',selectedProvider:state.peerDiscovery?.fallbackMode||'the-odds-api-plus-api-football-peers-plus-odds-api-io-bet365',fallbackUsed:!!state.peerDiscovery?.fallbackMode,attempts:[],providerHealth:null,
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
async function requestConsensusGroup(env={},group=[],bookmakers=[],requestMode='',normalizeAll=false,fetchImpl=fetch,nowMs=Date.now()){
  if(!group.length)return{events:[],failures:[],requests:0,rateLimited:false,capabilityBlocked:false};
  try{
    const result=await fetchMultiEventConsensus(clean(env.BETPRO_ODDS_API_IO_KEY),group,bookmakers,fetchImpl);
    const byId=new Map((Array.isArray(result.payload)?result.payload:[]).map(item=>[clean(item?.id),item]).filter(([id])=>id));
    const events=[],failures=[];
    for(const event of group){
      const payload=byId.get(clean(event?.id));
      if(!payload){failures.push({eventId:clean(event?.id)||null,reason:'odds_payload_missing',requestMode});continue;}
      const providerOdds=normalizeAll?normalizeAllGovernedMarkets(event,payload,nowMs):normalizeBet365Markets(event,payload,nowMs);
      const odds=mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds);
      const consensus=governedConsensusMarket(odds);
      if(consensus)events.push({...event,odds,consensusMarket:consensus.market});
      else{
        const hasBet365=[...GOVERNED_PREMATCH_MARKETS].some(market=>completeBookmakersForMarket(odds,market).has('bet365'));
        failures.push({eventId:clean(event?.id)||null,reason:hasBet365?'insufficient_bookmakers':'bet365_missing',requestMode});
      }
    }
    return{events,failures,requests:result.requests.length,rateLimited:false,capabilityBlocked:false};
  }catch(error){
    const reason=clean(error?.message||error);
    return{events:[],failures:group.map(event=>({eventId:clean(event?.id)||null,reason,requestMode})),requests:1,rateLimited:reason==='odds_api_io_http_429',capabilityBlocked:reason==='odds_api_io_http_401'||reason==='odds_api_io_http_403'};
  }
}
async function processBatch(env={},state={},fetchImpl=fetch,nowMs=Date.now()){
  const size=batchSize(env);
  const batch=state.catalog.slice(state.cursor,state.cursor+size);
  if(!batch.length)return state;
  const referenceReady=batch.filter(event=>completePeerBookmakerCount(event)>=2);
  const fallbackNeeded=batch.filter(event=>completePeerBookmakerCount(event)<2);
  const reference=await requestConsensusGroup(env,referenceReady,['Bet365'],'bet365_reference_only',false,fetchImpl,nowMs);
  const fallback=reference.rateLimited||reference.capabilityBlocked
    ?{events:[],failures:[],requests:0,rateLimited:false,capabilityBlocked:false}
    :await requestConsensusGroup(env,fallbackNeeded,consensusBookmakers(env),'odds_api_io_multi_bookmaker_consensus',true,fetchImpl,nowMs);
  const events=dedupeEvents([...reference.events,...fallback.events]);
  const failures=[...reference.failures,...fallback.failures];
  const rateLimited=reference.rateLimited||fallback.rateLimited;
  const capabilityBlocked=reference.capabilityBlocked||(referenceReady.length===0&&fallbackNeeded.length>0&&fallback.capabilityBlocked);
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
  state.batches=[...(state.batches||[]),{at:state.updatedAt,stage:'mixed_peer_consensus',requestMode:'mixed_peer_consensus',requested:batch.length,referenceReady:referenceReady.length,fallbackNeeded:fallbackNeeded.length,examined:batch.length,advanced,accepted:events.length,providerRequests:reference.requests+fallback.requests,rateLimited:state.rateLimited,retryingBatch:state.rateLimited,capabilityBlocked:state.capabilityBlocked,fallbackCapabilityBlocked:fallback.capabilityBlocked===true}].slice(-50);
  await writeState(env,state);
  return state;
}
function terminalNoPickBlocker(state={},pipelineResult={}){
  const pipelineBlocker=pipelineResult.blockers?.[0]||pipelineResult.metrics?.manualAudit?.intelligenceEvidence?.nearestError;
  if(pipelineBlocker)return pipelineBlocker;
  if(clean(state.peerDiscovery?.fallbackMode))return'NO_MULTI_PROVIDER_CONSENSUS_EVENTS';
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

export{VERSION,STATE_KEY,FEED_CACHE_KEY,MAX_CATALOG_EVENTS,DEFAULT_BATCH_SIZE,MAX_BATCH_SIZE,STATE_TTL_SECONDS,PEER_RATE_LIMIT_RETRY_MS,MAX_PREMATCH_HORIZON_MS,MADRID_TIME_ZONE,madridDateKey,compactCatalogEvent,dedupeEvents,reasonCounts,errorCounts,rateLimitedReason,capabilityReason,rateLimitedBatchIndex,marketCoverage,attachActivePeerOdds,completePeerBookmakerCount,peerCoverageSummary,discoveryErrors,peerAcquisitionBlocker,providerFallbackEligible,recoverableLegacyPeerState,apiFootballFallbackEnabled,fetchApiFootballPeerFeed,readState,writeState,publicManualPrematchAuditStatus,initializeState,attachBet365Reference,finalizePipeline,requestConsensusGroup,processBatch,terminalNoPickBlocker,runManualPrematchAuditStep};
