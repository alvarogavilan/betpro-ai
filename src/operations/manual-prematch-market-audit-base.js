import bet365Adapter from '../ingestion/odds-api-io-bet365-adapter.js';
import activeFootball from '../ingestion/the-odds-api-active-football.js';
import providerAdapters from '../ingestion/provider-adapters.js';
import feedPipeline from '../ingestion/feed-pipeline.js';
import pickPipeline from '../orchestration/pick-pipeline-orchestrator.js';
import comprehensiveAnalysis from './comprehensive-prematch-market-analysis.js';
import marketTaxonomy from '../ingestion/prematch-market-taxonomy.js';
import bet365MarketNormalizer from '../ingestion/bet365-market-normalizer.js';
import { readBet365FootballMirrorEvent } from '../ingestion/bet365-football-raw-mirror.js';
import { verifyExactBet365Quote } from './bet365-exact-quote-gate.js';

const {fetchBet365PrematchEvents,fetchMultiEventConsensus,normalizeBet365Markets,normalizeAllGovernedMarkets,mergeConsensusOdds,governedConsensusMarket,completeBookmakersForMarket,consensusBookmakers,GOVERNED_PREMATCH_MARKETS}=bet365Adapter;
const {fetchActiveTheOddsApiFootball,sameFixture}=activeFootball;
const {fetchProviderFeed}=providerAdapters;
const {normalizeFeed,crossProviderCoverage,enrichWithIntelligence,governedConsensusCandidate}=feedPipeline;
const {orchestratePickPipeline}=pickPipeline;
const {normalizePayloadAllMarkets,summarizeMarketAnalysis,pipelineOpportunities,mergeMarketAnalysisEvents,completeBookmakers}=comprehensiveAnalysis;
const {autoEligibleMarketQuote,marketIdentity}=marketTaxonomy;

const VERSION='betpro-manual-prematch-market-audit-v43';
const STATE_KEY='operations:manual-prematch-market-audit:v43';
const ANALYSIS_KEY='operations:comprehensive-prematch-market-analysis:v1';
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
function madridDateKey(value){const date=value instanceof Date?value:new Date(value);if(!Number.isFinite(date.getTime()))return null;const parts=new Intl.DateTimeFormat('en-GB',{timeZone:MADRID_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date),map=Object.fromEntries(parts.map(part=>[part.type,part.value]));return`${map.year}-${map.month}-${map.day}`;}
function compactQuote(quote={}){const output={market:clean(quote.market||quote.family),family:clean(quote.family||quote.market),period:clean(quote.period)||'full_match',selection:clean(quote.selection),decimalOdd:Number(quote.decimalOdd),bookmaker:clean(quote.bookmaker),timestamp:quote.timestamp||null};if(Number.isFinite(Number(quote.line)))output.line=Number(quote.line);if(clean(quote.team))output.team=clean(quote.team);if(clean(quote.player))output.player=clean(quote.player);return output;}
function compactCatalogEvent(event={}){return{id:clean(event.id),sport:'football',competition:clean(event.competition),startsAt:event.startsAt,homeTeam:clean(event.homeTeam),awayTeam:clean(event.awayTeam),status:'scheduled',odds:(Array.isArray(event.odds)?event.odds:[]).map(compactQuote).filter(quote=>quote.bookmaker&&quote.market&&quote.selection&&Number.isFinite(quote.decimalOdd)&&quote.decimalOdd>1)};}
function eventKey(event={}){return clean(event.id)||[clean(event.homeTeam),clean(event.awayTeam),clean(event.startsAt)].join('|');}
function dedupeEvents(events=[]){return[...new Map(events.map(event=>[eventKey(event),event]).filter(([key])=>key)).values()];}
function reasonCounts(failures=[]){return failures.reduce((acc,item)=>{const reason=clean(item?.reason)||'unknown';acc[reason]=(acc[reason]||0)+1;return acc;},{});}
function errorCounts(failures=[]){return failures.reduce((acc,item)=>{const reason=clean(item?.error)||'unknown';acc[reason]=(acc[reason]||0)+1;return acc;},{});}
function rateLimitedReason(value){const reason=clean(value).toLowerCase();return reason.includes('429')||reason.includes('rate_limit')||reason.includes('rate limited')||reason.includes('too many requests');}
function capabilityReason(value){const reason=clean(value).toLowerCase();return reason.includes('401')||reason.includes('403')||reason.includes('unauthorized')||reason.includes('forbidden')||reason.includes('api key');}
function marketCoverage(events=[]){const byMarket={};for(const event of events){const seen=new Set();for(const quote of Array.isArray(event?.odds)?event.odds:[]){const identity=marketIdentity(quote);if(!byMarket[identity])byMarket[identity]={family:clean(quote.family||quote.market),period:clean(quote.period)||'full_match',line:Number.isFinite(Number(quote.line))?Number(quote.line):null,events:0,quotes:0};byMarket[identity].quotes++;seen.add(identity);}for(const identity of seen)byMarket[identity].events++;}return byMarket;}
function mergeAllOdds(existing=[],incoming=[]){const map=new Map();for(const quote of [...existing,...incoming]){const compact=compactQuote(quote),key=[clean(compact.bookmaker).toLowerCase(),marketIdentity(compact),clean(compact.selection)].join('|');if(key)map.set(key,compact);}return[...map.values()];}
function attachActivePeerOdds(catalog=[],activeEvents=[]){return(Array.isArray(catalog)?catalog:[]).map(target=>{const odds=(Array.isArray(activeEvents)?activeEvents:[]).filter(event=>sameFixture(event,target)).flatMap(event=>Array.isArray(event?.odds)?event.odds:[]);return compactCatalogEvent({...target,odds:mergeAllOdds([],odds)});});}
function completePeerBookmakerCount(event={}){const identities=new Map();for(const quote of Array.isArray(event?.odds)?event.odds:[])if(autoEligibleMarketQuote(quote))identities.set(marketIdentity(quote),quote);let maximum=0;for(const quote of identities.values()){const books=completeBookmakers(event.odds,quote);books.delete('bet365');maximum=Math.max(maximum,books.size);}return maximum;}
function peerCoverageSummary(events=[]){const rows=Array.isArray(events)?events:[],depths=rows.map(completePeerBookmakerCount);return{matchedEvents:rows.filter(event=>Array.isArray(event?.odds)&&event.odds.length>0).length,eventsWithNoCompletePeer:depths.filter(value=>value===0).length,eventsWithOnePeer:depths.filter(value=>value===1).length,eventsWithTwoPeers:depths.filter(value=>value>=2).length,maxCompletePeers:depths.length?Math.max(...depths):0};}
function discoveryErrors(active={},peerError=null){const discovery=active?.discovery||{};return[peerError,...(Array.isArray(discovery.oddsRequestFailures)?discovery.oddsRequestFailures.map(item=>item?.error):[]),...(Array.isArray(discovery.eventRequestFailures)?discovery.eventRequestFailures.map(item=>item?.error):[])].map(clean).filter(Boolean);}
function peerAcquisitionBlocker(active={},peerError=null){if(Number(active?.events?.length||0)>0)return null;const errors=discoveryErrors(active,peerError);if(errors.some(rateLimitedReason))return'THE_ODDS_API_RATE_LIMITED';if(errors.some(capabilityReason))return'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED';if(errors.some(reason=>reason.includes('422')))return'THE_ODDS_API_REQUEST_REJECTED';return errors[0]||'THE_ODDS_API_NO_ODDS_EVENTS';}
function providerFallbackEligible(catalog=[],blocker=null,coverage={}){return Array.isArray(catalog)&&catalog.length>0&&(!!clean(blocker)||Number(coverage?.eventsWithTwoPeers||0)<catalog.length);}
function apiFootballFallbackEnabled(env={}){return env.BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED===undefined||enabled(env.BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED);}
async function fetchApiFootballPeerFeed(env={},fetchImpl=fetch,nowMs=Date.now()){if(!apiFootballFallbackEnabled(env))return{events:[],discovery:null,error:'API_FOOTBALL_PREMATCH_FALLBACK_DISABLED'};if(!clean(env.BETPRO_API_FOOTBALL_KEY))return{events:[],discovery:null,error:'API_FOOTBALL_PREMATCH_KEY_MISSING'};try{const feed=await fetchProviderFeed({...env,BETPRO_FEED_PROVIDER:'api-football',BETPRO_FEED_PROVIDER_ENABLED:'true'},fetchImpl,nowMs);return{events:Array.isArray(feed?.events)?feed.events:[],discovery:feed?.discovery||null,error:null};}catch(error){return{events:[],discovery:null,error:clean(error?.message||error)||'API_FOOTBALL_PREMATCH_FALLBACK_FAILED'};}}
async function readState(env={}){const kv=store(env);if(!kv?.get)return null;try{return safeJson(await kv.get(STATE_KEY));}catch{return null;}}
async function writeState(env={},state={}){const kv=store(env);if(!kv?.put)return false;await kv.put(STATE_KEY,JSON.stringify(state),{expirationTtl:STATE_TTL_SECONDS});return true;}
async function writeAnalysis(env={},analysis={}){const kv=store(env);if(!kv?.put)return false;await kv.put(ANALYSIS_KEY,JSON.stringify(analysis),{expirationTtl:STATE_TTL_SECONDS});return true;}
async function readAnalysis(env={}){const kv=store(env);if(!kv?.get)return null;try{return safeJson(await kv.get(ANALYSIS_KEY));}catch{return null;}}
function publicManualPrematchAuditStatus(state={}){const accepted=Array.isArray(state.acceptedEvents)?state.acceptedEvents:[],failures=Array.isArray(state.failures)?state.failures:[],fallbackMode=clean(state.peerDiscovery?.fallbackMode)||null,analysis=state.analysisSummary||{};return{version:VERSION,status:state.status||'not_started',dateMadrid:state.dateMadrid||null,window:{startsAt:state.windowStartsAt||null,endsAt:state.windowEndsAt||null,horizonHours:24},startedAt:state.startedAt||null,updatedAt:state.updatedAt||null,completedAt:state.completedAt||null,progress:{catalogEvents:Number(state.catalog?.length||state.total||0),examined:Number(state.cursor||0),remaining:Math.max(0,Number(state.catalog?.length||state.total||0)-Number(state.cursor||0)),consensusEvents:accepted.length,batches:Number(state.batches?.length||0)},governedMarkets:[...GOVERNED_PREMATCH_MARKETS],comprehensiveMarketAnalysis:{eventsAnalyzed:Number(analysis.eventsAnalyzed||0),quotesAnalyzed:Number(analysis.quotesAnalyzed||0),familiesAnalyzed:Number(Object.keys(analysis.families||{}).length),positiveValueOpportunities:Number(analysis.positiveValueOpportunities||0),analysisKey:ANALYSIS_KEY},marketCoverage:marketCoverage(accepted),failures:reasonCounts(failures),provider:{rateLimited:state.rateLimited===true,capabilityBlocked:false,retryAt:state.retryAt||null,preflightBlocker:state.peerDiscovery?.upstreamBlocker||null,peerSource:fallbackMode||'the-odds-api-plus-api-football-peers',referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:state.peerDiscovery||null},result:state.result||null,safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false,allMarketVariantsAnalyzed:true}};}
async function initializeState(env={},fetchImpl=fetch,nowMs=Date.now()){
  const dateMadrid=madridDateKey(nowMs),windowStartsAt=nowIso(nowMs),windowEndsAt=nowIso(nowMs+MAX_PREMATCH_HORIZON_MS),catalog=await fetchBet365PrematchEvents({...env,BETPRO_ODDS_API_IO_EVENT_LIMIT:String(MAX_CATALOG_EVENTS)},fetchImpl,nowMs);
  let active={events:[],discovery:null},peerError=null;const regions=clean(env.BETPRO_THE_ODDS_API_REGIONS)||'eu,uk';
  try{active=await fetchActiveTheOddsApiFootball({...env,BETPRO_THE_ODDS_API_BOOKMAKERS:'',BETPRO_THE_ODDS_API_REGIONS:regions,BETPRO_THE_ODDS_API_MARKETS:'h2h,totals,btts,spreads',BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'40',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:clean(env.BETPRO_MANUAL_PREMATCH_PEER_SPORT_LIMIT)||'40'},fetchImpl,nowMs,catalog);}catch(error){peerError=clean(error?.message||error);}
  const theOddsJoined=attachActivePeerOdds(catalog,active?.events||[]),theOddsCoverage=peerCoverageSummary(theOddsJoined),upstreamBlocker=peerAcquisitionBlocker(active,peerError),apiFootball=theOddsCoverage.eventsWithTwoPeers<catalog.length?await fetchApiFootballPeerFeed(env,fetchImpl,nowMs):{events:[],discovery:null,error:null},allPeerEvents=[...(active?.events||[]),...(apiFootball.events||[])],windowCatalog=dedupeEvents(attachActivePeerOdds(catalog,allPeerEvents)).slice(0,MAX_CATALOG_EVENTS),coverage=peerCoverageSummary(windowCatalog),fallbackMode=providerFallbackEligible(windowCatalog,upstreamBlocker,coverage)?'odds-api-io-multi-bookmaker':null,errors=discoveryErrors(active,peerError),discovery=active?.discovery||{};
  const peerDiscovery={catalogEvents:windowCatalog.length,activeEvents:allPeerEvents.length,theOddsApiEvents:Number(active?.events?.length||0),apiFootballEvents:Number(apiFootball.events?.length||0),apiFootballError:apiFootball.error||null,apiFootballAttempts:Number(apiFootball.discovery?.attempts?.length||0),...coverage,blocker:null,upstreamBlocker,fallbackMode,nearestError:errors[0]||apiFootball.error||null,sportsScanned:Number(discovery.sportsScanned||0),oddsSportsRequested:Number(discovery.oddsSportsRequested||0),successfulSports:Number(discovery.successfulSportKeys?.length||0),sourceMode:fallbackMode||'multi_provider_peers',regions,markets:'complete_provider_market'};
  const state={version:VERSION,initialized:true,status:windowCatalog.length?'pending':'completed',dateMadrid,windowStartsAt,windowEndsAt,startedAt:nowIso(nowMs),updatedAt:nowIso(nowMs),completedAt:windowCatalog.length?null:nowIso(nowMs),catalog:windowCatalog,total:windowCatalog.length,cursor:0,acceptedEvents:[],marketAnalysisEvents:windowCatalog,analysisSummary:summarizeMarketAnalysis(windowCatalog),failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,peerDiscovery,result:windowCatalog.length?null:{ready:false,nearestBlocker:'NO_PREMATCH_EVENTS_NEXT_24H',picksReadyForReview:0}};
  await writeState(env,state);return state;
}
function attachBet365Reference(item={}){if(item?.bet365Reference?.bookmaker==='Bet365')return item;const quote=(Array.isArray(item?.availableOdds)?item.availableOdds:[]).find(row=>clean(row?.bookmaker).toLowerCase()==='bet365'),decimalOdd=Number(quote?.decimalOdd);if(!quote||!Number.isFinite(decimalOdd)||decimalOdd<=1||!quote.quoteTimestamp)return item;return{...item,bet365Reference:{eventId:item.eventId||null,bookmaker:'Bet365',market:item.market,family:item.family||item.market,period:item.period||'full_match',line:Number.isFinite(Number(item.line))?Number(item.line):null,team:item.team||null,player:item.player||null,selection:item.selection,decimalOdd,quoteTimestamp:quote.quoteTimestamp,source:'manual_consensus_available_odds'},bet365JoinDiagnostics:{source:'manual_consensus_available_odds',reused:true,remoteRequestAvoided:true}};}
function opportunityKey(item={}){return[clean(item.eventId),marketIdentity(item),clean(item.selection)].join('|').toLowerCase();}
function mergeOpportunities(primary=[],secondary=[]){const map=new Map();for(const item of [...secondary,...primary]){const key=opportunityKey(item);if(key)map.set(key,item);}return[...map.values()];}
// 2026-09-10 (P0, CTO directive): the final exact-quote freshness gate must be the ONLY thing
// staleness ever blocks -- never the historical/model evaluation that already ran above via
// deferFreshnessGate. This reuses the exact same real gate (bet365-exact-quote-gate.js's
// verifyExactBet365Quote, already mirror-first and on-demand-refresh-second) that
// pick-review-handoff.js already applies to the OTHER pipeline, so a candidate built from a
// stale clone quote can never actually reach a human without an independently verified real
// <=900s Bet365 observation. When no such observation exists, the reported blocker is the exact,
// specific NO_FRESH_BET365_OBSERVATION_AVAILABLE requested -- never the generic upstream
// rate-limit message -- while a genuinely found-but-moved price keeps its own distinct signal.
function candidateFromPick(pick={}){
  return{fixtureId:pick.eventId||null,homeTeam:pick.fixture?.home||null,awayTeam:pick.fixture?.away||null,kickoff:pick.fixture?.kickoff||null,market:pick.market?.family||pick.market?.name||null,family:pick.market?.family||null,period:pick.market?.period||'full_match',selection:pick.market?.canonicalSelection||null,line:pick.market?.line??null,odds:Number(pick.odds?.referenceBookmakerOdd)||null};
}
function mapExactQuoteBlockerToAuditBlocker(blockers=[]){
  if(!Array.isArray(blockers)||!blockers.length)return'NO_FRESH_BET365_OBSERVATION_AVAILABLE';
  if(blockers.includes('BET365_EXACT_ODD_MISMATCH'))return'BET365_EXACT_ODD_MISMATCH';
  return'NO_FRESH_BET365_OBSERVATION_AVAILABLE';
}
function buildFixtureTrace(eventId,raw,normalized,intelligence,finalPick,exactQuoteVerification){
  if(!eventId)return null;
  const key=String(eventId);
  const rawMarketCount=(raw.events||[]).filter(event=>String(event.id||event.eventId)===key).reduce((sum,event)=>sum+(Array.isArray(event.odds)?event.odds.length:0),0);
  const normalizedMarketCount=(normalized.accepted||[]).filter(item=>String(item.eventId)===key).length;
  const historicallyEvaluated=(intelligence.accepted||[]).some(item=>String(item.eventId)===key&&item.intelligenceEvidence?.joined===true);
  const modelProbability=finalPick?.intelligence?.modelProbability;
  return{
    eventId:key,
    rawMarketCount,
    normalizedMarketCount,
    autoEligible:normalizedMarketCount>0,
    historicallyEvaluated,
    freshBet365Exact:exactQuoteVerification?.ok===true,
    independentModelEvaluated:Number.isFinite(Number(modelProbability)),
    positiveEV:finalPick?Number(finalPick.intelligence?.expectedValuePct)>0:false,
    committeeApproved:finalPick?finalPick.committee?.approved===true:false,
    pendingHumanReview:!!finalPick
  };
}
async function finalizePipeline(env={},state={},fetchImpl=fetch,nowMs=Date.now()){
  const analysis=summarizeMarketAnalysis(state.marketAnalysisEvents||[]);await writeAnalysis(env,{...analysis,generatedAt:nowIso(nowMs),window:{startsAt:state.windowStartsAt,endsAt:state.windowEndsAt}});state.analysisSummary=analysis;
  const raw={source:'governed-multi-provider-prematch-manual-audit',fetchedAt:nowIso(nowMs),events:dedupeEvents(state.acceptedEvents||[])},normalized=normalizeFeed(raw,{requireRealMetrics:true,deferFreshnessGate:true}),comprehensive=pipelineOpportunities(analysis),combined=mergeOpportunities(comprehensive,normalized.accepted),withReferences=combined.map(attachBet365Reference),coverage=crossProviderCoverage(withReferences,{required:true});
  let intelligence;try{intelligence=await enrichWithIntelligence({accepted:coverage.covered,env,source:'remote',fetchImpl});}catch(error){intelligence={accepted:coverage.covered,metrics:{requested:true,joined:0,failed:coverage.covered.length,uniqueFixtures:0,blocked:true,nearestError:clean(error?.message||error),errors:[clean(error?.message||error).slice(0,160)]}};}
  const accepted=intelligence.accepted||[],acceptedForReview=accepted.filter(governedConsensusCandidate),pipeline=await orchestratePickPipeline(accepted),rejected=normalized.rejected||[],rejections=reasonCounts(rejected);
  let finalPick=pipeline.bestPick,exactQuoteVerification=null,freshnessBlocker=null;
  if(finalPick){
    try{exactQuoteVerification=await verifyExactBet365Quote(env,candidateFromPick(finalPick),{nowMs});}
    catch(error){exactQuoteVerification={ok:false,blockers:['NO_FRESH_BET365_OBSERVATION_AVAILABLE'],error:clean(error?.message||error)};}
    if(!exactQuoteVerification.ok){freshnessBlocker=mapExactQuoteBlockerToAuditBlocker(exactQuoteVerification.blockers);finalPick=null;}
  }
  const blockers=[...new Set([...(pipeline.discarded||[]).flatMap(item=>item.blockedReasons||item.reasonCodes||[]),...(freshnessBlocker?[freshnessBlocker]:[])])];
  const fixtureTrace=buildFixtureTrace(pipeline.bestPick?.eventId||null,raw,normalized,intelligence,finalPick,exactQuoteVerification);
  const result={ok:true,ready:!!finalPick,blockers,source:raw.source,fetchedAt:raw.fetchedAt,dryRun:true,requestedProvider:'manual-next-24h-complete-market-audit',selectedProvider:state.peerDiscovery?.fallbackMode||'the-odds-api-plus-api-football-peers-plus-odds-api-io-bet365',fallbackUsed:!!state.peerDiscovery?.fallbackMode,attempts:[],providerHealth:null,startedAt:state.startedAt,completedAt:nowIso(nowMs),durationMs:Math.max(0,nowMs-Date.parse(state.startedAt||nowIso(nowMs))),freshness:null,eventsReceived:analysis.eventsAnalyzed,opportunitiesAccepted:acceptedForReview.length,opportunitiesRejected:rejected.length,rejectionReasons:rejections,bestPick:finalPick,picks:finalPick?pipeline.picks:[],blocked:pipeline.discarded,metrics:{...pipeline.metrics,eventsReceived:analysis.eventsAnalyzed,picksReadyForReview:finalPick?pipeline.picks.length:0,providerError:null,manualAudit:{catalogEvents:state.catalog.length,candidatesExamined:state.cursor,consensusEvents:combined.length,legacyConsensusEvents:raw.events.length,completeMarketOpportunities:comprehensive.length,failures:reasonCounts(state.failures),marketCoverage:marketCoverage(raw.events),comprehensiveMarketAnalysis:{eventsAnalyzed:analysis.eventsAnalyzed,quotesAnalyzed:analysis.quotesAnalyzed,families:analysis.families,positiveValueOpportunities:analysis.positiveValueOpportunities,topOpportunities:analysis.opportunities.slice(0,20)},peerDiscovery:state.peerDiscovery||null,coverage:coverage.metrics,intelligenceEvidence:intelligence.metrics,exactQuoteVerification,fixtureTrace}},twitterPreview:finalPick?pipeline.tweetPreview:'',telegramPreview:finalPick?pipeline.telegramPreview:'',safety:pipeline.safety,externalEffects:{xPublished:false,telegramSent:false,betPlaced:false,paymentExecuted:false}};
  const kv=store(env);if(kv?.put)await kv.put(FEED_CACHE_KEY,JSON.stringify(result),{expirationTtl:300});return result;
}
async function requestConsensusGroup(env={},group=[],bookmakers=[],requestMode='',normalizeAll=false,fetchImpl=fetch,nowMs=Date.now()){
  if(!group.length)return{events:[],observedEvents:[],failures:[],requests:0,rateLimited:false,capabilityBlocked:false};
  try{const result=await fetchMultiEventConsensus(clean(env.BETPRO_ODDS_API_IO_KEY),group,bookmakers,fetchImpl),byId=new Map((Array.isArray(result.payload)?result.payload:[]).map(item=>[clean(item?.id),item]).filter(([id])=>id)),events=[],observedEvents=[],failures=[];
    for(const event of group){const payload=byId.get(clean(event?.id));if(!payload){failures.push({eventId:clean(event?.id)||null,reason:'odds_payload_missing',requestMode});observedEvents.push(event);continue;}const allProviderOdds=normalizePayloadAllMarkets(payload,nowMs),observedOdds=mergeAllOdds(event.odds||[],allProviderOdds);observedEvents.push({...event,odds:observedOdds});const providerOdds=normalizeAll?normalizeAllGovernedMarkets(event,payload,nowMs):normalizeBet365Markets(event,payload,nowMs),odds=mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds),consensus=governedConsensusMarket(odds);if(consensus)events.push({...event,odds,consensusMarket:consensus.market});else{const hasBet365=[...GOVERNED_PREMATCH_MARKETS].some(market=>completeBookmakersForMarket(odds,market).has('bet365'));failures.push({eventId:clean(event?.id)||null,reason:hasBet365?'insufficient_bookmakers':'bet365_missing',requestMode});}}
    return{events,observedEvents,failures,requests:result.requests.length,rateLimited:false,capabilityBlocked:false};
  }catch(error){const reason=clean(error?.message||error);return{events:[],observedEvents:group,failures:group.map(event=>({eventId:clean(event?.id)||null,reason,requestMode})),requests:1,rateLimited:reason==='odds_api_io_http_429',capabilityBlocked:reason==='odds_api_io_http_401'||reason==='odds_api_io_http_403'};}
}
// 2026-09-10 (P0, CTO directive): BetPro already owns a real, independently populated per-event
// Bet365 market snapshot (bet365-football-raw-mirror.js, filled by the football mirror cron) --
// reusing it here means a batch no longer has to spend a live odds-api.io request (the scarce,
// rate-limited resource) for an event this audit already has real markets for, and the audit can
// keep making real progress even while odds-api.io is 429. The mirror's own real captured
// timestamp is preserved verbatim (cloneCapturedAt) -- never treated as fresh, never fabricated --
// so the real <=900s freshness requirement still applies unchanged at the actual final gate
// (bet365-exact-quote-gate.js's verifyExactBet365Quote) before any pick can reach a human.
async function resolveBatchFromClone(env={},batch=[],nowMs=Date.now()){
  void nowMs;
  const coveredIds=new Set(),cloneEvents=[],cloneObserved=[];
  for(const event of Array.isArray(batch)?batch:[]){
    let snapshot=null;
    try{snapshot=await readBet365FootballMirrorEvent(env,event.id);}catch{snapshot=null;}
    if(!snapshot||!Array.isArray(snapshot.markets)||!snapshot.markets.length)continue;
    const timestamp=snapshot.payloadUpdatedAt||snapshot.capturedAt||null;
    const quotes=bet365MarketNormalizer.normalizeBet365MarketRows(snapshot.markets,{bookmaker:'Bet365',timestamp,context:{homeTeam:event.homeTeam,awayTeam:event.awayTeam}});
    if(!quotes.length)continue;
    coveredIds.add(eventKey(event));
    cloneObserved.push({...event,odds:mergeAllOdds(event.odds||[],quotes)});
    const cloneOdds=mergeConsensusOdds([],quotes),consensus=governedConsensusMarket(cloneOdds);
    if(consensus)cloneEvents.push({...event,odds:cloneOdds,consensusMarket:consensus.market,cloneSource:'bet365-football-raw-mirror',cloneCapturedAt:snapshot.capturedAt||null});
  }
  return{coveredIds,cloneEvents,cloneObserved};
}
async function processBatch(env={},state={},fetchImpl=fetch,nowMs=Date.now()){
  const size=batchSize(env),batch=state.catalog.slice(state.cursor,state.cursor+size);if(!batch.length)return state;
  const clone=await resolveBatchFromClone(env,batch,nowMs),remaining=batch.filter(event=>!clone.coveredIds.has(eventKey(event)));
  const referenceReady=remaining.filter(event=>completePeerBookmakerCount(event)>=2),fallbackNeeded=remaining.filter(event=>completePeerBookmakerCount(event)<2),reference=await requestConsensusGroup(env,referenceReady,['Bet365'],'bet365_reference_only',false,fetchImpl,nowMs);
  const fallback=reference.rateLimited?{events:[],observedEvents:[],failures:[],requests:0,rateLimited:false,capabilityBlocked:false}:await requestConsensusGroup(env,fallbackNeeded,consensusBookmakers(env),'odds_api_io_multi_bookmaker_consensus',true,fetchImpl,nowMs);
  const analysisRecovery=fallback.capabilityBlocked&&!fallback.rateLimited?await requestConsensusGroup(env,fallbackNeeded,['Bet365'],'bet365_complete_market_analysis_recovery',false,fetchImpl,nowMs):{events:[],observedEvents:[],failures:[],requests:0,rateLimited:false,capabilityBlocked:false};
  const events=dedupeEvents([...clone.cloneEvents,...reference.events,...fallback.events,...analysisRecovery.events]),observed=mergeMarketAnalysisEvents([], [...clone.cloneObserved,...reference.observedEvents,...fallback.observedEvents,...analysisRecovery.observedEvents]),failures=[...reference.failures,...fallback.failures,...analysisRecovery.failures],rateLimited=reference.rateLimited||fallback.rateLimited||analysisRecovery.rateLimited,advanced=rateLimited?0:batch.length;
  state.acceptedEvents=dedupeEvents([...(state.acceptedEvents||[]),...events]);state.marketAnalysisEvents=mergeMarketAnalysisEvents(state.marketAnalysisEvents||[],observed);state.analysisSummary=summarizeMarketAnalysis(state.marketAnalysisEvents);state.failures=[...(state.failures||[]),...failures.filter(item=>!rateLimitedReason(item.reason))].slice(-MAX_CATALOG_EVENTS*3);state.cursor=Math.min(state.catalog.length,state.cursor+advanced);state.rateLimited=rateLimited;state.capabilityBlocked=false;state.retryAt=rateLimited?new Date(nowMs+60_000).toISOString():null;state.preflightBlocker=null;state.result=null;state.status=rateLimited?'rate_limited':state.cursor>=state.catalog.length?'finalizing':'pending';state.updatedAt=nowIso(nowMs);state.batches=[...(state.batches||[]),{at:state.updatedAt,stage:'complete_market_mixed_peer_consensus',requested:batch.length,cloneResolved:clone.coveredIds.size,referenceReady:referenceReady.length,fallbackNeeded:fallbackNeeded.length,examined:batch.length,advanced,accepted:events.length,providerRequests:reference.requests+fallback.requests+analysisRecovery.requests,rateLimited,retryingBatch:rateLimited,referenceCapabilityBlocked:reference.capabilityBlocked===true,fallbackCapabilityBlocked:fallback.capabilityBlocked===true,analysisRecoveryCapabilityBlocked:analysisRecovery.capabilityBlocked===true,quotesAnalyzed:Number(state.analysisSummary?.quotesAnalyzed||0),familiesAnalyzed:Object.keys(state.analysisSummary?.families||{}).length}].slice(-50);await writeState(env,state);return state;
}
function terminalNoPickBlocker(state={},pipelineResult={}){const pipelineBlocker=pipelineResult.blockers?.[0]||pipelineResult.metrics?.manualAudit?.intelligenceEvidence?.nearestError;if(pipelineBlocker)return pipelineBlocker;if(Number(state.analysisSummary?.positiveValueOpportunities||0)>0)return'VALUE_FOUND_BUT_DOWNSTREAM_EVIDENCE_BLOCKED';if(clean(state.peerDiscovery?.fallbackMode))return'NO_MULTI_PROVIDER_CONSENSUS_EVENTS';if(Number(state.peerDiscovery?.matchedEvents||0)===0)return'NO_CROSS_PROVIDER_FIXTURE_MATCHES';if(Number(state.peerDiscovery?.eventsWithTwoPeers||0)===0)return'NO_EVENTS_WITH_TWO_PEER_BOOKMAKERS';return'NO_VALID_PREMATCH_PICK';}
async function runManualPrematchAuditStep({env={},fetchImpl=fetch,nowMs=Date.now()}={}){let state=await readState(env);if(state?.version===VERSION&&state.status==='rate_limited'&&Date.parse(state.retryAt||'')>nowMs)return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};if(!state||state.version!==VERSION||state.initialized!==true||!Array.isArray(state.catalog))state=await initializeState(env,fetchImpl,nowMs);if(state.status==='completed')return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};if(state.status==='blocked'){state.status='pending';state.capabilityBlocked=false;state.completedAt=null;}if(state.status==='rate_limited'&&Date.parse(state.retryAt||'')>nowMs)return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};if(state.status==='rate_limited'){state.status=state.cursor>=state.catalog.length?'finalizing':'pending';state.rateLimited=false;state.retryAt=null;state.result=null;}state=await processBatch(env,state,fetchImpl,nowMs);if(state.status!=='finalizing')return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};const pipelineResult=await finalizePipeline(env,state,fetchImpl,Date.now());state.status='completed';state.updatedAt=nowIso();state.completedAt=state.updatedAt;state.result={ready:!!pipelineResult.bestPick,picksReadyForReview:Number(pipelineResult?.metrics?.picksReadyForReview||0),nearestBlocker:pipelineResult.bestPick?null:terminalNoPickBlocker(state,pipelineResult),eventsReceived:Number(pipelineResult.eventsReceived||0),opportunitiesAccepted:Number(pipelineResult.opportunitiesAccepted||0),opportunitiesRejected:Number(pipelineResult.opportunitiesRejected||0),comprehensivePositiveValue:Number(state.analysisSummary?.positiveValueOpportunities||0)};await writeState(env,state);return{state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult};}

export{GOVERNED_PREMATCH_MARKETS,VERSION,STATE_KEY,ANALYSIS_KEY,FEED_CACHE_KEY,MAX_CATALOG_EVENTS,DEFAULT_BATCH_SIZE,MAX_BATCH_SIZE,STATE_TTL_SECONDS,PEER_RATE_LIMIT_RETRY_MS,MAX_PREMATCH_HORIZON_MS,MADRID_TIME_ZONE,madridDateKey,compactCatalogEvent,dedupeEvents,reasonCounts,errorCounts,rateLimitedReason,capabilityReason,marketCoverage,mergeAllOdds,attachActivePeerOdds,completePeerBookmakerCount,peerCoverageSummary,discoveryErrors,peerAcquisitionBlocker,providerFallbackEligible,apiFootballFallbackEnabled,fetchApiFootballPeerFeed,readState,writeState,readAnalysis,writeAnalysis,publicManualPrematchAuditStatus,initializeState,attachBet365Reference,opportunityKey,mergeOpportunities,finalizePipeline,requestConsensusGroup,processBatch,terminalNoPickBlocker,runManualPrematchAuditStep,eventKey,resolveBatchFromClone,candidateFromPick,mapExactQuoteBlockerToAuditBlocker,buildFixtureTrace};
