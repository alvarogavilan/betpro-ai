import { recordBet365MultisportOpenings } from './bet365-multisport-opening-ledger.js';
const PREFIX='operations:bet365-multisport-raw-mirror:v1:';
const TTL_SECONDS=7*24*60*60;
const MAX_INDEX_EVENTS=500;
const text=value=>String(value??'').trim();
const lower=value=>text(value).toLowerCase();
const num=value=>{if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;};
const safe=value=>encodeURIComponent(text(value).toLowerCase().replace(/[^a-z0-9._-]+/g,'-'));
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function bet365Markets(payload={}){const books=payload?.bookmakers||{};const key=Object.keys(books).find(name=>text(name).toLowerCase()==='bet365');return key&&Array.isArray(books[key])?books[key]:[];}
// 2026-09-15 (real CEO report: two table-tennis picks were auto-published where the Totals line
// shown did not match the real Bet365 line -- e.g. "Under 92.5" published for a match where Bet365
// actually showed 77.5). Investigation found two independently-scheduled fetchers
// (bet365-table-tennis-prematch-mirror.js and rapid-sports-prematch-mirror.js) write into this
// SAME KV event key for table tennis via different odds-api.io query parameters, with a plain
// last-write-wins overwrite and zero record of whether the two ever actually agreed. Rather than
// guess at a numeric plausibility bound (real observed table-tennis Totals lines legitimately span
// ~40 to ~100+ depending on match/session length, so no fixed range would have caught 92.5 as
// implausible), this records a precise, non-heuristic fact on every write: did this event's own
// Totals/Spread line, for the same marketName+direction, actually change value since the
// immediately preceding capture -- and from which fetcher/source. A genuine line move is normal;
// the point is that NOTHING recorded this before, so a real mismatch could only ever be diagnosed
// after the fact by guessing, exactly what happened here. Now every future report can be checked
// in seconds against real, persisted evidence instead of reconstructed from memory.
function directionOf(selection=''){const s=lower(selection);if(s.startsWith('over'))return'OVER';if(s.startsWith('under'))return'UNDER';return null;}
function marketRowName(row={}){return text(row?.name??row?.market??row?.label);}
function marketRowSelections(row={}){return Array.isArray(row?.odds)?row.odds:Array.isArray(row?.selections)?row.selections:[];}
// Mirrors rapid-sports-history-warehouse.js's selectionLine(): a raw row's line is not always its
// own explicit numeric field -- odds-api.io sometimes only embeds it in the selection text itself
// (e.g. {selection:"Over 92.5"} with no separate `line`/`hdp`/`max` field at all).
function selectionEmbeddedLine(selection=''){const m=text(selection).match(/(?:over|under)\s*([\d.]+)/i);return m?num(m[1]):null;}
function totalsLinesByKey(markets=[]){
  const byKey=new Map();
  for(const row of markets){
    const marketName=marketRowName(row);
    for(const selectionRow of marketRowSelections(row)){
      const selectionText=text(selectionRow?.selection??selectionRow?.name),direction=directionOf(selectionText);
      if(!direction)continue;
      const line=num(selectionRow?.line??selectionRow?.hdp??selectionRow?.max)??selectionEmbeddedLine(selectionText);
      if(line===null)continue;
      const key=`${lower(marketName)}::${direction}`;
      if(!byKey.has(key))byKey.set(key,{marketName,direction,line});
    }
  }
  return byKey;
}
function computeLineMovements(previousMarkets=[],newMarkets=[]){
  const previous=totalsLinesByKey(previousMarkets),current=totalsLinesByKey(newMarkets),movements=[];
  for(const[key,entry]of current){
    const prior=previous.get(key);
    if(prior&&Math.abs(prior.line-entry.line)>1e-9)movements.push({marketName:entry.marketName,direction:entry.direction,previousLine:prior.line,newLine:entry.line});
  }
  return movements;
}
// A plain string `payload.sport` (e.g. 'table-tennis', 'esports', or this test file's own
// 'basketball'/'tennis' fixtures) used to be silently skipped here -- `payload?.sport?.slug` and
// `payload?.sport?.name` both read as undefined off a string, so the function fell all the way
// through to `identity.sport`. Production never noticed because every real caller also duplicates
// the sport onto `identity.sport`, but any caller that only sets it on `payload.sport` (a plain
// string is a completely valid raw payload shape, not a malformed one) had no way to be recognized.
function normalizeSport(payload={},identity={}){const raw=payload?.sport?.slug||payload?.sport?.name||(typeof payload?.sport==='string'&&payload.sport?payload.sport:null)||payload.sportName||payload?.league?.sport?.slug||payload?.league?.sport||identity.sport||identity.sportName;return text(raw).toLowerCase();}
function explicitSeriesFormat(payload={},identity={}){
  const raw=payload.seriesFormat??payload.series_format??payload.bestOf??payload.best_of??payload.bo??payload.matchFormat??payload.match_format??payload.format??identity.seriesFormat??identity.series_format??identity.bestOf??identity.best_of??identity.bo??identity.matchFormat??identity.match_format??identity.format;
  return raw===undefined||raw===null||text(raw)===''?null:raw;
}
function participantId(payload={},identity={},side='home'){
  const raw=side==='home'?(payload.homeId??payload.home_id??payload?.home?.id??identity.homeId??identity.home_id??identity?.home?.id):(payload.awayId??payload.away_id??payload?.away?.id??identity.awayId??identity.away_id??identity?.away?.id);
  return text(raw)||null;
}
function snapshot(payload={},identity={},nowMs=Date.now(),fetcherSource=null){
  const markets=bet365Markets(payload),sport=normalizeSport(payload,identity),eventId=text(payload.id||payload.eventId||identity.id||identity.eventId);
  const scores=payload?.scores??identity?.scores??null,clock=payload?.clock??identity?.clock??null,homeId=participantId(payload,identity,'home'),awayId=participantId(payload,identity,'away');
  return{schemaVersion:6,source:'odds-api.io',fetcherSource:text(fetcherSource)||null,bookmaker:'Bet365',sport,eventId,competition:text(payload?.league?.name||payload?.league||payload?.competition||identity.competition),homeTeam:text(payload.home||payload.homeTeam||identity.homeTeam||identity.home),awayTeam:text(payload.away||payload.awayTeam||identity.awayTeam||identity.away),homeId,awayId,startsAt:payload.date||payload.startsAt||identity.startsAt||identity.date||null,status:text(payload.status||identity.status)||null,scores,clock,seriesFormatRaw:explicitSeriesFormat(payload,identity),capturedAt:new Date(nowMs).toISOString(),payloadUpdatedAt:payload.updatedAt||payload.timestamp||null,marketCount:markets.length,rawMarketNames:markets.map(m=>text(m?.name??m?.market??m?.label)).filter(Boolean),markets};
}
function eventKey(sport,eventId){return`${PREFIX}${safe(sport)}:event:${encodeURIComponent(text(eventId))}`;}
function indexKey(sport){return`${PREFIX}${safe(sport)}:index`;}
function statusKey(sport){return`${PREFIX}${safe(sport)}:status`;}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}
async function persistBet365MultisportRawPayload(env={},payload={},identity={},nowMs=Date.now(),options={}){
  const kv=store(env);if(!kv?.put)throw new Error('bet365_multisport_mirror_store_unavailable');const snap=snapshot(payload,identity,nowMs,options?.source);if(!snap.sport)throw new Error('bet365_multisport_mirror_sport_missing');if(!snap.eventId)throw new Error('bet365_multisport_mirror_event_id_missing');
  const key=eventKey(snap.sport,snap.eventId),previous=await readJson(kv,key),changed=!previous||JSON.stringify(previous.markets)!==JSON.stringify(snap.markets),lineMovements=computeLineMovements(previous?.markets||[],snap.markets),openingLedger=await recordBet365MultisportOpenings(env,snap,nowMs).catch(error=>({ok:false,reason:text(error?.message||error)}));
  const snapWithMovements={...snap,lineMovements,previousFetcherSource:previous?.fetcherSource||null};
  await putJson(kv,key,snapWithMovements);
  const current=await readJson(kv,indexKey(snap.sport)),rows=Array.isArray(current?.events)?current.events:[],row={eventId:snap.eventId,competition:snap.competition,homeTeam:snap.homeTeam,awayTeam:snap.awayTeam,homeId:snap.homeId,awayId:snap.awayId,startsAt:snap.startsAt,status:snap.status,scores:snap.scores,clock:snap.clock,seriesFormatRaw:snap.seriesFormatRaw,capturedAt:snap.capturedAt,marketCount:snap.marketCount,changed,fetcherSource:snap.fetcherSource,lineMovements,newMarkets:Number(openingLedger?.newMarkets)||0,changedMarkets:Number(openingLedger?.changedMarkets)||0};await putJson(kv,indexKey(snap.sport),{schemaVersion:6,sport:snap.sport,updatedAt:snap.capturedAt,events:[row,...rows.filter(item=>text(item.eventId)!==snap.eventId)].slice(0,MAX_INDEX_EVENTS)});return{sport:snap.sport,eventId:snap.eventId,homeId:snap.homeId,awayId:snap.awayId,marketCount:snap.marketCount,changed,fetcherSource:snap.fetcherSource,lineMovements,newMarkets:Number(openingLedger?.newMarkets)||0,changedMarkets:Number(openingLedger?.changedMarkets)||0,rawMarketNames:snap.rawMarketNames,scores:snap.scores,clock:snap.clock};
}
async function readBet365MultisportMirrorIndex(env={},sport){return readJson(store(env),indexKey(sport));}
async function readBet365MultisportMirrorEvent(env={},sport,eventId){return readJson(store(env),eventKey(sport,eventId));}
async function writeBet365MultisportMirrorStatus(env={},sport,status={}){return putJson(store(env),statusKey(sport),status);}
async function readBet365MultisportMirrorStatus(env={},sport){return readJson(store(env),statusKey(sport));}
export{PREFIX,TTL_SECONDS,MAX_INDEX_EVENTS,bet365Markets,normalizeSport,explicitSeriesFormat,participantId,computeLineMovements,snapshot,persistBet365MultisportRawPayload,readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent,writeBet365MultisportMirrorStatus,readBet365MultisportMirrorStatus};
export default{persistBet365MultisportRawPayload,readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent,writeBet365MultisportMirrorStatus,readBet365MultisportMirrorStatus};
