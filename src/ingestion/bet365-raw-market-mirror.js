'use strict';

const INDEX_KEY='operations:bet365-raw-market-mirror:index:v1';
const EVENT_PREFIX='operations:bet365-raw-market-mirror:event:v1:';
const MAX_INDEX_EVENTS=500;
const DEFAULT_TTL_SECONDS=3*24*60*60;

function clean(v){return String(v??'').trim();}
function sportOf(payload={}){return clean(payload?.sport?.slug||payload?.sport?.name||payload?.sport||payload?.sportKey||'unknown').toLowerCase();}
function eventIdOf(payload={}){return clean(payload.id||payload.eventId||payload.fixtureId);}
function bookmakerMarkets(payload={}){
  const books=payload.bookmakers||{};
  const key=Object.keys(books).find(k=>clean(k).toLowerCase()==='bet365');
  return key&&Array.isArray(books[key])?books[key]:[];
}
function marketFingerprint(market={}){
  return JSON.stringify({name:market.name??market.market??market.label??null,period:market.period??market.segment??market.timeframe??null,group:market.group??market.category??null,updatedAt:market.updatedAt??market.timestamp??null,odds:market.odds??market.selections??market.outcomes??null});
}
function snapshotFromPayload(payload={},nowMs=Date.now()){
  const markets=bookmakerMarkets(payload);
  return {
    schemaVersion:1,
    source:'odds-api.io',
    bookmaker:'Bet365',
    eventId:eventIdOf(payload),
    sport:sportOf(payload),
    league:clean(payload?.league?.name||payload?.league||payload?.competition),
    home:clean(payload.home||payload.homeTeam),
    away:clean(payload.away||payload.awayTeam),
    eventDate:payload.date||payload.startsAt||null,
    capturedAt:new Date(nowMs).toISOString(),
    payloadUpdatedAt:payload.updatedAt||payload.timestamp||null,
    marketCount:markets.length,
    rawMarketNames:markets.map(m=>clean(m.name??m.market??m.label)).filter(Boolean),
    marketFingerprints:markets.map(marketFingerprint),
    markets
  };
}
function eventKey(snapshot={}){return `${EVENT_PREFIX}${clean(snapshot.sport)||'unknown'}:${clean(snapshot.eventId)||'unknown'}`;}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch(_){return null;}}
async function writeJson(store,key,value,ttlSeconds=DEFAULT_TTL_SECONDS){if(!store?.put)return;await store.put(key,JSON.stringify(value),{expirationTtl:ttlSeconds});}
async function persistRawBet365Payload(env={},payload={},options={}){
  const store=env.LIVE_KV||env.BETPRO_MEMORY;
  if(!store?.put)throw new Error('bet365_raw_mirror_store_unavailable');
  const snapshot=snapshotFromPayload(payload,options.nowMs??Date.now());
  if(!snapshot.eventId)throw new Error('bet365_raw_mirror_event_id_missing');
  const key=eventKey(snapshot);
  const previous=await readJson(store,key);
  const changed=!previous||JSON.stringify(previous.marketFingerprints)!==JSON.stringify(snapshot.marketFingerprints);
  await writeJson(store,key,snapshot,options.ttlSeconds||DEFAULT_TTL_SECONDS);
  const currentIndex=await readJson(store,INDEX_KEY);
  const rows=Array.isArray(currentIndex?.events)?currentIndex.events:[];
  const filtered=rows.filter(r=>!(r.eventId===snapshot.eventId&&r.sport===snapshot.sport));
  filtered.unshift({eventId:snapshot.eventId,sport:snapshot.sport,league:snapshot.league,home:snapshot.home,away:snapshot.away,eventDate:snapshot.eventDate,capturedAt:snapshot.capturedAt,marketCount:snapshot.marketCount,changed});
  const index={schemaVersion:1,updatedAt:snapshot.capturedAt,events:filtered.slice(0,MAX_INDEX_EVENTS)};
  await writeJson(store,INDEX_KEY,index,options.ttlSeconds||DEFAULT_TTL_SECONDS);
  return {key,changed,marketCount:snapshot.marketCount,rawMarketNames:snapshot.rawMarketNames,snapshot};
}
async function readRawBet365Event(env={},sport,eventId){const store=env.LIVE_KV||env.BETPRO_MEMORY;return readJson(store,`${EVENT_PREFIX}${clean(sport).toLowerCase()||'unknown'}:${clean(eventId)}`);}
async function readRawBet365Index(env={}){const store=env.LIVE_KV||env.BETPRO_MEMORY;return readJson(store,INDEX_KEY);}

module.exports={INDEX_KEY,EVENT_PREFIX,MAX_INDEX_EVENTS,DEFAULT_TTL_SECONDS,snapshotFromPayload,eventKey,persistRawBet365Payload,readRawBet365Event,readRawBet365Index};
