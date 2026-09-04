import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { memoryStore } from '../services/memory-service.js';
import { ingestVenue, readSeasonFixturePartition, PRIVATE_FOOTBALL_WAREHOUSE } from './private-football-warehouse.js';
import { upsertPrivateStadiumContext, getPrivateStadiumContext } from './private-stadium-context.js';
import { CATALOG_KEY } from './private-football-warehouse-backfill.js';

const MODEL='private-venue-altitude-backfill-v1';
const STATE_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}venue-altitude-backfill:state`;
const DEFAULT_MAX_REQUESTS_PER_CYCLE=3;
const MAX_MAX_REQUESTS_PER_CYCLE=6;
// How many already-known league/season targets get scanned per cycle for newly-discovered
// venues. This costs ZERO real HTTP requests (readSeasonFixturePartition is a plain KV read of
// data the season-fixtures lane already ingested for free) -- it's bounded purely to keep a
// single cron tick's CPU/latency small, not to protect any API budget.
const DISCOVERY_BATCH=15;
const GEOCODE_TIMEOUT_MS=6000;
const ELEVATION_TIMEOUT_MS=8000;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function numeric(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function bool(value){return text(value).toLowerCase()==='true';}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function enabled(env={}){return bool(env.BETPRO_PRIVATE_VENUE_ALTITUDE_BACKFILL_ENABLED);}
function boundedBudget(value,fallback=DEFAULT_MAX_REQUESTS_PER_CYCLE){const n=Math.floor(Number(value));return Math.max(1,Math.min(MAX_MAX_REQUESTS_PER_CYCLE,Number.isFinite(n)?n:fallback));}
function maxRequests(env={}){return boundedBudget(env.BETPRO_PRIVATE_VENUE_ALTITUDE_BACKFILL_MAX_REQUESTS_PER_CYCLE,DEFAULT_MAX_REQUESTS_PER_CYCLE);}
async function readJson(store,keyValue,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(keyValue);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,keyValue,value){if(!store?.put)return false;await store.put(keyValue,JSON.stringify(value));return true;}
function externalVenueId(canonicalOrRaw){const raw=text(canonicalOrRaw);return raw.startsWith('api-football:venue:')?raw.slice('api-football:venue:'.length):raw;}
function initialState(){return{model:MODEL,discoveryCursor:0,discovered:{},queue:[],completed:0,totalRequests:0,lastRunAt:null,lastError:null};}

async function apiCall(env,path,params={},options={}){
  const key=apiKey(env);if(!key){const error=new Error('API_FOOTBALL_KEY_REQUIRED');error.configuration=true;throw error;}
  const url=new URL(path,resolveApiFootballBaseUrl(env));for(const[name,value]of Object.entries(params))if(value!==null&&value!==undefined&&text(value)!=='')url.searchParams.set(name,text(value));
  // 2026-09-04 (P0, real production evidence: the account's real daily quota was observed fully
  // exhausted mid-day): a pure warehouse-expansion lane (venue metadata, never a pick input by
  // itself) -- tagged 'backfill' and routed through api-football-backpressure.js's new lane-aware
  // daily reservation. Open-Meteo geocoding/elevation below never go through this call site at
  // all (fetchJsonExternal, a separate keyless provider), so they are correctly never counted
  // against this budget.
  return (options.requestRows||requestApiFootballRows)({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:memoryStore(env),lane:'backfill'});
}
// Real, keyless, free public HTTP APIs -- never a provider requiring a key/budget of our own.
// Both calls are defensive: a bounded timeout (Cloudflare Workers fetch supports AbortController)
// and any failure (network, timeout, malformed body) resolves to null rather than throwing, so a
// flaky third-party service degrades this venue's elevation to "not available" instead of
// breaking the whole backfill cycle.
async function fetchJsonExternal(url,options={},timeoutMs=6000){
  const fetchImpl=options.fetchImpl||fetch;
  const controller=typeof AbortController==='function'?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),timeoutMs):null;
  try{
    const response=await fetchImpl(url,controller?{headers:{accept:'application/json'},signal:controller.signal}:{headers:{accept:'application/json'}});
    if(!response?.ok)throw new Error(`http_${response?.status||'unknown'}`);
    return await response.json();
  }finally{if(timer)clearTimeout(timer);}
}
// API-Football's own /venues response is not confirmed (by any in-repo call site) to include
// latitude/longitude -- its documented v3 schema (id, name, address, city, country, capacity,
// surface, image) does not list coordinates. This function still defensively checks common field
// names on the real response in case the account's plan returns more than documented, but the
// expected real path is the geocoding fallback below. This is explicitly NOT verified against
// this account's live API from this sandbox -- flagged in the PR description.
function coordinatesFromVenuePayload(venue={}){
  const lat=numeric(venue.latitude??venue.lat),lon=numeric(venue.longitude??venue.lon??venue.lng);
  if(lat===null||lon===null)return null;
  return{lat,lon,source:'api-football'};
}
// Open-Meteo's free, keyless geocoding API. Only ever geocodes the real city name API-Football
// itself reported for this venue -- never a guessed/invented location. This resolves the CITY's
// coordinates, not the exact stadium address, so the resulting elevation is a real but
// city-level approximation, not a rooftop-precise stadium reading -- documented honestly on the
// stored record via `coordinates.precision` below.
async function geocodeVenueCoordinates(venue={},options={}){
  const city=text(venue.city);
  if(!city)return null;
  const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name',city);
  url.searchParams.set('count','1');
  url.searchParams.set('language','en');
  try{
    const payload=await fetchJsonExternal(url.toString(),options,GEOCODE_TIMEOUT_MS);
    const result=object(list(payload?.results)[0]);
    const lat=numeric(result.latitude),lon=numeric(result.longitude);
    if(lat===null||lon===null)return null;
    return{lat,lon,source:'open-meteo-geocoding',precision:'city',resolvedName:text(result.name)||null,resolvedCountry:text(result.country)||null};
  }catch(_){return null;}
}
// Open-Elevation: free, keyless public elevation API (no account/key required). Real network
// call, bounded timeout, safe degradation to null on any failure -- this repo cannot verify
// Open-Elevation's live reachability/latency from a Cloudflare Worker from this sandbox; if it
// proves unreliable in real production, this is the one function to swap for an equivalent
// keyless elevation API.
async function lookupElevationMeters(lat,lon,options={}){
  const url=`https://api.open-elevation.com/api/v1/lookup?locations=${encodeURIComponent(`${lat},${lon}`)}`;
  try{
    const payload=await fetchJsonExternal(url,options,ELEVATION_TIMEOUT_MS);
    const result=object(list(payload?.results)[0]);
    return numeric(result.elevation);
  }catch(_){return null;}
}
function flatCatalogTargets(catalog={}){
  const targets=[];
  for(const competition of list(catalog?.competitions)){
    if(competition?.id===undefined||competition?.id===null)continue;
    for(const season of list(competition?.seasons)){
      if(season?.year===undefined||season?.year===null)continue;
      targets.push({leagueId:competition.id,season:season.year});
    }
  }
  return targets;
}
function discoverVenuesFromPartition(partition){
  const seen=new Map();
  for(const item of list(partition?.items)){
    if(!item?.venueId||seen.has(item.venueId))continue;
    seen.set(item.venueId,{venueId:item.venueId,name:item.venueName||null,city:item.venueCity||null});
  }
  return[...seen.values()];
}

export async function runPrivateVenueAltitudeBackfillStep(env={},options={}){
  if(!enabled(env))return{ok:true,skipped:true,reason:'PRIVATE_VENUE_ALTITUDE_BACKFILL_DISABLED',requests:0};
  const store=memoryStore(env);if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'WAREHOUSE_KV_MISSING',requests:0};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const budget=options.maxRequests===undefined?maxRequests(env):boundedBudget(options.maxRequests,DEFAULT_MAX_REQUESTS_PER_CYCLE);
  const catalog=await readJson(store,CATALOG_KEY,null);
  if(!catalog)return{ok:true,skipped:true,reason:'WAREHOUSE_CATALOG_NOT_READY',requests:0};
  const targets=flatCatalogTargets(catalog);
  const state={...initialState(),...await readJson(store,STATE_KEY,{})};
  const queue=list(state.queue),discovered=object(state.discovered);
  let requests=0;

  // Discovery pass: zero real API cost, pure KV reads of already-ingested season-fixtures data.
  if(targets.length){
    let cursor=Math.max(0,Math.floor(Number(state.discoveryCursor))||0)%targets.length;
    const batch=Math.max(1,Math.min(DISCOVERY_BATCH,targets.length));
    for(let i=0;i<batch;i+=1){
      const target=targets[cursor];
      const partition=await readSeasonFixturePartition(env,target.leagueId,target.season);
      for(const venue of discoverVenuesFromPartition(partition)){
        if(discovered[venue.venueId])continue;
        discovered[venue.venueId]=true;
        const existingContext=await getPrivateStadiumContext(env,venue.venueId);
        if(existingContext&&existingContext.elevationM!==null&&existingContext.elevationM!==undefined)continue;
        queue.push({venueId:venue.venueId,name:venue.name,city:venue.city,country:null,stage:'metadata'});
      }
      cursor=(cursor+1)%targets.length;
    }
    state.discoveryCursor=cursor;
  }

  const completedVenues=[];
  while(requests<budget&&queue.length){
    const task=queue[0];
    try{
      if(task.stage==='metadata'){
        const rows=await apiCall(env,'/venues',{id:externalVenueId(task.venueId)},options);requests+=1;
        const venue=object(rows[0]);
        await ingestVenue(env,task.venueId,venue,{source:'api-football-venue-altitude-backfill-v1'});
        const merged={...task,name:text(venue.name)||task.name||null,city:text(venue.city)||task.city||null,country:text(venue.country)||task.country||null};
        const directCoordinates=coordinatesFromVenuePayload(venue);
        queue[0]=directCoordinates?{...merged,stage:'elevation',lat:directCoordinates.lat,lon:directCoordinates.lon,coordinateSource:directCoordinates.source,coordinatePrecision:'exact'}:{...merged,stage:'geocode'};
      }else if(task.stage==='geocode'){
        requests+=1;
        const coordinates=await geocodeVenueCoordinates(task,options);
        if(coordinates){
          queue[0]={...task,stage:'elevation',lat:coordinates.lat,lon:coordinates.lon,coordinateSource:coordinates.source,coordinatePrecision:coordinates.precision};
        }else{
          await upsertPrivateStadiumContext(env,{venueId:task.venueId,name:task.name,city:task.city,country:task.country,elevationM:null,sources:[
            {provider:'api-football',dataset:'venue',observedAt:new Date(nowMs).toISOString()},
            {provider:'open-meteo-geocoding',dataset:'coordinates',observedAt:new Date(nowMs).toISOString(),outcome:'NO_MATCH_OR_MISSING_CITY'}
          ]});
          queue.shift();completedVenues.push({venueId:task.venueId,outcome:'COORDINATES_UNAVAILABLE'});
        }
      }else{
        requests+=1;
        const elevationM=await lookupElevationMeters(task.lat,task.lon,options);
        await upsertPrivateStadiumContext(env,{venueId:task.venueId,name:task.name,city:task.city,country:task.country,lat:task.lat,lon:task.lon,elevationM,sources:[
          {provider:'api-football',dataset:'venue',observedAt:new Date(nowMs).toISOString()},
          {provider:task.coordinateSource||'unknown',dataset:'coordinates',observedAt:new Date(nowMs).toISOString(),precision:task.coordinatePrecision||null},
          ...(elevationM!==null?[{provider:'open-elevation',dataset:'elevation',observedAt:new Date(nowMs).toISOString()}]:[{provider:'open-elevation',dataset:'elevation',observedAt:new Date(nowMs).toISOString(),outcome:'LOOKUP_FAILED'}])
        ]});
        queue.shift();completedVenues.push({venueId:task.venueId,outcome:elevationM!==null?'ELEVATION_RESOLVED':'ELEVATION_LOOKUP_FAILED'});
      }
    }catch(error){
      requests+=1;
      queue.push(queue.shift());
      state.lastError={message:text(error?.message||error),venueId:task.venueId,stage:task.stage,at:new Date(nowMs).toISOString()};
      if(error?.rateLimited||/rate.?limit|quota|cooldown/i.test(text(error?.message)))break;
    }
  }

  const next={model:MODEL,discoveryCursor:state.discoveryCursor,discovered,queue,completed:Number(state.completed||0)+completedVenues.length,totalRequests:Number(state.totalRequests||0)+requests,lastRunAt:new Date(nowMs).toISOString(),lastError:state.lastError||null};
  await writeJson(store,STATE_KEY,next);
  return{ok:true,model:MODEL,requests,budget,pendingVenues:queue.length,completedVenues,discoveryCursor:next.discoveryCursor,totalCompleted:next.completed};
}

export async function getPrivateVenueAltitudeBackfillState(env={}){const store=memoryStore(env);if(!store)return{model:MODEL,available:false};return readJson(store,STATE_KEY,{model:MODEL,available:true,...initialState()});}

export{MODEL,STATE_KEY,DEFAULT_MAX_REQUESTS_PER_CYCLE,MAX_MAX_REQUESTS_PER_CYCLE,DISCOVERY_BATCH,enabled,maxRequests,boundedBudget,externalVenueId,flatCatalogTargets,discoverVenuesFromPartition,coordinatesFromVenuePayload,geocodeVenueCoordinates,lookupElevationMeters};
export default{runPrivateVenueAltitudeBackfillStep,getPrivateVenueAltitudeBackfillState};
