import {
  persistBet365MultisportRawPayload,
  readBet365MultisportMirrorIndex,
  writeBet365MultisportMirrorStatus
} from '../ingestion/bet365-multisport-raw-mirror.js';
import {knownUpstreamOddsApiIoRateLimit} from '../ingestion/odds-api-io-bet365-resilient-adapter.js';

const BASE_URL='https://api.odds-api.io/v3';
const CATALOG_KEY='operations:bet365-all-sports-live:v1:sports-catalog';
const CURSOR_KEY='operations:bet365-all-sports-live:v1:cursor';
const STATUS_KEY='operations:bet365-all-sports-live:v1:status';
const CATALOG_TTL_SECONDS=24*60*60;
const DEFAULT_LIMIT=8;
const MAX_LIMIT=12;
const EXCLUDED=new Set(['football','soccer','esports','table-tennis','table_tennis','tabletennis']);
const PRIORITY=['tennis','basketball','baseball','cricket','ice-hockey','hockey','volleyball','handball','darts','boxing','mma','american-football','rugby','snooker','badminton','futsal','water-polo'];
const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function boundedLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_LIMIT,n)):DEFAULT_LIMIT;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function normalizeSlug(row={}){return lower(row.slug||row.key||row.id||row.name).replace(/\s+/g,'-');}
function sportScore(slug){const i=PRIORITY.indexOf(slug);return i>=0?i:PRIORITY.length+100;}
function usableSports(rows=[]){return [...new Set((Array.isArray(rows)?rows:[]).map(normalizeSlug).filter(Boolean).filter(s=>!EXCLUDED.has(s)))].sort((a,b)=>sportScore(a)-sportScore(b)||a.localeCompare(b));}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value,ttl=7*24*60*60){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});return true;}
async function loadSportsCatalog(env={},options={}){
  const kv=store(env),nowMs=Number(options.nowMs??Date.now()),cached=await readJson(kv,CATALOG_KEY),cachedAt=Date.parse(cached?.at||'');
  if(Array.isArray(cached?.sports)&&cached.sports.length&&Number.isFinite(cachedAt)&&nowMs-cachedAt<CATALOG_TTL_SECONDS*1000)return{...cached,cached:true};
  const apiKey=keyFrom(env);if(!apiKey)return{at:new Date(nowMs).toISOString(),sports:[],cached:false,error:'BETPRO_ODDS_API_IO_KEY_MISSING'};
  try{
    const body=await jsonRequest(apiUrl('/sports',{apiKey}),options.fetchImpl||fetch),rows=Array.isArray(body)?body:Array.isArray(body?.sports)?body.sports:[],sports=usableSports(rows),catalog={schemaVersion:1,at:new Date(nowMs).toISOString(),sports,cached:false};
    await putJson(kv,CATALOG_KEY,catalog,CATALOG_TTL_SECONDS);return catalog;
  }catch(error){return{at:new Date(nowMs).toISOString(),sports:Array.isArray(cached?.sports)?cached.sports:[],cached:Boolean(cached?.sports?.length),error:text(error?.message||error)};}
}
function identity(row={},sport=''){return{id:text(row.id||row.eventId),sport,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam||row.participant1||row.player1),awayTeam:text(row.away||row.awayTeam||row.participant2||row.player2),startsAt:row.date||row.startsAt||row.startTime||null,status:text(row.status)||'live'};}
async function chooseSport(env={},sports=[]){const kv=store(env),raw=await kv?.get?.(CURSOR_KEY).catch?.(()=>null),cursor=Math.max(0,Number(raw)||0);if(!sports.length)return{sport:null,cursor};const sport=sports[cursor%sports.length],next=(cursor+1)%sports.length;try{await kv?.put?.(CURSOR_KEY,String(next),{expirationTtl:30*24*60*60});}catch{}return{sport,cursor,next};}
async function runBet365AllSportsLiveRotation(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString(),apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,limit=boundedLimit(options.limit);
  if(!apiKey){const status={schemaVersion:1,at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',sport:null};await putJson(store(env),STATUS_KEY,status);return status;}
  const knownRateLimit=await knownUpstreamOddsApiIoRateLimit(env,nowMs).catch(()=>null);if(knownRateLimit){const status={schemaVersion:1,at,ok:true,skipped:true,reason:'KNOWN_UPSTREAM_ODDS_API_IO_RATE_LIMIT_SKIPPED',knownRateLimit};await putJson(store(env),STATUS_KEY,status);return status;}
  const catalog=await loadSportsCatalog(env,{nowMs,fetchImpl});if(!catalog.sports?.length){const status={schemaVersion:1,at,ok:false,reason:'NO_SUPPORTED_SPORTS_DISCOVERED',catalogError:catalog.error||null};await putJson(store(env),STATUS_KEY,status);return status;}
  const chosen=await chooseSport(env,catalog.sports),sport=chosen.sport,failures=[];let events=[],eventsPersisted=0,totalMarketsPersisted=0,oddsRequests=0;const rawMarketNames=new Set(),eventSummaries=[];
  try{const body=await jsonRequest(apiUrl('/events',{apiKey,sport,status:'live',bookmaker:'Bet365',limit}),fetchImpl);events=(Array.isArray(body)?body:[]).map(row=>identity(row,sport)).filter(row=>row.id);}catch(error){failures.push({stage:'events',reason:text(error?.message||error)});}
  for(const event of events){
    try{oddsRequests++;const payload=await jsonRequest(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:'Bet365'}),fetchImpl);if(!payload)continue;const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport},event,nowMs);eventsPersisted++;totalMarketsPersisted+=Number(persisted?.marketCount)||0;for(const name of persisted?.rawMarketNames||[])if(text(name))rawMarketNames.add(text(name));eventSummaries.push({eventId:event.id,competition:event.competition,homeTeam:event.homeTeam,awayTeam:event.awayTeam,marketCount:Number(persisted?.marketCount)||0});}
    catch(error){failures.push({stage:'odds',eventId:event.id,reason:text(error?.message||error)});if(Number(error?.status)===429)break;}
  }
  const index=await readBet365MultisportMirrorIndex(env,sport).catch(()=>null),status={schemaVersion:1,at,ok:failures.length===0,sport,catalogSize:catalog.sports.length,catalogCached:catalog.cached===true,cursor:chosen.cursor,nextCursor:chosen.next,eventsDiscovered:events.length,oddsRequests,eventsPersisted,totalMarketsPersisted,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,rawMarketNames:[...rawMarketNames].sort(),eventSummaries,failures};
  await writeBet365MultisportMirrorStatus(env,sport,status).catch(()=>false);await putJson(store(env),STATUS_KEY,status);return status;
}
async function readBet365AllSportsLiveRotationStatus(env={}){return readJson(store(env),STATUS_KEY);}
export{BASE_URL,CATALOG_KEY,CURSOR_KEY,STATUS_KEY,EXCLUDED,PRIORITY,usableSports,loadSportsCatalog,runBet365AllSportsLiveRotation,readBet365AllSportsLiveRotationStatus};
export default{runBet365AllSportsLiveRotation,readBet365AllSportsLiveRotationStatus};
