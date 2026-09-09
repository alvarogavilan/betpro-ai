import {
  persistBet365FootballRawPayload,
  readBet365FootballMirrorIndex,
  writeBet365FootballMirrorStatus
} from '../ingestion/bet365-football-raw-mirror.js';
import { knownUpstreamOddsApiIoRateLimit } from '../ingestion/odds-api-io-bet365-resilient-adapter.js';

const BASE_URL='https://api.odds-api.io/v3';
const MAX_MULTI_EVENT_IDS=10;
const DEFAULT_EVENT_LIMIT=20;
const MAX_EVENT_LIMIT=40;

const text=value=>String(value??'').trim();
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const result=[];for(let i=0;i<rows.length;i+=size)result.push(rows.slice(i,i+size));return result;}
function eventLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_EVENT_LIMIT,n)):DEFAULT_EVENT_LIMIT;}
function normalizeEvent(row={},fallbackStatus=''){
  return {
    id:text(row.id||row.eventId),
    competition:text(row?.league?.name||row?.league||row?.competition),
    homeTeam:text(row.home||row.homeTeam),
    awayTeam:text(row.away||row.awayTeam),
    startsAt:row.date||row.startsAt||null,
    status:text(row.status||fallbackStatus)
  };
}
async function jsonRequest(url,fetchImpl=fetch){
  const response=await fetchImpl(url,{headers:{accept:'application/json'}});
  let body=null;
  try{body=await response.json();}catch{}
  if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}
  return body;
}

async function runBet365FootballMirrorCycle(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const at=new Date(nowMs).toISOString();
  const apiKey=keyFrom(env);
  const fetchImpl=options.fetchImpl||fetch;
  const statuses=Array.isArray(options.statuses)&&options.statuses.length?options.statuses:['live','pending'];
  const limit=eventLimit(options.maxEvents??env?.BETPRO_BET365_FOOTBALL_MIRROR_EVENT_LIMIT);
  if(!apiKey){
    const status={schemaVersion:1,at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',catalogRequests:0,oddsBatchRequests:0,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0,failures:[]};
    await writeBet365FootballMirrorStatus(env,status).catch(()=>false);
    return status;
  }

  // 2026-09-09 (P0, real production evidence): odds-api.io is a scarce, shared account (a real
  // free-tier daily budget, per the account's own documented tier) with no per-consumer
  // coordination -- this mirror cron previously spent its own catalog+odds/multi requests every
  // single PREMATCH_CRON tick regardless of whether the SAME account was already known to be
  // rate-limited from the real, funnel-critical PREMATCH cycle that just ran moments earlier this
  // exact tick. Real evidence: two consecutive real cycles ~30 minutes apart both showed the
  // critical path's own odds-api.io consensus call returning 429 (recoveryDiagnostics.rateLimited).
  // This mirror's own output only ever feeds a diagnostic dashboard and the exact-quote gate's
  // best-effort mirror index (which now also has its own on-demand, cache-first fallback --
  // bet365-exact-quote-gate.js) -- it is never itself required for a pick to reach human review, so
  // it is the correct place to yield scarce shared quota back to the critical lane instead of
  // burning it on a real request that would almost certainly also 429. Reusing the SAME shared
  // cooldown/audit signal the critical path already persists (knownUpstreamOddsApiIoRateLimit) --
  // never a new, separate rate-limit heuristic -- so this skip only fires when the account is
  // ACTUALLY known-recently-rate-limited, never guessed.
  const knownRateLimit=await knownUpstreamOddsApiIoRateLimit(env,nowMs).catch(()=>null);
  if(knownRateLimit){
    const status={schemaVersion:1,at,ok:true,skipped:true,reason:'KNOWN_UPSTREAM_ODDS_API_IO_RATE_LIMIT_SKIPPED',knownRateLimit,catalogRequests:0,oddsBatchRequests:0,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0,failures:[]};
    await writeBet365FootballMirrorStatus(env,status).catch(()=>false);
    return status;
  }

  const eventMap=new Map();
  const failures=[];
  let catalogRequests=0;
  let oddsBatchRequests=0;
  let eventsPersisted=0;
  let totalMarketsPersisted=0;
  let rateLimited=false;

  for(const status of statuses){
    if(rateLimited)break;
    try{
      catalogRequests++;
      const body=await jsonRequest(apiUrl('/events',{apiKey,sport:'football',status,bookmaker:'Bet365',limit}),fetchImpl);
      for(const row of Array.isArray(body)?body:[]){const normalized=normalizeEvent(row,status);if(normalized.id)eventMap.set(normalized.id,normalized);}
    }catch(error){
      failures.push({stage:'catalog',status,reason:text(error?.message||error)});
      if(Number(error?.status)===429)rateLimited=true;
    }
  }

  const events=[...eventMap.values()];
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    if(rateLimited)break;
    try{
      oddsBatchRequests++;
      const body=await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl);
      const rows=Array.isArray(body)?body:[];
      const identities=new Map(batch.map(row=>[row.id,row]));
      for(const payload of rows){
        const eventId=text(payload?.id||payload?.eventId);
        if(!eventId)continue;
        const result=await persistBet365FootballRawPayload(env,payload,identities.get(eventId)||{},nowMs);
        eventsPersisted++;
        totalMarketsPersisted+=Number(result?.marketCount)||0;
      }
    }catch(error){
      failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:text(error?.message||error)});
      if(Number(error?.status)===429)rateLimited=true;
    }
  }

  const index=await readBet365FootballMirrorIndex(env);
  const status={
    schemaVersion:1,
    at,
    ok:failures.length===0,
    rateLimited,
    statusesRequested:statuses,
    eventLimit:limit,
    catalogRequests,
    oddsBatchRequests,
    eventsDiscovered:events.length,
    eventsPersisted,
    totalMarketsPersisted,
    mirrorEvents:Array.isArray(index?.events)?index.events.length:0,
    latestMirrorUpdatedAt:index?.updatedAt||null,
    failures
  };
  await writeBet365FootballMirrorStatus(env,status).catch(()=>false);
  return status;
}

export {BASE_URL,MAX_MULTI_EVENT_IDS,DEFAULT_EVENT_LIMIT,MAX_EVENT_LIMIT,eventLimit,normalizeEvent,runBet365FootballMirrorCycle};
export default {runBet365FootballMirrorCycle};
