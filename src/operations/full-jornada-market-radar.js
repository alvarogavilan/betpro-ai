import {readBet365FootballMirrorIndex,readBet365FootballMirrorEvent} from '../ingestion/bet365-football-raw-mirror.js';
import normalizer from '../ingestion/bet365-market-normalizer.js';
import taxonomy from '../ingestion/prematch-market-taxonomy.js';
import comprehensiveAnalysis from './comprehensive-prematch-market-analysis.js';

const STATUS_KEY='operations:full-jornada-market-radar:status:v1';
const TTL_SECONDS=2*24*60*60;
const DEFAULT_HORIZON_HOURS=36;
const DEFAULT_MAX_EVENTS=100;
const MAX_QUOTE_AGE_SECONDS=900;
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
 return normalizer.normalizeBet365MarketRows(Array.isArray(snapshot.markets)?snapshot.markets:[],{bookmaker:'Bet365',timestamp:snapshot.payloadUpdatedAt||snapshot.capturedAt||null,context:{homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam}}).map(q=>({...q,quoteAgeSeconds:ageSeconds(q.timestamp||snapshot.capturedAt,nowMs),fresh:ageSeconds(q.timestamp||snapshot.capturedAt,nowMs)!==null&&ageSeconds(q.timestamp||snapshot.capturedAt,nowMs)<=MAX_QUOTE_AGE_SECONDS,analysisState:taxonomy.autoEligibleMarketQuote(q)?'AUTO_MODEL_ELIGIBLE':taxonomy.analyzedMarketQuote(q)?'ANALYSIS_ONLY':'UNSUPPORTED'}));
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
 const analysis=comprehensiveAnalysis.summarizeMarketAnalysis(analysisEvents),pipeline=(comprehensiveAnalysis.pipelineOpportunities?comprehensiveAnalysis.pipelineOpportunities(analysis):[]),unknownNames=[...new Set(events.flatMap(e=>e.marketCoverage.filter(r=>!r.family).map(r=>r.rawMarket)))],counts={events:events.length,rawMarkets:events.reduce((s,e)=>s+e.rawMarketCount,0),normalizedQuotes:events.reduce((s,e)=>s+e.normalizedQuoteCount,0),freshQuotes:events.reduce((s,e)=>s+e.freshQuoteCount,0),autoEligibleQuotes:events.reduce((s,e)=>s+e.autoEligibleQuoteCount,0),analysisOnlyQuotes:events.reduce((s,e)=>s+e.analysisOnlyQuoteCount,0),unknownRawMarkets:events.reduce((s,e)=>s+e.unknownRawMarketCount,0),provisionalPipelineRows:pipeline.length};
 const report={schemaVersion:1,mode:'FULL_JORNADA_ALL_OBSERVED_MARKETS',generatedAt:new Date(nowMs).toISOString(),horizonHours,mirrorUpdatedAt:index?.updatedAt||null,counts,events,unknownRawMarketNames:unknownNames,analysisSummary:{eventsAnalyzed:analysis?.eventsAnalyzed||0,quotesAnalyzed:analysis?.quotesAnalyzed||0,families:analysis?.families||{},coverage:analysis?.coverage||[],exactConsensusCoverage:analysis?.exactConsensusCoverage||null,opportunities:(analysis?.opportunities||[]).slice(0,100),pipelineRows:pipeline.slice(0,100)},capability:{allObservedBet365MarketsInspected:true,allRecognizedMarketVariantsNormalized:true,wholeJornadaBatch:true,fullBet365UiParityClaimed:false,modelProbabilityAvailableForEveryMarket:false,reason:'Every Bet365 market returned by the provider is inspected; unsupported or unmapped markets are preserved and blocked rather than fabricated.'},safety:{pickGenerationEnabled:false,humanReviewRequired:true,automaticBetting:false,thresholdsUnchanged:true}};
 return putStatus(env,report);
}
export{STATUS_KEY,DEFAULT_HORIZON_HOURS,DEFAULT_MAX_EVENTS,MAX_QUOTE_AGE_SECONDS,marketCoverage,quoteRows,buildFullJornadaMarketRadar,readFullJornadaMarketRadarStatus};
export default{buildFullJornadaMarketRadar,readFullJornadaMarketRadarStatus};
