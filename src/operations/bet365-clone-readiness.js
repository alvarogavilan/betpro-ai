import { readBet365FootballMirrorIndex, readBet365FootballMirrorStatus } from '../ingestion/bet365-football-raw-mirror.js';
import { readBet365WebSocketCapability } from '../ingestion/odds-api-io-bet365-websocket-capability.js';
import { readBet365OpeningIndex } from '../ingestion/bet365-opening-market-ledger.js';

const num=value=>Number.isFinite(Number(value))?Number(value):0;

async function buildBet365CloneReadiness(env={}){
  const [mirrorIndex,mirrorStatus,websocket,openings]=await Promise.all([
    readBet365FootballMirrorIndex(env),
    readBet365FootballMirrorStatus(env),
    readBet365WebSocketCapability(env),
    readBet365OpeningIndex(env)
  ]);
  const mirrorEvents=Array.isArray(mirrorIndex?.events)?mirrorIndex.events:[];
  const mirrorMarkets=mirrorEvents.reduce((sum,row)=>sum+num(row?.marketCount),0);
  const openingEvents=Array.isArray(openings?.events)?openings.events:[];
  const restReady=mirrorEvents.length>0&&mirrorMarkets>0;
  const websocketReady=websocket?.enabled===true&&websocket?.ok===true;
  const openingLedgerReady=openingEvents.length>0;
  const blockers=[];
  if(!restReady)blockers.push('BET365_RAW_MIRROR_EMPTY_OR_UNPROVEN');
  if(!websocketReady)blockers.push('BET365_WEBSOCKET_UNPROVEN_OR_DISABLED');
  if(!openingLedgerReady)blockers.push('BET365_OPENING_LEDGER_EMPTY_OR_UNPROVEN');
  return {
    ok:true,
    mode:'BET365_CLONE_READINESS',
    bookmaker:'Bet365',
    sport:'football',
    cloneReady:blockers.length===0,
    blockers,
    evidence:{
      rest:{ready:restReady,events:mirrorEvents.length,totalMarkets:mirrorMarkets,updatedAt:mirrorIndex?.updatedAt||mirrorStatus?.finishedAt||mirrorStatus?.updatedAt||null,lastCycleOk:mirrorStatus?.ok===true},
      websocket:{ready:websocketReady,checkedAt:websocket?.checkedAt||null,latencyMs:websocket?.latencyMs??null,marketsRequested:websocket?.marketsRequested||[],reason:websocket?.reason||null},
      openings:{ready:openingLedgerReady,eventsTracked:openingEvents.length,updatedAt:openings?.updatedAt||null}
    },
    policy:'FAIL_CLOSED: clone data must not be treated as proven-ready until REST mirror, WebSocket capability and opening ledger all have real persisted evidence.'
  };
}

export {buildBet365CloneReadiness};
export default {buildBet365CloneReadiness};
