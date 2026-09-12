import {persistBet365MultisportRawPayload,writeBet365MultisportMirrorStatus} from '../ingestion/bet365-multisport-raw-mirror.js';
import {knownUpstreamOddsApiIoRateLimit} from '../ingestion/odds-api-io-bet365-resilient-adapter.js';

const BASE_URL='https://api.odds-api.io/v3';
const MAX_EVENTS=10;
const TARGET_SPORTS=new Set(['esports','table-tennis','tabletennis']);
const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase().replace('_','-');
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}
function rowsFrom(body){return Array.isArray(body)?body:Array.isArray(body?.events)?body.events:[];}
function sportOf(row={}){const raw=lower(row?.sport?.slug||row?.sport?.name||row?.sport||row?.league?.sport?.slug||row?.league?.sport);return raw==='tabletennis'?'table-tennis':raw;}
function participantId(row={},side='home'){const raw=side==='home'?(row.homeId??row.home_id??row?.home?.id):(row.awayId??row.away_id??row?.away?.id);return text(raw)||null;}
function identity(row={}){const sport=sportOf(row);return{id:text(row.id||row.eventId),sport,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam),awayTeam:text(row.away||row.awayTeam),homeId:participantId(row,'home'),awayId:participantId(row,'away'),startsAt:row.date||row.startsAt||null,status:text(row.status)||'live',scores:row?.scores??null,clock:row?.clock??null};}
function rotateRows(rows=[],offset=0){
  if(!Array.isArray(rows)||rows.length<=1)return Array.isArray(rows)?rows:[];
  const normalized=((Math.floor(Number(offset)||0)%rows.length)+rows.length)%rows.length;
  return normalized?[...rows.slice(normalized),...rows.slice(0,normalized)]:rows;
}
function balancedPriority(rows=[],nowMs=Date.now(),limit=MAX_EVENTS){
  const normalized=rows.map(identity).filter(row=>row.id&&TARGET_SPORTS.has(row.sport));
  const tt=normalized.filter(row=>row.sport==='table-tennis'),es=normalized.filter(row=>row.sport==='esports');
  const bucket=Math.floor(Number(nowMs)/600000);
  const ttOffset=tt.length?bucket%tt.length:0;
  const esOffset=es.length?bucket%es.length:0;
  const ttRotated=rotateRows(tt,ttOffset),esRotated=rotateRows(es,esOffset);
  const firstTt=bucket%2===0,out=[];let i=0,j=0;
  while(out.length<limit&&(i<ttRotated.length||j<esRotated.length)){
    if(firstTt){if(i<ttRotated.length)out.push(ttRotated[i++]);if(out.length<limit&&j<esRotated.length)out.push(esRotated[j++]);}
    else{if(j<esRotated.length)out.push(esRotated[j++]);if(out.length<limit&&i<ttRotated.length)out.push(ttRotated[i++]);}
  }
  return{selected:out.slice(0,limit),available:{esports:es.length,tableTennis:tt.length},priority:firstTt?'TABLE_TENNIS_FIRST':'ESPORTS_FIRST',rotation:{bucket,esportsOffset:esOffset,tableTennisOffset:ttOffset,windowSize:limit}};
}
async function runBet365PriorityLiveMirror(env={},options={}){
  const apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString();
  if(!apiKey)return{ok:false,at,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',providerRequests:0};
  const knownRateLimit=await knownUpstreamOddsApiIoRateLimit(env,nowMs).catch(()=>null);
  if(knownRateLimit)return{ok:true,skipped:true,at,reason:'KNOWN_UPSTREAM_ODDS_API_IO_RATE_LIMIT_SKIPPED',knownRateLimit,providerRequests:0};
  let liveRows=[];const failures=[];let providerRequests=0;
  try{providerRequests++;liveRows=rowsFrom(await jsonRequest(apiUrl('/events/live',{apiKey}),fetchImpl));}catch(error){return{ok:false,at,reason:text(error?.message||error),providerRequests,failures:[{stage:'events_live',reason:text(error?.message||error)}]};}
  const priority=balancedPriority(liveRows,nowMs,MAX_EVENTS),batch=priority.selected;
  let payloads=[];
  if(batch.length){try{providerRequests++;payloads=rowsFrom(await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl));}catch(error){failures.push({stage:'odds_multi',reason:text(error?.message||error),eventIds:batch.map(row=>row.id)});}}
  const identities=new Map(batch.map(row=>[row.id,row])),persistedBySport={esports:0,tableTennis:0},marketsBySport={esports:0,tableTennis:0},events=[];
  for(const payload of payloads){const eventId=text(payload?.id||payload?.eventId),ident=identities.get(eventId);if(!eventId||!ident)continue;try{const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport:ident.sport},ident,nowMs);persistedBySport[ident.sport==='table-tennis'?'tableTennis':'esports']++;marketsBySport[ident.sport==='table-tennis'?'tableTennis':'esports']+=Number(persisted?.marketCount)||0;events.push({eventId,sport:ident.sport,competition:ident.competition,homeTeam:ident.homeTeam,awayTeam:ident.awayTeam,marketCount:Number(persisted?.marketCount)||0});}catch(error){failures.push({stage:'persist',eventId,reason:text(error?.message||error)});}}
  const base={schemaVersion:2,mode:'PRIORITY_COMBINED_LIVE_ROTATING',at,ok:failures.length===0,providerRequests,allLiveEventsDiscovered:liveRows.length,targetEventsAvailable:priority.available,priority:priority.priority,rotation:priority.rotation,eventsSelected:batch.length,eventsPersisted:persistedBySport,totalMarketsPersisted:marketsBySport,events,failures,safety:{bet365Only:true,maxEventsPerOddsBatch:10,noThresholdChanges:true,noAutoBetting:true,sharedRateLimitRespected:true,providerRequestsUnchanged:true}};
  await Promise.all([
    writeBet365MultisportMirrorStatus(env,'esports',{...base,sport:'esports',eventsPersisted:persistedBySport.esports,totalMarketsPersisted:marketsBySport.esports}),
    writeBet365MultisportMirrorStatus(env,'table-tennis',{...base,sport:'table-tennis',eventsPersisted:persistedBySport.tableTennis,totalMarketsPersisted:marketsBySport.tableTennis})
  ]).catch(()=>null);
  return base;
}

export{BASE_URL,MAX_EVENTS,TARGET_SPORTS,sportOf,identity,rotateRows,balancedPriority,runBet365PriorityLiveMirror};
export default{runBet365PriorityLiveMirror};
