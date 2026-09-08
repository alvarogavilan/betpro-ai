import {readBet365FootballMirrorIndex,readBet365FootballMirrorEvent} from '../ingestion/bet365-football-raw-mirror.js';
import normalizer from '../ingestion/bet365-market-normalizer.js';
import taxonomy from '../ingestion/prematch-market-taxonomy.js';
import comprehensive from './comprehensive-prematch-market-analysis.js';

const STATUS_KEY='operations:prematch-jornada-all-markets:status:v1';
const TTL_SECONDS=2*24*60*60;
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const isoDay=v=>{const ms=Date.parse(v||'');return Number.isFinite(ms)?new Date(ms).toISOString().slice(0,10):null;};
async function put(env,key,value){try{await store(env)?.put?.(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});}catch{}}
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function rawName(m={}){return text(m?.name??m?.market??m?.label)||'UNNAMED_MARKET';}
function analyzeSnapshot(snap={},nowMs=Date.now()){
  const rawMarkets=Array.isArray(snap.markets)?snap.markets:[];
  const normalized=normalizer.normalizeBet365MarketRows(rawMarkets,{bookmaker:'Bet365',timestamp:snap.payloadUpdatedAt||snap.capturedAt||null,context:{homeTeam:snap.homeTeam,awayTeam:snap.awayTeam}});
  const mappedByRaw=new Map();
  for(const market of rawMarkets){const name=rawName(market),family=normalizer.canonicalFamily(name,market?.group,market?.category);mappedByRaw.set(name,family||null);}
  const unmapped=[...mappedByRaw.entries()].filter(([,family])=>!family).map(([name])=>name);
  const identities=new Map();
  for(const quote of normalized){const id=taxonomy.marketIdentity(quote);if(!identities.has(id))identities.set(id,{identity:id,...taxonomy.marketDimensions(quote),autoEligible:taxonomy.autoEligibleMarketQuote(quote),selections:new Set(),quotes:0});const row=identities.get(id);row.quotes++;row.selections.add(text(quote.selection));}
  const identityRows=[...identities.values()].map(row=>{const required=taxonomy.requiredSelectionsForMarket(row);const complete=Array.isArray(required)&&required.every(sel=>row.selections.has(sel));return{...row,selections:[...row.selections],requiredSelections:required,complete};});
  const event={id:snap.eventId,competition:snap.competition,startsAt:snap.startsAt,homeTeam:snap.homeTeam,awayTeam:snap.awayTeam,odds:normalized};
  const marketAnalysis=comprehensive.summarizeMarketAnalysis([event]);
  const pipeline=typeof comprehensive.pipelineOpportunities==='function'?comprehensive.pipelineOpportunities(marketAnalysis):[];
  return {eventId:snap.eventId,competition:snap.competition,startsAt:snap.startsAt,day:isoDay(snap.startsAt),homeTeam:snap.homeTeam,awayTeam:snap.awayTeam,capturedAt:snap.capturedAt,payloadUpdatedAt:snap.payloadUpdatedAt,rawMarketCount:rawMarkets.length,mirrorDeclaredMarketCount:Number(snap.marketCount)||rawMarkets.length,rawCoverageComplete:rawMarkets.length===(Number(snap.marketCount)||rawMarkets.length),normalizedQuoteCount:normalized.length,mappedRawMarketCount:rawMarkets.length-unmapped.length,unmappedRawMarketCount:unmapped.length,unmappedRawMarkets:unmapped,marketFamilies:[...new Set(normalized.map(q=>taxonomy.canonicalMarketFamily(q.family||q.market)).filter(Boolean))].sort(),marketIdentities:identityRows,completeMarketIdentities:identityRows.filter(r=>r.complete).length,autoEligibleIdentities:identityRows.filter(r=>r.autoEligible).length,analysis:{version:marketAnalysis?.version||null,opportunities:(marketAnalysis?.opportunities||[]).slice(0,50),pipelineOpportunities:pipeline.slice(0,50),consensusOpportunities:Number(marketAnalysis?.consensusOpportunities)||0,independentBet365Candidates:Number(marketAnalysis?.independentBet365Candidates)||0},safety:{unsupportedMarketsRetained:true,noSilentDrop:true,pickGenerationEnabled:false,humanReviewRequired:true}};
}
async function buildPrematchJornadaAllMarkets(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now()),horizonHours=Math.max(1,Math.min(96,Number(options.horizonHours)||72)),until=nowMs+horizonHours*3600000,competitionNeedle=text(options.competition).toLowerCase();
  const index=await readBet365FootballMirrorIndex(env),rows=(Array.isArray(index?.events)?index.events:[]).filter(row=>{const start=Date.parse(row?.startsAt||'');if(!Number.isFinite(start)||start<=nowMs||start>until)return false;if(competitionNeedle&&!text(row?.competition).toLowerCase().includes(competitionNeedle))return false;return true;}).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
  const events=[];for(const row of rows){const snap=await readBet365FootballMirrorEvent(env,row.eventId);if(snap)events.push(analyzeSnapshot(snap,nowMs));}
  const unmappedRegistry=new Map();for(const event of events)for(const name of event.unmappedRawMarkets){const x=unmappedRegistry.get(name)||{name,count:0,eventIds:[]};x.count++;if(x.eventIds.length<20)x.eventIds.push(event.eventId);unmappedRegistry.set(name,x);}
  const groups={};for(const event of events){const key=`${event.competition||'UNKNOWN'}|${event.day||'UNKNOWN'}`;(groups[key]??=[]).push(event.eventId);}
  const report={schemaVersion:1,mode:'PREMATCH_JORNADA_ALL_MARKETS',generatedAt:new Date(nowMs).toISOString(),horizonHours,counts:{events:events.length,rawMarkets:events.reduce((s,e)=>s+e.rawMarketCount,0),normalizedQuotes:events.reduce((s,e)=>s+e.normalizedQuoteCount,0),completeMarketIdentities:events.reduce((s,e)=>s+e.completeMarketIdentities,0),autoEligibleIdentities:events.reduce((s,e)=>s+e.autoEligibleIdentities,0),unmappedRawMarkets:events.reduce((s,e)=>s+e.unmappedRawMarketCount,0),pipelineOpportunities:events.reduce((s,e)=>s+e.analysis.pipelineOpportunities.length,0)},groups,events,unmappedRegistry:[...unmappedRegistry.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),capability:{rawBet365AllMarketsForMirroredEvents:true,jornadaWide:true,allMappedFamiliesNormalized:true,unsupportedMarketsRetained:true,automaticValueAnalysisForEveryRawMarket:false,reason:'Some Bet365 raw markets still lack a calibrated sporting model or complete exact-selection parser. They are retained and surfaced, never silently discarded.'},safety:{automaticBetting:false,automaticApproval:false,pickGenerationEnabled:false,humanReviewRequired:true}};
  await put(env,STATUS_KEY,report);return report;
}
async function readPrematchJornadaAllMarketsStatus(env={}){return read(env,STATUS_KEY);}
export{STATUS_KEY,analyzeSnapshot,buildPrematchJornadaAllMarkets,readPrematchJornadaAllMarketsStatus};
export default{buildPrematchJornadaAllMarkets,readPrematchJornadaAllMarketsStatus};
