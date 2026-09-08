import {readBet365FootballMirrorIndex,readBet365FootballMirrorEvent} from '../ingestion/bet365-football-raw-mirror.js';
import normalizer from '../ingestion/bet365-market-normalizer.js';
import taxonomy from '../ingestion/prematch-market-taxonomy.js';
import comprehensiveAnalysis from './comprehensive-prematch-market-analysis.js';

const STATUS_KEY='operations:full-jornada-market-radar:status:v1';
const TTL_SECONDS=2*24*60*60;
const DEFAULT_HORIZON_HOURS=36;
const DEFAULT_MAX_EVENTS=100;
const MAX_QUOTE_AGE_SECONDS=900;
const MIN_ODDS=1.40;
const MIN_EDGE_PCT=1.5;
const MIN_EV_PCT=2.0;
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const finite=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
function ageSeconds(ts,nowMs=Date.now()){const ms=Date.parse(ts||'');return Number.isFinite(ms)&&nowMs>=ms?Math.floor((nowMs-ms)/1000):null;}
function rawName(m={}){return text(m?.name??m?.market??m?.label)||'UNKNOWN';}
function rowCount(m={}){if(Array.isArray(m.odds))return m.odds.length;if(Array.isArray(m.selections))return m.selections.length;if(Array.isArray(m.outcomes))return m.outcomes.length;if(m.odds&&typeof m.odds==='object')return 1;return 0;}
function familyForMarket(m={}){return normalizer.canonicalFamily(rawName(m),m?.group,m?.category)||null;}
function marketCoverage(snapshot={},quotes=[]){
 const byRaw=new Map();
 for(const market of Array.isArray(snapshot.markets)?snapshot.markets:[]){const name=rawName(market),family=familyForMarket(market),key=`${name}|${family||'UNMAPPED'}`;const row=byRaw.get(key)||{rawMarket:name,family,rawRows:0,normalizedQuotes:0,autoEligibleQuotes:0,analysisOnlyQuotes:0,periods:new Set(),lines:new Set(),players:new Set(),teams:new Set()};row.rawRows+=rowCount(market);byRaw.set(key,row);}
 for(const quote of quotes){const family=taxonomy.canonicalMarketFamily(quote.family||quote.market),raw=[...byRaw.values()].find(r=>r.family===family);if(!raw)continue;raw.normalizedQuotes++;if(taxonomy.autoEligibleMarketQuote(quote))raw.autoEligibleQuotes++;else if(taxonomy.analyzedMarketQuote(quote))raw.analysisOnlyQuotes++;if(quote.period)raw.periods.add(quote.period);if(finite(quote.line)!==null)raw.lines.add(Number(quote.line));if(quote.player)raw.players.add(text(quote.player));if(quote.team)raw.teams.add(text(quote.team));}
 return [...byRaw.values()].map(r=>({...r,periods:[...r.periods],lines:[...r.lines].sort((a,b)=>a-b),players:[...r.players].slice(0,20),teams:[...r.teams],coverageState:r.family?(r.autoEligibleQuotes>0?'AUTO_MODEL_ELIGIBLE':r.normalizedQuotes>0?'ANALYSIS_ONLY':'RECOGNIZED_BUT_UNNORMALIZED'):'RAW_UNMAPPED'}));
}
function quoteRows(snapshot={},nowMs=Date.now()){
 return normalizer.normalizeBet365MarketRows(Array.isArray(snapshot.markets)?snapshot.markets:[],{bookmaker:'Bet365',timestamp:snapshot.payloadUpdatedAt||snapshot.capturedAt||null,context:{homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam}}).map(q=>{const age=ageSeconds(q.timestamp||snapshot.capturedAt,nowMs);return{...q,quoteAgeSeconds:age,fresh:age!==null&&age<=MAX_QUOTE_AGE_SECONDS,analysisState:taxonomy.autoEligibleMarketQuote(q)?'AUTO_MODEL_ELIGIBLE':taxonomy.analyzedMarketQuote(q)?'ANALYSIS_ONLY':'UNSUPPORTED'};});
}
function rankPipelineRow(row={},nowMs=Date.now()){
 const odds=finite(row.odd??row.entryOdd??row.currentOdd),edgePct=finite(row.expectedEdge),evPct=finite(row.expectedValue),quoteAgeSeconds=ageSeconds(row.quoteTimestamp,nowMs);
 const blockers=[...(Array.isArray(row.reasonCodes)?row.reasonCodes:[]),...(Array.isArray(row.blockedReasons)?row.blockedReasons:[])];
 if(odds===null||odds<MIN_ODDS)blockers.push('ODDS_BELOW_MIN');
 if(quoteAgeSeconds===null||quoteAgeSeconds>MAX_QUOTE_AGE_SECONDS)blockers.push('QUOTE_STALE_OR_MISSING');
 if(edgePct===null||edgePct<MIN_EDGE_PCT)blockers.push('EDGE_BELOW_MIN');
 if(evPct===null||evPct<MIN_EV_PCT)blockers.push('EV_BELOW_MIN');
 const reasons=[...new Set(blockers.filter(Boolean))],governedReady=row.ruleStatus==='PASSED'&&reasons.length===0;
 const modelBacked=row.valueLane!=='BET365_INDEPENDENT'&&finite(row.modelProbabilityPct)!==null;
 let stage='BLOCKED';
 if(governedReady)stage='GOVERNED_REVIEW_READY';
 else if(modelBacked&&odds!==null&&quoteAgeSeconds!==null&&quoteAgeSeconds<=MAX_QUOTE_AGE_SECONDS)stage='MODELLED_NEAR_VALUE';
 else if(row.valueLane==='BET365_INDEPENDENT')stage='SPORTING_EVIDENCE_REQUIRED';
 const stageWeight={GOVERNED_REVIEW_READY:400,MODELLED_NEAR_VALUE:250,SPORTING_EVIDENCE_REQUIRED:150,BLOCKED:0}[stage]||0;
 const score=stageWeight+Math.max(-50,Math.min(100,Number(evPct)||0))*2+Math.max(-30,Math.min(50,Number(edgePct)||0))+Math.max(0,Math.min(100,Number(row.confidence)||0))*0.25+Math.max(0,Math.min(100,Number(row.dataQuality)||0))*0.15-Math.max(0,Math.min(900,Number(quoteAgeSeconds)||900))/90;
 return{rankScore:Math.round(score*100)/100,stage,governedReady,eventId:row.eventId,competition:row.competition,startsAt:row.kickoff||row.startTime,homeTeam:row.homeTeam,awayTeam:row.awayTeam,market:row.market,family:row.family,period:row.period,line:row.line,team:row.team,player:row.player,selection:row.selection,bet365Odd:odds,quoteTimestamp:row.quoteTimestamp,quoteAgeSeconds,modelProbabilityPct:finite(row.modelProbabilityPct),fairOdd:finite(row.fairOdd),expectedEdgePct:edgePct,expectedValuePct:evPct,confidence:finite(row.confidence),dataQuality:finite(row.dataQuality),risk:finite(row.risk),valueLane:row.valueLane,availableOdds:row.availableOdds||[],blockers:reasons,humanReviewRequired:true,automaticBetting:false};
}
function rankJornadaMarkets(pipeline=[],events=[],nowMs=Date.now()){
 const ranked=(Array.isArray(pipeline)?pipeline:[]).map(row=>rankPipelineRow(row,nowMs)).sort((a,b)=>b.rankScore-a.rankScore||Date.parse(a.startsAt||'')-Date.parse(b.startsAt||''));
 const coveredKeys=new Set(ranked.map(r=>`${r.eventId}|${r.family}|${r.period}|${r.line??''}`));
 const observational=[];
 for(const event of events)for(const market of event.marketCoverage||[]){const key=`${event.eventId}|${market.family||market.rawMarket}|||`;if(market.family&&[...coveredKeys].some(k=>k.startsWith(`${event.eventId}|${market.family}|`)))continue;observational.push({rankScore:market.coverageState==='AUTO_MODEL_ELIGIBLE'?100:market.coverageState==='ANALYSIS_ONLY'?60:20,stage:market.coverageState==='AUTO_MODEL_ELIGIBLE'?'PRICE_OR_MODEL_GATE_PENDING':market.coverageState,eventId:event.eventId,competition:event.competition,startsAt:event.startsAt,homeTeam:event.homeTeam,awayTeam:event.awayTeam,market:market.rawMarket,family:market.family,periods:market.periods,lines:market.lines,rawRows:market.rawRows,normalizedQuotes:market.normalizedQuotes,bet365Odd:null,modelProbabilityPct:null,expectedEdgePct:null,expectedValuePct:null,blockers:[market.coverageState==='RAW_UNMAPPED'?'MARKET_NORMALIZATION_NOT_SUPPORTED':market.coverageState==='ANALYSIS_ONLY'?'AUTOMATIC_MODEL_NOT_CALIBRATED':'NO_COMPLETE_PRICED_MODEL_ROW'],humanReviewRequired:true,automaticBetting:false});}
 return[...ranked,...observational].sort((a,b)=>b.rankScore-a.rankScore||Date.parse(a.startsAt||'')-Date.parse(b.startsAt||''));
}
async function putStatus(env,status){try{await store(env)?.put?.(STATUS_KEY,JSON.stringify(status),{expirationTtl:TTL_SECONDS});}catch{}return status;}
async function readFullJornadaMarketRadarStatus(env={}){try{const raw=await store(env)?.get?.(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function buildFullJornadaMarketRadar(env={},options={}){
 const nowMs=Number(options.nowMs??Date.now()),horizonHours=Math.max(1,Math.min(72,Number(options.horizonHours)||DEFAULT_HORIZON_HOURS)),maxEvents=Math.max(1,Math.min(200,Number(options.maxEvents)||DEFAULT_MAX_EVENTS)),index=await readBet365FootballMirrorIndex(env),rows=Array.isArray(index?.events)?index.events:[];
 const future=rows.filter(r=>{const t=Date.parse(r.startsAt||'');return Number.isFinite(t)&&t>nowMs&&t<=nowMs+horizonHours*3600000;}).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)).slice(0,maxEvents);
 const events=[],analysisEvents=[];
 for(const row of future){const snapshot=await readBet365FootballMirrorEvent(env,row.eventId);if(!snapshot)continue;const quotes=quoteRows(snapshot,nowMs),coverage=marketCoverage(snapshot,quotes),freshQuotes=quotes.filter(q=>q.fresh),families=[...new Set(quotes.map(q=>taxonomy.canonicalMarketFamily(q.family||q.market)).filter(Boolean))],unknown=coverage.filter(r=>!r.family),startsAt=snapshot.startsAt||row.startsAt||null;
   events.push({eventId:snapshot.eventId,competition:snapshot.competition,homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam,startsAt,capturedAt:snapshot.capturedAt,snapshotAgeSeconds:ageSeconds(snapshot.capturedAt,nowMs),rawMarketCount:Array.isArray(snapshot.markets)?snapshot.markets.length:0,normalizedQuoteCount:quotes.length,freshQuoteCount:freshQuotes.length,autoEligibleQuoteCount:quotes.filter(q=>q.analysisState==='AUTO_MODEL_ELIGIBLE').length,analysisOnlyQuoteCount:quotes.filter(q=>q.analysisState==='ANALYSIS_ONLY').length,unknownRawMarketCount:unknown.length,families,marketCoverage:coverage,quotes:freshQuotes.slice(0,300)});
   analysisEvents.push({id:snapshot.eventId,competition:snapshot.competition,startsAt,homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam,odds:freshQuotes});
 }
 const analysis=comprehensiveAnalysis.summarizeMarketAnalysis(analysisEvents),pipeline=(comprehensiveAnalysis.pipelineOpportunities?comprehensiveAnalysis.pipelineOpportunities(analysis):[]),ranking=rankJornadaMarkets(pipeline,events,nowMs),unknownNames=[...new Set(events.flatMap(e=>e.marketCoverage.filter(r=>!r.family).map(r=>r.rawMarket)))];
 const byEvent=new Map();for(const row of ranking){if(!byEvent.has(row.eventId))byEvent.set(row.eventId,[]);byEvent.get(row.eventId).push(row);}for(const event of events)event.rankedMarkets=(byEvent.get(event.eventId)||[]).slice(0,50);
 const ready=ranking.filter(r=>r.governedReady),modelled=ranking.filter(r=>r.stage==='MODELLED_NEAR_VALUE'),evidenceRequired=ranking.filter(r=>r.stage==='SPORTING_EVIDENCE_REQUIRED');
 const counts={events:events.length,rawMarkets:events.reduce((s,e)=>s+e.rawMarketCount,0),normalizedQuotes:events.reduce((s,e)=>s+e.normalizedQuoteCount,0),freshQuotes:events.reduce((s,e)=>s+e.freshQuoteCount,0),autoEligibleQuotes:events.reduce((s,e)=>s+e.autoEligibleQuoteCount,0),analysisOnlyQuotes:events.reduce((s,e)=>s+e.analysisOnlyQuoteCount,0),unknownRawMarkets:events.reduce((s,e)=>s+e.unknownRawMarketCount,0),provisionalPipelineRows:pipeline.length,rankedRows:ranking.length,governedReviewReady:ready.length,modelledNearValue:modelled.length,sportingEvidenceRequired:evidenceRequired.length};
 const report={schemaVersion:2,mode:'FULL_JORNADA_ALL_OBSERVED_MARKETS_RANKED',generatedAt:new Date(nowMs).toISOString(),horizonHours,mirrorUpdatedAt:index?.updatedAt||null,thresholds:{minOdds:MIN_ODDS,minEdgePct:MIN_EDGE_PCT,minExpectedValuePct:MIN_EV_PCT,maxQuoteAgeSeconds:MAX_QUOTE_AGE_SECONDS},counts,topOpportunity:ranking[0]||null,topGovernedReviewReady:ready.slice(0,20),topModelledNearValue:modelled.slice(0,20),topSportingEvidenceRequired:evidenceRequired.slice(0,20),ranking:ranking.slice(0,200),events,unknownRawMarketNames:unknownNames,analysisSummary:{eventsAnalyzed:analysis?.eventsAnalyzed||0,quotesAnalyzed:analysis?.quotesAnalyzed||0,families:analysis?.families||{},coverage:analysis?.coverage||[],exactConsensusCoverage:analysis?.exactConsensusCoverage||null,opportunities:(analysis?.opportunities||[]).slice(0,100),pipelineRows:pipeline.slice(0,100)},capability:{allObservedBet365MarketsInspected:true,wholeJornadaBatch:true,rankedByGovernedReadiness:true,fullBet365UiParityClaimed:false,modelProbabilityAvailableForEveryMarket:false,reason:'Every Bet365 market returned by the provider is inspected and ranked by its real evidence/model/price state; unsupported markets remain visible and blocked rather than fabricated.'},safety:{pickGenerationEnabled:false,humanReviewRequired:true,automaticBetting:false,thresholdsUnchanged:true,noMarketRankCanBypassModelOrEvidenceGates:true}};
 return putStatus(env,report);
}
export{STATUS_KEY,DEFAULT_HORIZON_HOURS,DEFAULT_MAX_EVENTS,MAX_QUOTE_AGE_SECONDS,MIN_ODDS,MIN_EDGE_PCT,MIN_EV_PCT,marketCoverage,quoteRows,rankPipelineRow,rankJornadaMarkets,buildFullJornadaMarketRadar,readFullJornadaMarketRadarStatus};
export default{buildFullJornadaMarketRadar,readFullJornadaMarketRadarStatus};
