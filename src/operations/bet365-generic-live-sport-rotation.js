import {
  persistBet365MultisportRawPayload,
  readBet365MultisportMirrorIndex,
  writeBet365MultisportMirrorStatus
} from '../ingestion/bet365-multisport-raw-mirror.js';
import {knownUpstreamOddsApiIoRateLimit} from '../ingestion/odds-api-io-bet365-resilient-adapter.js';

const BASE_URL='https://api.odds-api.io/v3';
const MAX_MULTI_EVENT_IDS=10;
const DEFAULT_LIMIT=10;
const MAX_LIMIT=20;
const CATALOG_KEY='operations:bet365-generic-live-sport-rotation:v1:catalog';
const LAST_STATUS_KEY='operations:bet365-generic-live-sport-rotation:v1:last-status';
const MARKET_INVENTORY_KEY='operations:bet365-generic-live-sport-rotation:v1:market-inventory';
const CATALOG_TTL_MS=24*60*60*1000;
const EXCLUDED=new Set(['football','esports','table-tennis','table_tennis']);
const PRIORITY=[
  'basketball','tennis','baseball','cricket','ice-hockey','hockey','volleyball','handball',
  'darts','mma','boxing','american-football','badminton','rugby','snooker','golf','motorsport'
];
const text=v=>String(v??'').trim();
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function boundedLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_LIMIT,n)):DEFAULT_LIMIT;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}
function normalizeSportRows(body){const rows=Array.isArray(body)?body:Array.isArray(body?.sports)?body.sports:[];return rows.map(row=>({name:text(row?.name),slug:text(row?.slug||row?.key||row?.id).toLowerCase()})).filter(row=>row.slug&&!EXCLUDED.has(row.slug));}
function rankSports(rows=[]){const weight=new Map(PRIORITY.map((slug,index)=>[slug,index]));return[...rows].sort((a,b)=>(weight.has(a.slug)?weight.get(a.slug):999)-(weight.has(b.slug)?weight.get(b.slug):999)||a.slug.localeCompare(b.slug));}
function chooseSport(rows=[],nowMs=Date.now()){const ranked=rankSports(rows);if(!ranked.length)return null;const bucket=Math.floor(Number(nowMs)/60000);return ranked[bucket%ranked.length];}
function identity(row={},sport=''){return{id:text(row.id||row.eventId),sport,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam||row.participant1||row.player1),awayTeam:text(row.away||row.awayTeam||row.participant2||row.player2),startsAt:row.date||row.startsAt||row.startTime||null,status:text(row.status)||'live'};}
async function readJson(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(env,key,value,ttlSeconds=7*24*60*60){try{await store(env)?.put?.(key,JSON.stringify(value),{expirationTtl:ttlSeconds});return true;}catch{return false;}}
async function loadSportsCatalog(env={},fetchImpl=fetch,nowMs=Date.now()){
  const cached=await readJson(env,CATALOG_KEY),cachedAt=Date.parse(cached?.at||'');
  if(Array.isArray(cached?.sports)&&cached.sports.length&&Number.isFinite(cachedAt)&&nowMs-cachedAt<CATALOG_TTL_MS)return{sports:cached.sports,cached:true,at:cached.at};
  const body=await jsonRequest(apiUrl('/sports'),fetchImpl),sports=normalizeSportRows(body),record={at:new Date(nowMs).toISOString(),sports};
  await putJson(env,CATALOG_KEY,record,24*60*60);return{sports,cached:false,at:record.at};
}
async function persistLastStatus(env,status){await putJson(env,LAST_STATUS_KEY,status);return status;}
async function readBet365GenericLiveSportRotationStatus(env={}){return readJson(env,LAST_STATUS_KEY);}
async function updateMarketInventory(env,sport,status,nowMs=Date.now()){
  const current=await readJson(env,MARKET_INVENTORY_KEY)||{schemaVersion:1,updatedAt:null,sports:{}};
  const previous=current?.sports?.[sport]||{};
  const names=new Set([...(Array.isArray(previous.marketNames)?previous.marketNames:[]),...(Array.isArray(status?.rawMarketNames)?status.rawMarketNames:[])]);
  const eventsObserved=Number(previous.eventsObserved||0)+Number(status?.eventsPersisted||0);
  const marketSnapshots=Number(previous.marketSnapshots||0)+Number(status?.totalMarketsPersisted||0);
  const nextSport={sport,lastSeenAt:new Date(nowMs).toISOString(),scanCount:Number(previous.scanCount||0)+1,eventsObserved,marketSnapshots,uniqueMarketCount:names.size,marketNames:[...names].sort().slice(0,500)};
  const next={schemaVersion:1,updatedAt:new Date(nowMs).toISOString(),sports:{...(current.sports||{}),[sport]:nextSport}};
  await putJson(env,MARKET_INVENTORY_KEY,next,30*24*60*60);return next;
}
async function readBet365GenericLiveMarketInventory(env={}){return readJson(env,MARKET_INVENTORY_KEY);}

async function runBet365GenericLiveSportRotation(env={},options={}){
  const apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString(),limit=boundedLimit(options.limit);
  if(!apiKey)return persistLastStatus(env,{schemaVersion:3,mode:'LIVE_ROTATING_MULTISPORT',at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',sport:null,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0});
  const knownRateLimit=await knownUpstreamOddsApiIoRateLimit(env,nowMs).catch(()=>null);
  if(knownRateLimit)return persistLastStatus(env,{schemaVersion:3,mode:'LIVE_ROTATING_MULTISPORT',at,ok:true,skipped:true,reason:'KNOWN_UPSTREAM_ODDS_API_IO_RATE_LIMIT_SKIPPED',knownRateLimit,sport:null,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0});
  let catalog;try{catalog=await loadSportsCatalog(env,fetchImpl,nowMs);}catch(error){return persistLastStatus(env,{schemaVersion:3,mode:'LIVE_ROTATING_MULTISPORT',at,ok:false,reason:text(error?.message||error),sport:null,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0});}
  const available=catalog.sports||[],selected=chooseSport(available,nowMs);if(!selected)return persistLastStatus(env,{schemaVersion:3,mode:'LIVE_ROTATING_MULTISPORT',at,ok:true,skipped:true,reason:'NO_ADDITIONAL_SPORT_AVAILABLE',sport:null,availableSports:[]});
  const sport=selected.slug,failures=[];let events=[],oddsBatchRequests=0,eventsPersisted=0,totalMarketsPersisted=0;const rawMarketNames=new Set(),eventSummaries=[];
  try{const body=await jsonRequest(apiUrl('/events',{apiKey,sport,status:'live',bookmaker:'Bet365',limit}),fetchImpl);events=(Array.isArray(body)?body:[]).map(row=>identity(row,sport)).filter(row=>row.id);}catch(error){failures.push({stage:'events',reason:text(error?.message||error)});}
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    try{
      oddsBatchRequests++;
      const body=await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl);
      const identities=new Map(batch.map(row=>[row.id,row]));
      for(const payload of Array.isArray(body)?body:[]){
        const eventId=text(payload?.id||payload?.eventId);if(!eventId)continue;
        const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport},identities.get(eventId)||{sport,status:'live'},nowMs);
        eventsPersisted++;totalMarketsPersisted+=Number(persisted?.marketCount)||0;
        for(const name of Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[])if(text(name))rawMarketNames.add(text(name));
        eventSummaries.push({eventId,competition:identities.get(eventId)?.competition||null,homeTeam:identities.get(eventId)?.homeTeam||null,awayTeam:identities.get(eventId)?.awayTeam||null,marketCount:Number(persisted?.marketCount)||0});
      }
    }catch(error){failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:text(error?.message||error)});if(Number(error?.status)===429)break;}
  }
  const index=await readBet365MultisportMirrorIndex(env,sport).catch(()=>null);
  const status={schemaVersion:3,mode:'LIVE_ROTATING_MULTISPORT',at,ok:failures.length===0,sport,sportName:selected.name||sport,catalogCached:catalog.cached===true,availableSports:available.map(row=>row.slug),priorityOrder:rankSports(available).map(row=>row.slug),eventsDiscovered:events.length,oddsBatchRequests,eventsPersisted,totalMarketsPersisted,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,rawMarketNames:[...rawMarketNames].sort(),eventSummaries,failures,safety:{bet365Only:true,oneAdditionalSportPerMinute:true,sportsCatalogCached24h:true,respectsSharedRateLimitCooldown:true,noPublication:true,noAutoBetting:true}};
  await writeBet365MultisportMirrorStatus(env,sport,status).catch(()=>false);
  const inventory=await updateMarketInventory(env,sport,status,nowMs).catch(()=>null);
  return persistLastStatus(env,{...status,inventorySport:inventory?.sports?.[sport]||null});
}

export{BASE_URL,PRIORITY,EXCLUDED,CATALOG_KEY,LAST_STATUS_KEY,MARKET_INVENTORY_KEY,normalizeSportRows,rankSports,chooseSport,loadSportsCatalog,runBet365GenericLiveSportRotation,readBet365GenericLiveSportRotationStatus,updateMarketInventory,readBet365GenericLiveMarketInventory};
export default{runBet365GenericLiveSportRotation,readBet365GenericLiveSportRotationStatus,readBet365GenericLiveMarketInventory};
