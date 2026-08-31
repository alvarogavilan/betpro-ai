import playerPropNormalizer from './bet365-player-prop-quote-normalizer.js';
import liveOddsAdapter from '../ingestion/odds-api-io-bet365-live-adapter.js';

const SNAPSHOT_KEY='betpro:live-api:verified-scan-snapshot-v1';
const LATEST_KEY='betpro:player-props:latest:v1';
const THROTTLE_PREFIX='betpro:player-props:scan:v1:';
const DEFAULT_THROTTLE_SECONDS=60;
const MAX_EVENTS_PER_CYCLE=1;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function boundedThrottle(env={}){const parsed=Math.floor(Number(env.BETPRO_PLAYER_PROP_SCAN_INTERVAL_SECONDS));return Number.isFinite(parsed)?Math.max(60,Math.min(3600,parsed)):DEFAULT_THROTTLE_SECONDS;}
async function readJson(kv,key){if(!kv?.get)return null;try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(kv,key,value,options){if(!kv?.put)return false;try{await kv.put(key,JSON.stringify(value),options);return true;}catch{return false;}}
function matchedEventIds(snapshot={}){
  const direct=list(snapshot?.bet365Verification?.automaticFeed?.diagnostics?.matches)
    .filter(row=>row?.matched===true&&text(row?.eventId))
    .map(row=>text(row.eventId));
  const candidateIds=list(snapshot?.verifiedCandidates).map(row=>text(row?.oddsEventId||row?.eventId)).filter(Boolean);
  return [...new Set([...direct,...candidateIds])].slice(0,MAX_EVENTS_PER_CYCLE);
}
function apiUrl(env,eventId){const url=new URL('https://api.odds-api.io/v3/odds');url.searchParams.set('apiKey',text(env.BETPRO_ODDS_API_IO_KEY));url.searchParams.set('eventId',text(eventId));url.searchParams.set('bookmakers','Bet365');return url.toString();}
async function fetchPayload(env,eventId,fetchImpl=fetch){const response=await fetchImpl(apiUrl(env,eventId),{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=response?.status||null;throw error;}return body;}
async function throttleActive(kv,eventId,nowMs){const value=await readJson(kv,`${THROTTLE_PREFIX}${eventId}`),at=Date.parse(value?.at||'');return Number.isFinite(at)&&nowMs-at>=0&&nowMs-at<Number(value?.ttlSeconds||DEFAULT_THROTTLE_SECONDS)*1000;}

export async function scanLatestBet365PlayerProps(env={},options={}){
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),kv=store(env),fetchImpl=options.fetchImpl||fetch;
  if(text(env.BETPRO_PLAYER_PROP_SCAN_ENABLED).toLowerCase()!=='true')return{ok:true,skipped:true,reason:'PLAYER_PROP_SCAN_DISABLED'};
  if(!kv?.get||!kv?.put)return{ok:false,skipped:true,reason:'WAREHOUSE_KV_MISSING'};
  if(!text(env.BETPRO_ODDS_API_IO_KEY))return{ok:false,skipped:true,reason:'BET365_PROVIDER_NOT_CONFIGURED'};
  const cooldown=await liveOddsAdapter.readCooldown(env,nowMs);if(cooldown)return{ok:true,skipped:true,reason:'ODDS_API_IO_RATE_LIMITED',cooldown};
  const snapshot=await readJson(kv,SNAPSHOT_KEY),eventIds=matchedEventIds(snapshot);if(!eventIds.length)return{ok:true,skipped:true,reason:'NO_MATCHED_BET365_LIVE_EVENT'};
  const throttleSeconds=boundedThrottle(env),scanned=[];
  for(const eventId of eventIds){
    if(await throttleActive(kv,eventId,nowMs)){scanned.push({eventId,skipped:true,reason:'EVENT_THROTTLED'});continue;}
    await writeJson(kv,`${THROTTLE_PREFIX}${eventId}`,{at:new Date(nowMs).toISOString(),ttlSeconds:throttleSeconds},{expirationTtl:throttleSeconds+60});
    try{
      const payload=await fetchPayload(env,eventId,fetchImpl),quotes=playerPropNormalizer.normalizeBet365PlayerPropQuotes(payload,nowMs),diagnostics=playerPropNormalizer.playerPropDiagnostics(payload,nowMs);
      const record={schemaVersion:'betpro-live-player-prop-scan-v2',observedAt:new Date(nowMs).toISOString(),eventId,bookmaker:'Bet365',refreshTargetSeconds:throttleSeconds,quotes,diagnostics,eligibleForPick:false,humanReviewRequired:true,reason:quotes.length?'MODEL_AND_EVIDENCE_JOIN_REQUIRED':'NO_EXACT_FRESH_PLAYER_PROP_QUOTES'};
      await writeJson(kv,LATEST_KEY,record,{expirationTtl:3600});
      scanned.push({eventId,ok:true,quotes:quotes.length,players:diagnostics.players,metrics:diagnostics.metrics,reason:record.reason});
    }catch(error){scanned.push({eventId,ok:false,error:text(error?.message||error)});}
  }
  return{ok:scanned.some(row=>row.ok)||scanned.every(row=>row.skipped),skipped:false,bookmakerPolicy:'BET365_ONLY',refreshTargetSeconds:throttleSeconds,scanned};
}

export{SNAPSHOT_KEY,LATEST_KEY,THROTTLE_PREFIX,matchedEventIds,boundedThrottle};
export default{scanLatestBet365PlayerProps};
