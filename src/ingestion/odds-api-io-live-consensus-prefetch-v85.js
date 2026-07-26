const liveAdapter=require('./odds-api-io-bet365-live-adapter.js');

const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_BOOKMAKERS=['Bet365','Winamax FR','Unibet','SingBet','William Hill','Betway'];
const CAPABILITY_FALLBACK_STATUSES=new Set([400,403]);

function text(value){return typeof value==='string'?value.trim():'';}
function apiKey(env={}){const value=text(env.BETPRO_ODDS_API_IO_KEY);if(!value)throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');return value;}
function liveQuoteBookmakers(env={}){
  const configured=text(env.BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS);
  const names=(configured?configured.split(','):DEFAULT_BOOKMAKERS).map(text).filter(Boolean);
  if(!names.some(name=>name.toLowerCase()==='bet365'))names.unshift('Bet365');
  return [...new Map(names.map(name=>[name.toLowerCase(),name])).values()];
}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[name,value]of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(name,value);return url.toString();}
async function fetchJson(url,fetchImpl=fetch){
  const response=await fetchImpl(url,{headers:{accept:'application/json'}});
  let body=null,invalidJson=false;
  try{body=await response.json();}catch{invalidJson=true;}
  if(!response?.ok){
    const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);
    error.status=response?.status||null;
    if(Number(response?.status)===429)error.rateLimit=liveAdapter.rateLimitMetadata(response,body);
    throw error;
  }
  if(invalidJson)throw new Error('odds_api_io_invalid_json');
  return body;
}
function payloadBookmakers(payload={}){return Object.keys(payload?.bookmakers||{}).filter(Boolean);}
function rateLimited(error){return Number(error?.status)===429||/429|rate.?limit|too many requests/i.test(String(error?.message||error));}
async function fetchReusableOddsPayload(env,eventId,fetchImpl=fetch){
  const key=apiKey(env);
  const requestedBookmakers=liveQuoteBookmakers(env);
  try{
    const payload=await fetchJson(apiUrl('/odds',{apiKey:key,eventId,bookmakers:requestedBookmakers.join(',')}),fetchImpl);
    payload.__betproConsensusPrefetch={complete:true,mode:'governed_consensus',requestedBookmakers,returnedBookmakers:payloadBookmakers(payload)};
    return{payload,mode:'governed_consensus',requestedBookmakers,returnedBookmakers:payloadBookmakers(payload),fallbackUsed:false};
  }catch(error){
    if(!CAPABILITY_FALLBACK_STATUSES.has(Number(error?.status))||requestedBookmakers.length===1)throw error;
    const payload=await fetchJson(apiUrl('/odds',{apiKey:key,eventId,bookmakers:'Bet365'}),fetchImpl);
    payload.__betproConsensusPrefetch={complete:false,mode:'bet365_capability_fallback',requestedBookmakers:['Bet365'],returnedBookmakers:payloadBookmakers(payload)};
    return{payload,mode:'bet365_capability_fallback',requestedBookmakers,returnedBookmakers:payloadBookmakers(payload),fallbackUsed:true,fallbackReason:String(error?.message||error)};
  }
}
async function fetchBet365LivePayloads(env={},fixtures=[],fetchImpl=fetch,nowMs=Date.now()){
  apiKey(env);
  const catalog=await liveAdapter.fetchLiveCatalog(env,fetchImpl,nowMs,fixtures);
  const payloads={};
  const matches=[];
  let oddsCooldown=catalog.cooldown||null;
  let stoppedAfterRateLimit=false;
  if(catalog.suppressed===true&&catalog.cooldown){
    return{payloads,diagnostics:{provider:'odds-api-io-live-consensus-prefetch-v88',catalogEvents:catalog.events.length,catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,cooldown:catalog.cooldown,suppressedByCooldown:true,requestedBookmakers:liveQuoteBookmakers(env),stoppedAfterRateLimit:false,matches:[]}};
  }
  for(const fixture of Array.isArray(fixtures)?fixtures:[]){
    const fixtureId=fixture?.fixtureId;
    const matched=liveAdapter.matchLiveEvent(fixture,catalog.events);
    if(!fixtureId||!matched.matched){matches.push({fixtureId,matched:false,reason:matched.reason,nearestCandidates:liveAdapter.nearestLiveCandidates(fixture,catalog.events)});continue;}
    try{
      const fetched=await fetchReusableOddsPayload(env,matched.event.id,fetchImpl);
      payloads[String(fixtureId)]=fetched.payload;
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true,quoteMode:fetched.mode,requestedBookmakers:fetched.requestedBookmakers,returnedBookmakers:fetched.returnedBookmakers,fallbackUsed:fetched.fallbackUsed,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});
    }catch(error){
      const reason=String(error?.message||error);
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,quoteMode:null,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1,reason});
      if(rateLimited(error)){
        oddsCooldown=await liveAdapter.writeCooldown(env,nowMs,error?.rateLimit||{});
        stoppedAfterRateLimit=true;
        break;
      }
    }
  }
  return{payloads,diagnostics:{provider:'odds-api-io-live-consensus-prefetch-v88',catalogEvents:catalog.events.length,catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,cooldown:oddsCooldown,suppressedByCooldown:catalog.suppressed===true,requestedBookmakers:liveQuoteBookmakers(env),stoppedAfterRateLimit,matches}};
}

module.exports={...liveAdapter,DEFAULT_BOOKMAKERS,CAPABILITY_FALLBACK_STATUSES,liveQuoteBookmakers,payloadBookmakers,rateLimited,fetchReusableOddsPayload,fetchBet365LivePayloads};
