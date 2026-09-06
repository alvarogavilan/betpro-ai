'use strict';

const { createLosslessBet365Fetch } = require('../ingestion/odds-api-io-bet365-lossless-fetch.js');
const { readRawBet365Index } = require('../ingestion/bet365-raw-market-mirror.js');

const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_SPORTS=['football','basketball','tennis','baseball','ice_hockey','american_football','mma','boxing','rugby','cricket','volleyball','handball','table_tennis','esports'];
const DEFAULT_STATUSES=['live','pending'];
const MAX_SPORTS_PER_RUN=16;
const MAX_EVENTS_PER_SPORT_STATUS=100;
const MAX_MULTI_EVENT_IDS=10;
const STATUS_KEY='operations:bet365-raw-market-harvest:latest:v1';

function clean(v){return String(v??'').trim();}
function csv(value,fallback){const rows=clean(value).split(',').map(clean).filter(Boolean);return rows.length?rows:fallback;}
function requireKey(env={}){const key=clean(env.BETPRO_ODDS_API_IO_KEY);if(!key)throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');return key;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
function store(env={}){return env.LIVE_KV||env.BETPRO_MEMORY||null;}
async function writeStatus(env,status){const kv=store(env);if(!kv?.put)return;try{await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:3*24*60*60});}catch{}}
async function fetchJson(url,fetchImpl){const response=await fetchImpl(url,{headers:{accept:'application/json'}});if(!response?.ok)throw new Error(`odds_api_io_http_${response?.status||'unknown'}`);return response.json();}
function normalizeCatalogRows(payload){return(Array.isArray(payload)?payload:[]).map(row=>({id:clean(row.id||row.eventId),sport:clean(row?.sport?.slug||row?.sport?.name||row.sport||row.sportKey),status:clean(row.status),date:row.date||row.startsAt||null,home:clean(row.home||row.homeTeam),away:clean(row.away||row.awayTeam)})).filter(row=>row.id);}
async function harvestBet365RawMirror(env={},options={}){
  const apiKey=requireKey(env),nowMs=Number(options.nowMs??Date.now());
  const sports=csv(options.sports??env.BETPRO_BET365_MIRROR_SPORTS,DEFAULT_SPORTS).slice(0,MAX_SPORTS_PER_RUN);
  const statuses=csv(options.statuses??env.BETPRO_BET365_MIRROR_STATUSES,DEFAULT_STATUSES);
  const maxEvents=Math.max(1,Math.min(MAX_EVENTS_PER_SPORT_STATUS,Number(options.maxEventsPerSportStatus??env.BETPRO_BET365_MIRROR_EVENT_LIMIT??50)));
  const upstream=options.fetchImpl||fetch;
  const lossless=createLosslessBet365Fetch(env,upstream,{nowMs});
  const seen=new Map();
  const failures=[];
  let catalogRequests=0,oddsBatchRequests=0;
  for(const sport of sports){
    for(const status of statuses){
      try{
        catalogRequests++;
        const payload=await fetchJson(apiUrl('/events',{apiKey,sport,status,bookmaker:'Bet365',limit:maxEvents}),upstream);
        for(const row of normalizeCatalogRows(payload))seen.set(row.id,{...row,sport:row.sport||sport,status:row.status||status});
      }catch(error){failures.push({stage:'catalog',sport,status,reason:clean(error?.message||error)});}
    }
  }
  const events=[...seen.values()];
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    const eventIds=batch.map(row=>row.id).join(',');if(!eventIds)continue;
    try{
      oddsBatchRequests++;
      await fetchJson(apiUrl('/odds/multi',{apiKey,eventIds,bookmakers:'Bet365'}),lossless);
    }catch(error){failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:clean(error?.message||error)});if(clean(error?.message||error)==='odds_api_io_http_429')break;}
  }
  const index=await readRawBet365Index(env);
  const status={schemaVersion:1,at:new Date(nowMs).toISOString(),sportsRequested:sports,statusesRequested:statuses,catalogRequests,eventsDiscovered:events.length,oddsBatchRequests,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,failures,ok:failures.length===0};
  await writeStatus(env,status);
  return status;
}
async function readBet365RawMirrorHarvestStatus(env={}){const kv=store(env);if(!kv?.get)return null;try{const raw=await kv.get(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}

module.exports={BASE_URL,DEFAULT_SPORTS,DEFAULT_STATUSES,MAX_SPORTS_PER_RUN,MAX_EVENTS_PER_SPORT_STATUS,MAX_MULTI_EVENT_IDS,STATUS_KEY,csv,chunks,normalizeCatalogRows,harvestBet365RawMirror,readBet365RawMirrorHarvestStatus};
