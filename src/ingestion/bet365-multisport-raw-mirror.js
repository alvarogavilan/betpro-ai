import { recordBet365MultisportOpenings } from './bet365-multisport-opening-ledger.js';
const PREFIX='operations:bet365-multisport-raw-mirror:v1:';
const TTL_SECONDS=7*24*60*60;
const MAX_INDEX_EVENTS=500;
const text=value=>String(value??'').trim();
const safe=value=>encodeURIComponent(text(value).toLowerCase().replace(/[^a-z0-9._-]+/g,'-'));
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function bet365Markets(payload={}){const books=payload?.bookmakers||{};const key=Object.keys(books).find(name=>text(name).toLowerCase()==='bet365');return key&&Array.isArray(books[key])?books[key]:[];}
function normalizeSport(payload={},identity={}){const raw=payload?.sport?.slug||payload?.sport?.name||payload.sportName||payload?.league?.sport?.slug||payload?.league?.sport||identity.sport||identity.sportName;return text(raw).toLowerCase();}
function explicitSeriesFormat(payload={},identity={}){
  const raw=payload.seriesFormat??payload.series_format??payload.bestOf??payload.best_of??payload.bo??payload.matchFormat??payload.match_format??payload.format??identity.seriesFormat??identity.series_format??identity.bestOf??identity.best_of??identity.bo??identity.matchFormat??identity.match_format??identity.format;
  return raw===undefined||raw===null||text(raw)===''?null:raw;
}
function participantId(payload={},identity={},side='home'){
  const raw=side==='home'?(payload.homeId??payload.home_id??payload?.home?.id??identity.homeId??identity.home_id??identity?.home?.id):(payload.awayId??payload.away_id??payload?.away?.id??identity.awayId??identity.away_id??identity?.away?.id);
  return text(raw)||null;
}
function snapshot(payload={},identity={},nowMs=Date.now()){
  const markets=bet365Markets(payload),sport=normalizeSport(payload,identity),eventId=text(payload.id||payload.eventId||identity.id||identity.eventId);
  const scores=payload?.scores??identity?.scores??null,clock=payload?.clock??identity?.clock??null,homeId=participantId(payload,identity,'home'),awayId=participantId(payload,identity,'away');
  return{schemaVersion:5,source:'odds-api.io',bookmaker:'Bet365',sport,eventId,competition:text(payload?.league?.name||payload?.league||payload?.competition||identity.competition),homeTeam:text(payload.home||payload.homeTeam||identity.homeTeam||identity.home),awayTeam:text(payload.away||payload.awayTeam||identity.awayTeam||identity.away),homeId,awayId,startsAt:payload.date||payload.startsAt||identity.startsAt||identity.date||null,status:text(payload.status||identity.status)||null,scores,clock,seriesFormatRaw:explicitSeriesFormat(payload,identity),capturedAt:new Date(nowMs).toISOString(),payloadUpdatedAt:payload.updatedAt||payload.timestamp||null,marketCount:markets.length,rawMarketNames:markets.map(m=>text(m?.name??m?.market??m?.label)).filter(Boolean),markets};
}
function eventKey(sport,eventId){return`${PREFIX}${safe(sport)}:event:${encodeURIComponent(text(eventId))}`;}
function indexKey(sport){return`${PREFIX}${safe(sport)}:index`;}
function statusKey(sport){return`${PREFIX}${safe(sport)}:status`;}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}
async function persistBet365MultisportRawPayload(env={},payload={},identity={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.put)throw new Error('bet365_multisport_mirror_store_unavailable');const snap=snapshot(payload,identity,nowMs);if(!snap.sport)throw new Error('bet365_multisport_mirror_sport_missing');if(!snap.eventId)throw new Error('bet365_multisport_mirror_event_id_missing');
  const key=eventKey(snap.sport,snap.eventId),previous=await readJson(kv,key),changed=!previous||JSON.stringify(previous.markets)!==JSON.stringify(snap.markets),openingLedger=await recordBet365MultisportOpenings(env,snap,nowMs).catch(error=>({ok:false,reason:text(error?.message||error)}));await putJson(kv,key,snap);
  const current=await readJson(kv,indexKey(snap.sport)),rows=Array.isArray(current?.events)?current.events:[],row={eventId:snap.eventId,competition:snap.competition,homeTeam:snap.homeTeam,awayTeam:snap.awayTeam,homeId:snap.homeId,awayId:snap.awayId,startsAt:snap.startsAt,status:snap.status,scores:snap.scores,clock:snap.clock,seriesFormatRaw:snap.seriesFormatRaw,capturedAt:snap.capturedAt,marketCount:snap.marketCount,changed,newMarkets:Number(openingLedger?.newMarkets)||0,changedMarkets:Number(openingLedger?.changedMarkets)||0};await putJson(kv,indexKey(snap.sport),{schemaVersion:5,sport:snap.sport,updatedAt:snap.capturedAt,events:[row,...rows.filter(item=>text(item.eventId)!==snap.eventId)].slice(0,MAX_INDEX_EVENTS)});return{sport:snap.sport,eventId:snap.eventId,homeId:snap.homeId,awayId:snap.awayId,marketCount:snap.marketCount,changed,newMarkets:Number(openingLedger?.newMarkets)||0,changedMarkets:Number(openingLedger?.changedMarkets)||0,rawMarketNames:snap.rawMarketNames,scores:snap.scores,clock:snap.clock};
}
async function readBet365MultisportMirrorIndex(env={},sport){return readJson(store(env),indexKey(sport));}
async function readBet365MultisportMirrorEvent(env={},sport,eventId){return readJson(store(env),eventKey(sport,eventId));}
async function writeBet365MultisportMirrorStatus(env={},sport,status={}){return putJson(store(env),statusKey(sport),status);}
async function readBet365MultisportMirrorStatus(env={},sport){return readJson(store(env),statusKey(sport));}
export{PREFIX,TTL_SECONDS,MAX_INDEX_EVENTS,bet365Markets,normalizeSport,explicitSeriesFormat,participantId,snapshot,persistBet365MultisportRawPayload,readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent,writeBet365MultisportMirrorStatus,readBet365MultisportMirrorStatus};
export default{persistBet365MultisportRawPayload,readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent,writeBet365MultisportMirrorStatus,readBet365MultisportMirrorStatus};
