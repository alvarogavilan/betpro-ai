import {readBet365FootballMirrorIndex,readBet365FootballMirrorStatus} from '../ingestion/bet365-football-raw-mirror.js';
import {readBet365MultisportMirrorIndex,readBet365MultisportMirrorStatus} from '../ingestion/bet365-multisport-raw-mirror.js';
import {readBet365OpeningIndex} from '../ingestion/bet365-opening-market-ledger.js';
import {readBet365MultisportOpeningIndex} from '../ingestion/bet365-multisport-opening-ledger.js';

const text=v=>String(v??'').trim();
const rows=index=>Array.isArray(index?.events)?index.events:[];
const STALE_AFTER_MS=24*60*60*1000;

function distinctCount(values){return new Set(values.filter(Boolean)).size;}

function sportLedger(index,status,openingIndex,nowMs){
  const eventRows=rows(index),openingRows=rows(openingIndex);
  const staleCutoff=nowMs-STALE_AFTER_MS;
  const stale=eventRows.filter(row=>{const ts=Date.parse(row?.capturedAt||'');return Number.isFinite(ts)&&ts<staleCutoff;});
  const emptyMarkets=eventRows.filter(row=>Number(row?.marketCount||0)===0);
  return{
    eventsTracked:eventRows.length,
    marketsIndexed:eventRows.reduce((sum,row)=>sum+Number(row?.marketCount||0),0),
    distinctCompetitions:distinctCount(eventRows.map(row=>text(row?.competition))),
    liveEvents:eventRows.filter(row=>text(row?.status).toLowerCase()==='live').length,
    pendingEvents:eventRows.filter(row=>text(row?.status).toLowerCase()==='pending').length,
    lastCapturedAt:index?.updatedAt||null,
    latestCycle:status?{at:status.at||null,catalogRequests:Number(status.catalogRequests)||0,oddsBatchRequests:Number(status.oddsBatchRequests)||0,eventsDiscovered:Number(status.eventsDiscovered)||0,eventsPersisted:Number(status.eventsPersisted)||0,totalMarketsPersisted:Number(status.totalMarketsPersisted)||0,failures:Number(status.failures)||0}:null,
    openings:{eventsTracked:openingRows.length,newMarketsThisCapture:openingRows.reduce((sum,row)=>sum+Number(row?.newMarkets||0),0),changedMarketsThisCapture:openingRows.reduce((sum,row)=>sum+Number(row?.changedMarkets||0),0)},
    gaps:{eventsWithZeroMarkets:emptyMarkets.length,eventsStaleOver24h:stale.length,staleSample:stale.slice(0,10).map(row=>({eventId:row.eventId,competition:row.competition,homeTeam:row.homeTeam,awayTeam:row.awayTeam,capturedAt:row.capturedAt}))}
  };
}

async function buildBet365CoverageLedger(env={},{nowMs=Date.now()}={}){
  const [footballIndex,footballStatus,footballOpenings,esportsIndex,esportsStatus,esportsOpenings,ttIndex,ttStatus,ttOpenings]=await Promise.all([
    readBet365FootballMirrorIndex(env),readBet365FootballMirrorStatus(env),readBet365OpeningIndex(env),
    readBet365MultisportMirrorIndex(env,'esports'),readBet365MultisportMirrorStatus(env,'esports'),readBet365MultisportOpeningIndex(env,'esports'),
    readBet365MultisportMirrorIndex(env,'table-tennis'),readBet365MultisportMirrorStatus(env,'table-tennis'),readBet365MultisportOpeningIndex(env,'table-tennis')
  ]);
  const sports={
    football:sportLedger(footballIndex,footballStatus,footballOpenings,nowMs),
    esports:sportLedger(esportsIndex,esportsStatus,esportsOpenings,nowMs),
    tableTennis:sportLedger(ttIndex,ttStatus,ttOpenings,nowMs)
  };
  const totals={
    eventsTracked:sports.football.eventsTracked+sports.esports.eventsTracked+sports.tableTennis.eventsTracked,
    marketsIndexed:sports.football.marketsIndexed+sports.esports.marketsIndexed+sports.tableTennis.marketsIndexed,
    distinctCompetitions:sports.football.distinctCompetitions+sports.esports.distinctCompetitions+sports.tableTennis.distinctCompetitions,
    requestsLastCycle:(sports.football.latestCycle?sports.football.latestCycle.catalogRequests+sports.football.latestCycle.oddsBatchRequests:0)
      +(sports.esports.latestCycle?sports.esports.latestCycle.catalogRequests+sports.esports.latestCycle.oddsBatchRequests:0)
      +(sports.tableTennis.latestCycle?sports.tableTennis.latestCycle.catalogRequests+sports.tableTennis.latestCycle.oddsBatchRequests:0),
    eventsStaleOver24h:sports.football.gaps.eventsStaleOver24h+sports.esports.gaps.eventsStaleOver24h+sports.tableTennis.gaps.eventsStaleOver24h,
    eventsWithZeroMarkets:sports.football.gaps.eventsWithZeroMarkets+sports.esports.gaps.eventsWithZeroMarkets+sports.tableTennis.gaps.eventsWithZeroMarkets
  };
  return{schemaVersion:1,generatedAt:new Date(nowMs).toISOString(),source:'kv_index_aggregation_zero_new_provider_cost',sports,totals,safety:{private:true,readOnly:true,providerCalls:false}};
}

export{buildBet365CoverageLedger};
export default{buildBet365CoverageLedger};
