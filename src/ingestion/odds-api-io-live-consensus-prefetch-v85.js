const liveAdapter=require('./odds-api-io-bet365-live-adapter.js');

const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_BOOKMAKERS=['Bet365','Winamax FR','Unibet','SingBet','William Hill','Betway'];
const CAPABILITY_FALLBACK_STATUSES=new Set([400,403]);
const LIVE_ODDS_PAYLOAD_CACHE_PREFIX='provider:odds-api-io:live-payload:v1:';
const LIVE_CATALOG_CACHE_KEY='provider:odds-api-io:live-catalog:v1';
const DEFAULT_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS=15*60*1000;
const MAX_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS=15*60*1000;
const LIVE_CATALOG_CACHE_MAX_AGE_MS=6*60*60*1000;

function text(value){return typeof value==='string'?value.trim():'';}
function apiKey(env={}){const value=text(env.BETPRO_ODDS_API_IO_KEY);if(!value)throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');return value;}
function store(env={}){return env.LIVE_KV||env.BETPRO_MEMORY||null;}
function payloadCacheKey(eventId){return`${LIVE_ODDS_PAYLOAD_CACHE_PREFIX}${encodeURIComponent(String(eventId||''))}`;}
function payloadCacheMaxAge(env={}){const configured=Number(env.BETPRO_ODDS_API_IO_LIVE_PAYLOAD_CACHE_MAX_AGE_MS);return Number.isFinite(configured)&&configured>=0?Math.min(MAX_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS,configured):DEFAULT_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS;}
async function readCachedPayload(env={},eventId,nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.get||!eventId)return null;
  try{
    const raw=await kv.get(payloadCacheKey(eventId));
    const parsed=raw?JSON.parse(raw):null;
    const fetchedAtMs=Date.parse(parsed?.fetchedAt||'');
    const ageMs=nowMs-fetchedAtMs;
    const maxAgeMs=payloadCacheMaxAge(env);
    if(!parsed?.payload||!Number.isFinite(ageMs)||ageMs<0||ageMs>maxAgeMs)return null;
    return{payload:parsed.payload,fetchedAt:parsed.fetchedAt,ageMs};
  }catch{return null;}
}
async function writeCachedPayload(env={},eventId,payload,nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.put||!eventId||!payload)return false;
  try{
    const maxAgeMs=payloadCacheMaxAge(env);
    await kv.put(payloadCacheKey(eventId),JSON.stringify({eventId:String(eventId),fetchedAt:new Date(nowMs).toISOString(),payload}),{expirationTtl:Math.max(60,Math.ceil(maxAgeMs/1000))});
    return true;
  }catch{return false;}
}
async function readLiveCatalogCache(env={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.get)return null;
  try{
    const raw=await kv.get(LIVE_CATALOG_CACHE_KEY);
    const parsed=raw?JSON.parse(raw):null;
    const fetchedAtMs=Date.parse(parsed?.fetchedAt||'');
    const ageMs=nowMs-fetchedAtMs;
    if(!Array.isArray(parsed?.events)||!Number.isFinite(ageMs)||ageMs<0||ageMs>LIVE_CATALOG_CACHE_MAX_AGE_MS)return null;
    return{events:parsed.events,fetchedAt:parsed.fetchedAt,ageMs};
  }catch{return null;}
}
async function writeLiveCatalogCache(env={},events=[],nowMs=Date.now()){
  const kv=store(env);
  const rows=Array.isArray(events)?events.filter(event=>event&&event.id!==undefined&&event.id!==null):[];
  if(!kv?.put||!rows.length)return false;
  try{
    await kv.put(LIVE_CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:new Date(nowMs).toISOString(),events:rows}),{expirationTtl:Math.ceil(LIVE_CATALOG_CACHE_MAX_AGE_MS/1000)});
    return true;
  }catch{return false;}
}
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
function catalogEventDetails(events=[]){return events.map(event=>({eventId:String(event?.id||''),...liveAdapter.eventTeams(event),startsAt:event.startsAt||event.date||event.kickoff||event.startTime||null}));}
function payloadBookmakers(payload={}){return Object.keys(payload?.bookmakers||{}).filter(Boolean);}
function rateLimited(error){return Number(error?.status)===429||/429|rate.?limit|too many requests/i.test(String(error?.message||error));}
function oddsFixtureBudget(options={}){const configured=Number(options.maxOddsQueries);return Number.isFinite(configured)&&configured>=1?Math.max(1,Math.floor(configured)):Infinity;}
function providerSpellingAlias(value){return text(value).replace(/\bnizhniy\b/gi,'nizhny').replace(/\bdinamo\b/gi,'dynamo');}
function normalizedIdentityTokens(value){return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean);}
function canonicalSquadQualifier(token){
  if(/^u(?:1[5-9]|2[0-3])$/.test(token))return token;
  if(['women','woman','w','femenino','femenina','fem','ladies'].includes(token))return'women';
  if(['reserve','reserves','res'].includes(token))return'reserves';
  if(['youth','academy'].includes(token))return'youth';
  if(['ii','b'].includes(token))return'second';
  return null;
}
function squadIdentitySignature(value){return[...new Set(normalizedIdentityTokens(value).map(canonicalSquadQualifier).filter(Boolean))].sort().join('|');}
function teamSquadIdentityCompatible(left,right){return squadIdentitySignature(left)===squadIdentitySignature(right);}
function rawFixtureTeams(fixture={}){return{home:text(fixture.homeTeam||fixture.home||fixture.teams?.home?.name),away:text(fixture.awayTeam||fixture.away||fixture.teams?.away?.name)};}
function rawEventTeams(event={}){return{home:text(event.home||event.homeTeam||event.teams?.home?.name),away:text(event.away||event.awayTeam||event.teams?.away?.name)};}
function fixtureSquadIdentityCompatible(fixture={},event={}){const a=rawFixtureTeams(fixture),b=rawEventTeams(event);return teamSquadIdentityCompatible(a.home,b.home)&&teamSquadIdentityCompatible(a.away,b.away);}
function aliasFixture(fixture={}){return{...fixture,homeTeam:providerSpellingAlias(fixture.homeTeam),awayTeam:providerSpellingAlias(fixture.awayTeam)};}
function aliasCatalog(events=[]){return(Array.isArray(events)?events:[]).map(event=>{const teams=liveAdapter.eventTeams(event);return{...event,home:providerSpellingAlias(teams.home),away:providerSpellingAlias(teams.away)};});}
function matchLiveEvent(fixture={},events=[]){
  const compatibleEvents=(Array.isArray(events)?events:[]).filter(event=>fixtureSquadIdentityCompatible(fixture,event));
  const direct=liveAdapter.matchLiveEvent(fixture,compatibleEvents);
  if(direct?.matched===true)return direct;
  const aliased=liveAdapter.matchLiveEvent(aliasFixture(fixture),aliasCatalog(compatibleEvents));
  if(aliased?.matched===true)return{...aliased,strategy:`provider_spelling_alias:${aliased.strategy||'exact_alias'}`};
  return direct;
}
function catalogMatchesAnyFixture(fixtures=[],events=[]){
  const fixtureRows=Array.isArray(fixtures)?fixtures:[];
  const eventRows=Array.isArray(events)?events:[];
  if(!fixtureRows.length||!eventRows.length)return false;
  return fixtureRows.some(fixture=>matchLiveEvent(fixture,eventRows)?.matched===true);
}
async function resolveLiveCatalogForMatching(env={},fixtures=[],fetchedCatalog={},nowMs=Date.now()){
  const fixtureRows=Array.isArray(fixtures)?fixtures:[];
  const fetchedEvents=Array.isArray(fetchedCatalog?.events)?fetchedCatalog.events:[];
  const fetchedCatalogRelevant=fetchedEvents.length>0&&(!fixtureRows.length||catalogMatchesAnyFixture(fixtureRows,fetchedEvents));
  let catalog=fetchedCatalog;
  let dedicatedCatalogCache=null;
  if(fetchedCatalogRelevant){
    await writeLiveCatalogCache(env,fetchedEvents,nowMs);
  }else if(fetchedCatalog?.suppressed===true||fetchedCatalog?.cooldown){
    const cached=await readLiveCatalogCache(env,nowMs);
    const cachedRelevant=Array.isArray(cached?.events)&&cached.events.length>0&&(!fixtureRows.length||catalogMatchesAnyFixture(fixtureRows,cached.events));
    if(cachedRelevant){
      dedicatedCatalogCache=cached;
      catalog={...fetchedCatalog,events:cached.events,cache:{used:true,source:'dedicated_live_catalog',reason:'RATE_LIMIT_COOLDOWN_IDENTITY_CACHE',fetchedAt:cached.fetchedAt,ageMs:cached.ageMs,eventsAccepted:cached.events.length}};
    }
  }
  return{catalog,dedicatedCatalogCache,fetchedCatalogRelevant};
}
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
    return{payload,mode:'bet365_capability_fallback',requestedBookmakers:['Bet365'],returnedBookmakers:payloadBookmakers(payload),fallbackUsed:true,fallbackReason:String(error?.message||error)};
  }
}
async function fetchBet365LivePayloads(env={},fixtures=[],fetchImpl=fetch,nowMs=Date.now(),options={}){
  apiKey(env);
  const queryLimit=oddsFixtureBudget(options);
  let oddsQueryCount=0;
  const oddsQueryFixtureIds=[];
  const fetchedCatalog=await liveAdapter.fetchLiveCatalog(env,fetchImpl,nowMs,fixtures);
  const resolvedCatalog=await resolveLiveCatalogForMatching(env,fixtures,fetchedCatalog,nowMs);
  let catalog=resolvedCatalog.catalog;
  let dedicatedCatalogCache=resolvedCatalog.dedicatedCatalogCache;
  const payloads={};
  const matches=[];
  const payloadCache={attempted:false,hits:0,misses:0};
  let oddsCooldown=catalog.cooldown||null;
  let stoppedAfterRateLimit=Boolean(catalog.cooldown);
  if(catalog.suppressed===true&&catalog.cooldown){
    payloadCache.attempted=true;
    for(const fixture of Array.isArray(fixtures)?fixtures:[]){
      const fixtureId=fixture?.fixtureId;
      const matched=matchLiveEvent(fixture,catalog.events);
      if(!fixtureId||!matched.matched){matches.push({fixtureId,matched:false,reason:matched.reason,nearestCandidates:liveAdapter.nearestLiveCandidates(fixture,catalog.events)});continue;}
      const cached=await readCachedPayload(env,matched.event.id,nowMs);
      if(!cached){payloadCache.misses+=1;matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING',matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});continue;}
      payloadCache.hits+=1;
      payloads[String(fixtureId)]=cached.payload;
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true,quoteMode:'fresh_cache_during_cooldown',cacheUsed:true,cacheAgeMs:cached.ageMs,requestedBookmakers:liveQuoteBookmakers(env),returnedBookmakers:payloadBookmakers(cached.payload),fallbackUsed:false,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});
    }
    return{payloads,diagnostics:{provider:'odds-api-io-live-consensus-prefetch-v90',catalogEvents:catalog.events.length,catalogEventDetails:catalogEventDetails(catalog.events),catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,dedicatedCatalogCache:dedicatedCatalogCache?{used:true,fetchedAt:dedicatedCatalogCache.fetchedAt,ageMs:dedicatedCatalogCache.ageMs,eventsAccepted:dedicatedCatalogCache.events.length}:{used:false},cooldown:catalog.cooldown,suppressedByCooldown:true,requestedBookmakers:liveQuoteBookmakers(env),stoppedAfterRateLimit:true,payloadCache,oddsQueryLimit:Number.isFinite(queryLimit)?queryLimit:null,oddsQueryCount,oddsQueryFixtureIds,matches}};
  }
  for(const fixture of Array.isArray(fixtures)?fixtures:[]){
    const fixtureId=fixture?.fixtureId;
    const matched=matchLiveEvent(fixture,catalog.events);
    if(!fixtureId||!matched.matched){matches.push({fixtureId,matched:false,reason:matched.reason,nearestCandidates:liveAdapter.nearestLiveCandidates(fixture,catalog.events)});continue;}
    payloadCache.attempted=true;
    const cached=await readCachedPayload(env,matched.event.id,nowMs);
    if(cached){
      payloadCache.hits+=1;
      payloads[String(fixtureId)]=cached.payload;
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true,quoteMode:stoppedAfterRateLimit?'fresh_cache_after_rate_limit':'fresh_cache',cacheUsed:true,cacheAgeMs:cached.ageMs,requestedBookmakers:liveQuoteBookmakers(env),returnedBookmakers:payloadBookmakers(cached.payload),fallbackUsed:false,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});
      continue;
    }
    payloadCache.misses+=1;
    if(stoppedAfterRateLimit){matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT',matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});continue;}
    if(oddsQueryCount>=queryLimit){matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_ODDS_QUERY_BUDGET_EXCLUDED',matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});continue;}
    oddsQueryCount+=1;
    oddsQueryFixtureIds.push(fixtureId);
    try{
      const fetched=await fetchReusableOddsPayload(env,matched.event.id,fetchImpl);
      payloads[String(fixtureId)]=fetched.payload;
      await writeCachedPayload(env,matched.event.id,fetched.payload,nowMs);
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true,quoteMode:fetched.mode,cacheUsed:false,requestedBookmakers:fetched.requestedBookmakers,returnedBookmakers:fetched.returnedBookmakers,fallbackUsed:fetched.fallbackUsed,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});
    }catch(error){
      const reason=String(error?.message||error);
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,quoteMode:null,cacheUsed:false,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1,reason});
      if(rateLimited(error)){
        oddsCooldown=await liveAdapter.writeCooldown(env,nowMs,error?.rateLimit||{});
        stoppedAfterRateLimit=true;
      }
    }
  }
  return{payloads,diagnostics:{provider:'odds-api-io-live-consensus-prefetch-v91',catalogEvents:catalog.events.length,catalogEventDetails:catalogEventDetails(catalog.events),catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,dedicatedCatalogCache:dedicatedCatalogCache?{used:true,fetchedAt:dedicatedCatalogCache.fetchedAt,ageMs:dedicatedCatalogCache.ageMs,eventsAccepted:dedicatedCatalogCache.events.length}:{used:false},cooldown:oddsCooldown,suppressedByCooldown:catalog.suppressed===true,requestedBookmakers:liveQuoteBookmakers(env),stoppedAfterRateLimit,payloadCache,oddsQueryLimit:Number.isFinite(queryLimit)?queryLimit:null,oddsQueryCount,oddsQueryFixtureIds,matches}};
}

module.exports={...liveAdapter,DEFAULT_BOOKMAKERS,CAPABILITY_FALLBACK_STATUSES,LIVE_ODDS_PAYLOAD_CACHE_PREFIX,LIVE_CATALOG_CACHE_KEY,DEFAULT_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS,MAX_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS,LIVE_CATALOG_CACHE_MAX_AGE_MS,payloadCacheKey,payloadCacheMaxAge,readCachedPayload,writeCachedPayload,readLiveCatalogCache,writeLiveCatalogCache,liveQuoteBookmakers,payloadBookmakers,rateLimited,oddsFixtureBudget,providerSpellingAlias,normalizedIdentityTokens,canonicalSquadQualifier,squadIdentitySignature,teamSquadIdentityCompatible,fixtureSquadIdentityCompatible,aliasFixture,aliasCatalog,matchLiveEvent,catalogMatchesAnyFixture,resolveLiveCatalogForMatching,fetchReusableOddsPayload,fetchBet365LivePayloads};
