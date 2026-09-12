import {
  persistBet365MultisportRawPayload,
  readBet365MultisportMirrorIndex,
  readBet365MultisportMirrorStatus,
  writeBet365MultisportMirrorStatus
} from '../ingestion/bet365-multisport-raw-mirror.js';

const BASE_URL='https://api.odds-api.io/v3';
const SPORT='table-tennis';
const MAX_MULTI_EVENT_IDS=10;
const DEFAULT_LIMIT=10;
const MAX_LIMIT=20;
const text=value=>String(value??'').trim();
const lower=value=>text(value).toLowerCase().replace('_','-');
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function boundedLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_LIMIT,n)):DEFAULT_LIMIT;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
function rowSport(row={}){return lower(row?.sport?.slug||row?.sport?.name||row?.sport||row?.league?.sport?.slug||row?.league?.sport);}
function participantId(row={},side='home'){const raw=side==='home'?(row.homeId??row.home_id??row?.home?.id??row?.participants?.find?.(p=>['home','1','player1','team1'].includes(text(p?.side??p?.position??p?.type).toLowerCase()))?.id):(row.awayId??row.away_id??row?.away?.id??row?.participants?.find?.(p=>['away','2','player2','team2'].includes(text(p?.side??p?.position??p?.type).toLowerCase()))?.id);return text(raw)||null;}
function identity(row={}){return{id:text(row.id||row.eventId),sport:SPORT,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam),awayTeam:text(row.away||row.awayTeam),homeId:participantId(row,'home'),awayId:participantId(row,'away'),startsAt:row.date||row.startsAt||null,status:text(row.status)||'live',scores:row?.scores??null,clock:row?.clock??null};}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}
function rowsFrom(body){return Array.isArray(body)?body:Array.isArray(body?.events)?body.events:[];}
function sportScopedRows(rows=[]){const tagged=rows.filter(row=>rowSport(row));if(!tagged.length)return rows;return rows.filter(row=>['table-tennis','tabletennis'].includes(rowSport(row)));}
async function discoverLiveEvents(apiKey,fetchImpl,limit){
  try{
    const liveRows=rowsFrom(await jsonRequest(apiUrl('/events/live',{apiKey,sport:SPORT,bookmaker:'Bet365',limit}),fetchImpl)),scoped=sportScopedRows(liveRows);
    if(liveRows.some(row=>rowSport(row))&&!scoped.length)throw new Error('events_live_cross_sport_only');
    return{source:'events/live',rows:scoped};
  }catch(error){return{source:'events_fallback',rows:rowsFrom(await jsonRequest(apiUrl('/events',{apiKey,sport:SPORT,status:'live',bookmaker:'Bet365',limit}),fetchImpl)),fallbackReason:text(error?.message||error)};}
}

async function runBet365TableTennisLiveMirror(env={},options={}){
  const apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString(),limit=boundedLimit(options.limit);
  if(!apiKey){const status={schemaVersion:3,sport:SPORT,mode:'LIVE',at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0,rawMarketNames:[]};await writeBet365MultisportMirrorStatus(env,SPORT,status).catch(()=>false);return status;}
  let events=[],eventDiscoverySource=null,eventDiscoveryFallbackReason=null;const failures=[];let oddsBatchRequests=0,eventsPersisted=0,totalMarketsPersisted=0;const rawMarketNames=new Set(),eventSummaries=[];
  try{const discovered=await discoverLiveEvents(apiKey,fetchImpl,limit);eventDiscoverySource=discovered.source;eventDiscoveryFallbackReason=discovered.fallbackReason||null;events=discovered.rows.map(identity).filter(row=>row.id);}catch(error){failures.push({stage:'events',reason:text(error?.message||error)});}
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    try{
      oddsBatchRequests++;
      const body=await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl);
      const identities=new Map(batch.map(row=>[row.id,row]));
      for(const payload of Array.isArray(body)?body:[]){
        const eventId=text(payload?.id||payload?.eventId);if(!eventId)continue;const ident=identities.get(eventId)||{sport:SPORT,status:'live'};
        const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport:SPORT},ident,nowMs);
        eventsPersisted++;totalMarketsPersisted+=Number(persisted?.marketCount)||0;
        for(const name of Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[])if(text(name))rawMarketNames.add(text(name));
        eventSummaries.push({eventId,competition:ident?.competition||null,homeTeam:ident?.homeTeam||null,awayTeam:ident?.awayTeam||null,homeId:ident?.homeId||persisted?.homeId||null,awayId:ident?.awayId||persisted?.awayId||null,scores:ident?.scores??null,clock:ident?.clock??null,marketCount:Number(persisted?.marketCount)||0,rawMarketNames:Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[]});
      }
    }catch(error){failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:text(error?.message||error)});if(Number(error?.status)===429)break;}
  }
  const index=await readBet365MultisportMirrorIndex(env,SPORT);
  const status={schemaVersion:3,sport:SPORT,mode:'LIVE',at,ok:failures.length===0,eventDiscoverySource,eventDiscoveryFallbackReason,eventsDiscovered:events.length,eventsWithScore:events.filter(row=>row.scores).length,eventsWithClock:events.filter(row=>row.clock).length,eventsWithParticipantIds:events.filter(row=>row.homeId&&row.awayId).length,oddsBatchRequests,eventsPersisted,totalMarketsPersisted,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,rawMarketNames:[...rawMarketNames].sort(),eventSummaries,failures};
  await writeBet365MultisportMirrorStatus(env,SPORT,status).catch(()=>false);return status;
}
async function readBet365TableTennisLiveMirrorStatus(env={}){return readBet365MultisportMirrorStatus(env,SPORT);}
export{BASE_URL,SPORT,DEFAULT_LIMIT,MAX_LIMIT,boundedLimit,rowSport,sportScopedRows,participantId,identity,rowsFrom,discoverLiveEvents,runBet365TableTennisLiveMirror,readBet365TableTennisLiveMirrorStatus};
export default{runBet365TableTennisLiveMirror,readBet365TableTennisLiveMirrorStatus};
