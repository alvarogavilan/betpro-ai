import apiFootballReference from '../ingestion/api-football-bet365-reference.js';

const SENTINEL_TRIGGER_KEY='provider:bet365:freshness-sentinel:last-trigger:v1';
const SENTINEL_TRIGGER_TTL_SECONDS=20*60;

function text(value){return String(value??'').trim();}
function quoteStamp(row={}){const value=text(row.timestamp||row.quoteTimestamp);const ms=Date.parse(value);return Number.isFinite(ms)?new Date(ms).toISOString():'';}
function eventIdentity(event={}){return [text(event.homeTeam||event.home).toLowerCase(),text(event.awayTeam||event.away).toLowerCase(),text(event.startsAt||event.startTime||event.kickoff)].join('|');}
function freshSignature(events=[]){
  return (Array.isArray(events)?events:[])
    .map(event=>{
      const latest=(Array.isArray(event.odds)?event.odds:[]).map(quoteStamp).filter(Boolean).sort().at(-1)||'';
      return `${eventIdentity(event)}|${latest}`;
    })
    .filter(Boolean)
    .sort()
    .join('::');
}
async function previousSignature(env={}){
  if(!env?.LIVE_KV?.get)return null;
  try{const raw=await env.LIVE_KV.get(SENTINEL_TRIGGER_KEY),parsed=raw?JSON.parse(raw):null;return text(parsed?.signature)||null;}catch{return null;}
}
export async function markBet365FreshnessTriggered(env={},signature,nowMs=Date.now()){
  const normalized=text(signature);if(!normalized||!env?.LIVE_KV?.put)return false;
  try{await env.LIVE_KV.put(SENTINEL_TRIGGER_KEY,JSON.stringify({signature:normalized,triggeredAt:new Date(nowMs).toISOString()}),{expirationTtl:SENTINEL_TRIGGER_TTL_SECONDS});return true;}catch{return false;}
}
export async function runBet365FreshnessSentinel(env={},fetchImpl=fetch,nowMs=Date.now(),referenceFetcher=apiFootballReference.fetchApiFootballBet365Reference){
  if(!text(env.BETPRO_API_FOOTBALL_KEY))return{ok:true,skipped:true,reason:'API_FOOTBALL_KEY_REQUIRED',freshEvents:0,shouldTriggerPrematch:false};
  const reference=await referenceFetcher(env,fetchImpl,nowMs,[]);
  const events=Array.isArray(reference?.events)?reference.events:[];
  const signature=freshSignature(events),previous=signature?await previousSignature(env):null;
  return {
    ok:true,
    skipped:false,
    freshEvents:events.length,
    shouldTriggerPrematch:Boolean(events.length&&signature&&signature!==previous),
    signature:signature||null,
    source:reference?.source||'api-football-bet365',
    discovery:reference?.discovery||null,
    maxQuoteAgeMs:Number(apiFootballReference.MAX_QUOTE_AGE_MS)||900000
  };
}

export {SENTINEL_TRIGGER_KEY,SENTINEL_TRIGGER_TTL_SECONDS,freshSignature};
export default {runBet365FreshnessSentinel,markBet365FreshnessTriggered};
