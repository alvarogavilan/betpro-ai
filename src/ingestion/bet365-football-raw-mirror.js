import { recordBet365MarketOpenings } from './bet365-opening-market-ledger.js';

const INDEX_KEY='operations:bet365-football-raw-mirror:index:v1';
const EVENT_PREFIX='operations:bet365-football-raw-mirror:event:v1:';
const STATUS_KEY='operations:bet365-football-raw-mirror:status:v1';
const MAX_INDEX_EVENTS=500;
const TTL_SECONDS=7*24*60*60;

const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;

function bet365Markets(payload={}){
  const books=payload?.bookmakers||{};
  const key=Object.keys(books).find(name=>text(name).toLowerCase()==='bet365');
  return key&&Array.isArray(books[key])?books[key]:[];
}

function snapshot(payload={},identity={},nowMs=Date.now()){
  const markets=bet365Markets(payload);
  const eventId=text(payload.id||payload.eventId||identity.id||identity.eventId);
  return {
    schemaVersion:1,
    source:'odds-api.io',
    bookmaker:'Bet365',
    sport:'football',
    eventId,
    competition:text(payload?.league?.name||payload?.league||payload?.competition||identity.competition),
    homeTeam:text(payload.home||payload.homeTeam||identity.homeTeam||identity.home),
    awayTeam:text(payload.away||payload.awayTeam||identity.awayTeam||identity.away),
    startsAt:payload.date||payload.startsAt||identity.startsAt||identity.date||null,
    status:text(payload.status||identity.status)||null,
    capturedAt:new Date(nowMs).toISOString(),
    payloadUpdatedAt:payload.updatedAt||payload.timestamp||null,
    marketCount:markets.length,
    rawMarketNames:markets.map(m=>text(m?.name??m?.market??m?.label)).filter(Boolean),
    markets
  };
}

async function readJson(kv,key){
  try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}
}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}

async function persistBet365FootballRawPayload(env={},payload={},identity={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.put)throw new Error('bet365_football_mirror_store_unavailable');
  const snap=snapshot(payload,identity,nowMs);
  if(!snap.eventId)throw new Error('bet365_football_mirror_event_id_missing');
  const key=`${EVENT_PREFIX}${encodeURIComponent(snap.eventId)}`;
  const previous=await readJson(kv,key);
  const changed=!previous||JSON.stringify(previous.markets)!==JSON.stringify(snap.markets);
  const openingLedger=await recordBet365MarketOpenings(env,snap,nowMs).catch(error=>({ok:false,reason:text(error?.message||error)}));
  await putJson(kv,key,snap);
  const current=await readJson(kv,INDEX_KEY);
  const rows=Array.isArray(current?.events)?current.events:[];
  const next=[{
    eventId:snap.eventId,
    competition:snap.competition,
    homeTeam:snap.homeTeam,
    awayTeam:snap.awayTeam,
    startsAt:snap.startsAt,
    status:snap.status,
    capturedAt:snap.capturedAt,
    marketCount:snap.marketCount,
    changed,
    newMarkets:Number(openingLedger?.newMarkets)||0,
    changedMarkets:Number(openingLedger?.changedMarkets)||0
  },...rows.filter(row=>text(row?.eventId)!==snap.eventId)].slice(0,MAX_INDEX_EVENTS);
  await putJson(kv,INDEX_KEY,{schemaVersion:1,updatedAt:snap.capturedAt,events:next});
  return {eventId:snap.eventId,marketCount:snap.marketCount,changed,newMarkets:Number(openingLedger?.newMarkets)||0,changedMarkets:Number(openingLedger?.changedMarkets)||0,rawMarketNames:snap.rawMarketNames};
}

async function readBet365FootballMirrorIndex(env={}){return readJson(store(env),INDEX_KEY);}
async function readBet365FootballMirrorEvent(env={},eventId){return readJson(store(env),`${EVENT_PREFIX}${encodeURIComponent(text(eventId))}`);}
async function writeBet365FootballMirrorStatus(env={},status={}){const kv=store(env);if(!kv?.put)return false;return putJson(kv,STATUS_KEY,status);}
async function readBet365FootballMirrorStatus(env={}){return readJson(store(env),STATUS_KEY);}

export {INDEX_KEY,EVENT_PREFIX,STATUS_KEY,MAX_INDEX_EVENTS,TTL_SECONDS,bet365Markets,snapshot,persistBet365FootballRawPayload,readBet365FootballMirrorIndex,readBet365FootballMirrorEvent,writeBet365FootballMirrorStatus,readBet365FootballMirrorStatus};
export default {persistBet365FootballRawPayload,readBet365FootballMirrorIndex,readBet365FootballMirrorEvent,writeBet365FootballMirrorStatus,readBet365FootballMirrorStatus};
