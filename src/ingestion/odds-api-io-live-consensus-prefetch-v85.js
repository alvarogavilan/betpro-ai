const liveAdapter=require('./odds-api-io-bet365-live-adapter.js');
const { fetchApiFootballBet365Reference } = require('./api-football-bet365-reference.js');

const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_BOOKMAKERS=['Bet365'];
const CAPABILITY_FALLBACK_STATUSES=new Set([400,403]);
const LIVE_ODDS_PAYLOAD_CACHE_PREFIX='provider:odds-api-io:live-payload:v1:';
const LIVE_CATALOG_CACHE_KEY='provider:odds-api-io:live-catalog:v1';
const DEFAULT_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS=15*60*1000;
const MAX_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS=15*60*1000;
const LIVE_CATALOG_CACHE_MAX_AGE_MS=6*60*60*1000;
const MULTI_ODDS_MAX_EVENTS=10;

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
function liveQuoteBookmakers(){return ['Bet365'];}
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
function catalogCoversEveryFixture(fixtures=[],events=[]){
  const fixtureRows=Array.isArray(fixtures)?fixtures:[];
  const eventRows=Array.isArray(events)?events:[];
  if(!fixtureRows.length||!eventRows.length)return false;
  return fixtureRows.every(fixture=>matchLiveEvent(fixture,eventRows)?.matched===true);
}
async function resolveDedicatedLiveCatalogCacheFirst(env={},fixtures=[],nowMs=Date.now()){
  const fixtureRows=Array.isArray(fixtures)?fixtures:[];
  if(!fixtureRows.length)return null;
  const cached=await readLiveCatalogCache(env,nowMs);
  if(!cached)return null;
  const events=(Array.isArray(cached.events)?cached.events:[]).filter(event=>liveAdapter.plausibleLiveCatalogEvent(event,nowMs));
  if(!catalogCoversEveryFixture(fixtureRows,events))return null;
  const activeCooldown=await liveAdapter.readCooldown(env,nowMs);
  const dedicatedCatalogCache={...cached,events};
  return{
    catalog:{events,attempts:[],cooldown:activeCooldown||null,suppressed:Boolean(activeCooldown),cache:{used:true,source:'dedicated_live_catalog',reason:activeCooldown?'RATE_LIMIT_COOLDOWN_IDENTITY_CACHE':'FULL_FIXTURE_IDENTITY_CACHE',fetchedAt:cached.fetchedAt,ageMs:cached.ageMs,eventsAccepted:events.length}},
    dedicatedCatalogCache
  };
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
function bet365OnlyPayload(payload={}){
  const bookmakers=payload?.bookmakers||{};
  const key=Object.keys(bookmakers).find(name=>text(name).toLowerCase()==='bet365');
  return{...payload,bookmakers:key?{Bet365:bookmakers[key]}:{}};
}
function decoratePayload(payload,mode,requestedBookmakers,fallbackUsed=false,fallbackReason=null){
  const sanitized=bet365OnlyPayload(payload);
  const returnedBookmakers=payloadBookmakers(sanitized);
  sanitized.__betproConsensusPrefetch={complete:mode==='governed_consensus'||mode==='governed_consensus_multi',mode,requestedBookmakers:['Bet365'],returnedBookmakers};
  return{payload:sanitized,mode,requestedBookmakers:['Bet365'],returnedBookmakers,fallbackUsed,fallbackReason};
}
async function fetchReusableOddsPayload(env,eventId,fetchImpl=fetch){
  const key=apiKey(env);
  const requestedBookmakers=liveQuoteBookmakers(env);
  try{
    const payload=await fetchJson(apiUrl('/odds',{apiKey:key,eventId,bookmakers:requestedBookmakers.join(',')}),fetchImpl);
    return decoratePayload(payload,'governed_consensus',requestedBookmakers,false,null);
  }catch(error){
    if(!CAPABILITY_FALLBACK_STATUSES.has(Number(error?.status))||requestedBookmakers.length===1)throw error;
    const payload=await fetchJson(apiUrl('/odds',{apiKey:key,eventId,bookmakers:'Bet365'}),fetchImpl);
    return decoratePayload(payload,'bet365_capability_fallback',['Bet365'],true,String(error?.message||error));
  }
}
async function fetchReusableOddsPayloadBatch(env,eventIds=[],fetchImpl=fetch){
  const ids=[...new Set((Array.isArray(eventIds)?eventIds:[]).map(value=>String(value||'').trim()).filter(Boolean))].slice(0,MULTI_ODDS_MAX_EVENTS);
  if(!ids.length)return{payloadsByEventId:new Map(),mode:'governed_consensus_multi',requestedBookmakers:liveQuoteBookmakers(env),fallbackUsed:false,fallbackReason:null};
  const key=apiKey(env);
  const requestedBookmakers=liveQuoteBookmakers(env);
  const request=async(bookmakers,mode,fallbackUsed=false,fallbackReason=null)=>{
    const payloads=await fetchJson(apiUrl('/odds/multi',{apiKey:key,eventIds:ids.join(','),bookmakers:bookmakers.join(',')}),fetchImpl);
    if(!Array.isArray(payloads))throw new Error('odds_api_io_multi_invalid_payload');
    const payloadsByEventId=new Map();
    for(const payload of payloads){
      const eventId=String(payload?.id||'').trim();
      if(!eventId||!ids.includes(eventId))continue;
      payloadsByEventId.set(eventId,decoratePayload(payload,mode,bookmakers,fallbackUsed,fallbackReason));
    }
    return{payloadsByEventId,mode,requestedBookmakers:bookmakers,fallbackUsed,fallbackReason};
  };
  try{
    return await request(requestedBookmakers,'governed_consensus_multi',false,null);
  }catch(error){
    if(!CAPABILITY_FALLBACK_STATUSES.has(Number(error?.status))||requestedBookmakers.length===1)throw error;
    return request(['Bet365'],'bet365_capability_fallback_multi',true,String(error?.message||error));
  }
}
// P0 2026-09-11 (CEO directive: "el enlace a las cuotas bet365 en cada momento... que no falle
// nunca"). Real audit finding: unlike PREMATCH (which already falls back to API-Football's own
// Bet365 reference when odds-api.io is rate-limited/down), the LIVE path had NO cross-provider
// fallback at all -- a live fixture whose odds-api.io payload was missing because of a rate limit
// simply had no recovery path this cycle. This closes that gap using the SAME real, Bet365-only,
// never-fabricated second source PREMATCH already relies on: API-Football's own Bet365-bookmaker
// (id 8) odds lookup, reshaped via rawBet365MarketPayload() into the exact raw payload shape
// bet365-live-quote-normalizer.js already parses regardless of which provider produced it. The
// normalizer's own hard-coded 60-second live freshness filter (MAX_LIVE_QUOTE_AGE_MS) still
// applies unchanged to whatever this recovers -- a genuinely stale API-Football quote is silently
// dropped there exactly as a stale odds-api.io one would be, never treated as fresh. This can only
// ever recover a real fixture whose loss was caused by RATE-LIMITED odds-api.io misses
// (BET365_LIVE_PAYLOAD_CACHE_MISSING / BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT) -- it
// never touches a fixture odds-api.io itself never matched, and never substitutes a
// non-Bet365 price.
// 2026-09-13 (CEO directive, real production evidence): a real live cycle matched a fixture
// against the Bet365 catalog (bet365CatalogEvents:171, bet365MatchedFixtures:1) yet still ended
// with zero payloads and nearestBlocker:BET365_LIVE_PAYLOAD_MISSING_FROM_MULTI -- the exact class
// of "cuota que no llega a tiempo" the CEO flagged, but one this recovery helper never attempted
// because that specific miss reason (odds-api.io's own /odds/multi response simply not including
// a row for an event it had already matched into the catalog -- e.g. the event momentarily left
// live betting, or that endpoint just hasn't indexed it yet) was never in this set, only genuine
// 429/rate-limit misses were. The failure mode is identical from this fixture's point of view --
// a matched, real fixture with no Bet365 payload this cycle -- so it gets the exact same real,
// bounded, Bet365-only API-Football recovery attempt, never a fabricated or substituted price.
const RATE_LIMIT_LIVE_MISS_REASONS=new Set(['BET365_LIVE_PAYLOAD_CACHE_MISSING','BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT','BET365_LIVE_PAYLOAD_MISSING_FROM_MULTI']);
// The fixture whose request actually triggers a 429 is recorded with the raw provider error
// message (e.g. "odds_api_io_http_429"), not one of the named constants above -- those cover
// fixtures skipped AFTER that point once stoppedAfterRateLimit is already true, plus the genuine
// "matched but missing from the multi response" case. Reuse the same rate-limit detection regex
// `rateLimited()` applies to real Error objects so every miss genuinely caused by odds-api.io rate
// limiting is recognized, not just the later ones.
function rateLimitCausedMissReason(reason){return RATE_LIMIT_LIVE_MISS_REASONS.has(reason)||/429|rate.?limit|too many requests/i.test(String(reason||''));}
async function recoverLiveMissesViaApiFootball(env={},fixtures=[],matches=[],payloads={},nowMs=Date.now(),fetchImpl=fetch){
  if(!text(env.BETPRO_API_FOOTBALL_KEY))return{attempted:false,reason:'API_FOOTBALL_KEY_MISSING',recovered:0};
  const misses=(Array.isArray(matches)?matches:[]).filter(match=>match&&match.bet365Payload===false&&rateLimitCausedMissReason(match.reason));
  if(!misses.length)return{attempted:false,reason:'NO_RATE_LIMITED_MISSES',recovered:0};
  const byFixtureId=new Map((Array.isArray(fixtures)?fixtures:[]).map(fixture=>[String(fixture?.fixtureId),fixture]));
  const candidates=[];
  for(const miss of misses){
    const fixture=byFixtureId.get(String(miss.fixtureId))||{};
    const home=text(fixture.homeTeam||fixture.home),away=text(fixture.awayTeam||fixture.away),startsAt=fixture.kickoff||fixture.startsAt||fixture.startTime||fixture.commenceTime||null;
    if(home&&away&&startsAt)candidates.push({id:String(miss.fixtureId),homeTeam:home,awayTeam:away,startsAt});
  }
  if(!candidates.length)return{attempted:false,reason:'NO_ELIGIBLE_CANDIDATES',recovered:0};
  let reference;
  try{
    reference=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs,candidates,{stopAtFirstMatch:false});
  }catch(error){
    return{attempted:true,candidatesAttempted:candidates.length,error:String(error?.message||error),recovered:0};
  }
  const rawPayloads=reference?.rawPayloadsByCandidateId||{};
  let recovered=0;
  for(const miss of misses){
    const entry=rawPayloads[String(miss.fixtureId)];
    if(!entry?.payload)continue;
    payloads[String(miss.fixtureId)]=entry.payload;
    await writeCachedPayload(env,miss.eventId,entry.payload,nowMs);
    miss.bet365Payload=true;
    miss.quoteMode='api_football_live_fallback';
    miss.cacheUsed=false;
    miss.fallbackUsed=true;
    miss.fallbackSourceAgeSeconds=entry.ageSeconds;
    miss.reason=null;
    recovered+=1;
  }
  return{attempted:true,candidatesAttempted:candidates.length,recovered,discovery:reference?.discovery||null};
}
async function fetchBet365LivePayloads(env={},fixtures=[],fetchImpl=fetch,nowMs=Date.now(),options={}){
  apiKey(env);
  const queryLimit=oddsFixtureBudget(options);
  let oddsQueryCount=0;
  let oddsBatchRequests=0;
  const oddsQueryFixtureIds=[];
  const cachedCatalog=await resolveDedicatedLiveCatalogCacheFirst(env,fixtures,nowMs);
  let catalog,dedicatedCatalogCache;
  if(cachedCatalog){
    catalog=cachedCatalog.catalog;
    dedicatedCatalogCache=cachedCatalog.dedicatedCatalogCache;
  }else{
    const fetchedCatalog=await liveAdapter.fetchLiveCatalog(env,fetchImpl,nowMs,fixtures);
    const resolvedCatalog=await resolveLiveCatalogForMatching(env,fixtures,fetchedCatalog,nowMs);
    catalog=resolvedCatalog.catalog;
    dedicatedCatalogCache=resolvedCatalog.dedicatedCatalogCache;
  }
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
    const apiFootballLiveFallback=await recoverLiveMissesViaApiFootball(env,fixtures,matches,payloads,nowMs,fetchImpl);
    return{payloads,diagnostics:{provider:'odds-api-io-live-consensus-prefetch-v92',catalogEvents:catalog.events.length,catalogEventDetails:catalogEventDetails(catalog.events),catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,dedicatedCatalogCache:dedicatedCatalogCache?{used:true,fetchedAt:dedicatedCatalogCache.fetchedAt,ageMs:dedicatedCatalogCache.ageMs,eventsAccepted:dedicatedCatalogCache.events.length}:{used:false},cooldown:catalog.cooldown,suppressedByCooldown:true,requestedBookmakers:liveQuoteBookmakers(env),stoppedAfterRateLimit:true,payloadCache,oddsQueryLimit:Number.isFinite(queryLimit)?queryLimit:null,oddsQueryCount,oddsBatchRequests,oddsQueryFixtureIds,matches,apiFootballLiveFallback}};
  }
  const pending=[];
  for(const fixture of Array.isArray(fixtures)?fixtures:[]){
    const fixtureId=fixture?.fixtureId;
    const matched=matchLiveEvent(fixture,catalog.events);
    if(!fixtureId||!matched.matched){matches.push({fixtureId,matched:false,reason:matched.reason,nearestCandidates:liveAdapter.nearestLiveCandidates(fixture,catalog.events)});continue;}
    payloadCache.attempted=true;
    const cached=await readCachedPayload(env,matched.event.id,nowMs);
    if(cached){
      payloadCache.hits+=1;
      payloads[String(fixtureId)]=cached.payload;
      // A cache hit reached while stoppedAfterRateLimit is already true (a known cooldown that
      // did not itself qualify for the fully-suppressed early return above, e.g. suppressed
      // is false but a cooldown is still present) is not an ordinary opportunistic cache
      // preference -- label it distinctly so diagnostics don't read it as a normal fresh_cache
      // hit when a fresh odds query was actually being avoided due to the active cooldown.
      matches.push({fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true,quoteMode:stoppedAfterRateLimit?'fresh_cache_after_rate_limit':'fresh_cache',cacheUsed:true,cacheAgeMs:cached.ageMs,requestedBookmakers:liveQuoteBookmakers(env),returnedBookmakers:payloadBookmakers(cached.payload),fallbackUsed:false,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1});
      continue;
    }
    payloadCache.misses+=1;
    const slot=matches.length;
    matches.push(null);
    pending.push({fixtureId,matched,eventId:String(matched.event.id),slot});
  }
  let cursor=0;
  while(cursor<pending.length){
    if(stoppedAfterRateLimit){
      for(const row of pending.slice(cursor))matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT',matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
      break;
    }
    if(oddsQueryCount>=queryLimit){
      for(const row of pending.slice(cursor))matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_ODDS_QUERY_BUDGET_EXCLUDED',matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
      break;
    }
    const chunk=pending.slice(cursor,cursor+MULTI_ODDS_MAX_EVENTS);
    oddsQueryCount+=1;
    oddsBatchRequests+=1;
    oddsQueryFixtureIds.push(...chunk.map(row=>row.fixtureId));
    try{
      const batch=await fetchReusableOddsPayloadBatch(env,chunk.map(row=>row.eventId),fetchImpl);
      for(const row of chunk){
        const fetched=batch.payloadsByEventId.get(row.eventId);
        if(!fetched){
          matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_MISSING_FROM_MULTI',matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
          continue;
        }
        payloads[String(row.fixtureId)]=fetched.payload;
        await writeCachedPayload(env,row.eventId,fetched.payload,nowMs);
        matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:true,quoteMode:fetched.mode,cacheUsed:false,requestedBookmakers:fetched.requestedBookmakers,returnedBookmakers:fetched.returnedBookmakers,fallbackUsed:fetched.fallbackUsed,matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
      }
    }catch(error){
      if(rateLimited(error)){
        oddsCooldown=await liveAdapter.writeCooldown(env,nowMs,error?.rateLimit||{});
        stoppedAfterRateLimit=true;
        const reason=String(error?.message||error);
        for(const row of chunk)matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason,matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
      }else{
        for(let index=0;index<chunk.length;index+=1){
          const row=chunk[index];
          if(oddsQueryCount>=queryLimit){
            matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_ODDS_QUERY_BUDGET_EXCLUDED_AFTER_MULTI_FALLBACK',matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
            continue;
          }
          oddsQueryCount+=1;
          oddsQueryFixtureIds.push(row.fixtureId);
          try{
            const fetched=await fetchReusableOddsPayload(env,row.eventId,fetchImpl);
            payloads[String(row.fixtureId)]=fetched.payload;
            await writeCachedPayload(env,row.eventId,fetched.payload,nowMs);
            matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:true,quoteMode:fetched.mode,cacheUsed:false,requestedBookmakers:fetched.requestedBookmakers,returnedBookmakers:fetched.returnedBookmakers,fallbackUsed:fetched.fallbackUsed,matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
          }catch(singleError){
            const reason=String(singleError?.message||singleError);
            matches[row.slot]={fixtureId:row.fixtureId,matched:true,eventId:row.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason,matchStrategy:row.matched.strategy||'exact_alias',matchScore:Number.isFinite(row.matched.score)?row.matched.score:1};
            if(rateLimited(singleError)){
              oddsCooldown=await liveAdapter.writeCooldown(env,nowMs,singleError?.rateLimit||{});
              stoppedAfterRateLimit=true;
              for(const remaining of chunk.slice(index+1))matches[remaining.slot]={fixtureId:remaining.fixtureId,matched:true,eventId:remaining.eventId,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT',matchStrategy:remaining.matched.strategy||'exact_alias',matchScore:Number.isFinite(remaining.matched.score)?remaining.matched.score:1};
              break;
            }
          }
        }
      }
    }
    cursor+=chunk.length;
  }
  const apiFootballLiveFallback=await recoverLiveMissesViaApiFootball(env,fixtures,matches,payloads,nowMs,fetchImpl);
  return{payloads,diagnostics:{provider:'odds-api-io-live-consensus-prefetch-v92',catalogEvents:catalog.events.length,catalogEventDetails:catalogEventDetails(catalog.events),catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,dedicatedCatalogCache:dedicatedCatalogCache?{used:true,fetchedAt:dedicatedCatalogCache.fetchedAt,ageMs:dedicatedCatalogCache.ageMs,eventsAccepted:dedicatedCatalogCache.events.length}:{used:false},cooldown:oddsCooldown,suppressedByCooldown:catalog.suppressed===true,requestedBookmakers:liveQuoteBookmakers(env),stoppedAfterRateLimit,payloadCache,oddsQueryLimit:Number.isFinite(queryLimit)?queryLimit:null,oddsQueryCount,oddsBatchRequests,oddsQueryFixtureIds,matches,apiFootballLiveFallback}};
}

module.exports={...liveAdapter,DEFAULT_BOOKMAKERS,CAPABILITY_FALLBACK_STATUSES,LIVE_ODDS_PAYLOAD_CACHE_PREFIX,LIVE_CATALOG_CACHE_KEY,DEFAULT_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS,MAX_LIVE_ODDS_PAYLOAD_CACHE_MAX_AGE_MS,LIVE_CATALOG_CACHE_MAX_AGE_MS,MULTI_ODDS_MAX_EVENTS,payloadCacheKey,payloadCacheMaxAge,readCachedPayload,writeCachedPayload,readLiveCatalogCache,writeLiveCatalogCache,liveQuoteBookmakers,payloadBookmakers,rateLimited,oddsFixtureBudget,providerSpellingAlias,normalizedIdentityTokens,canonicalSquadQualifier,squadIdentitySignature,teamSquadIdentityCompatible,fixtureSquadIdentityCompatible,aliasFixture,aliasCatalog,matchLiveEvent,catalogMatchesAnyFixture,catalogCoversEveryFixture,resolveDedicatedLiveCatalogCacheFirst,resolveLiveCatalogForMatching,decoratePayload,fetchReusableOddsPayload,fetchReusableOddsPayloadBatch,rateLimitCausedMissReason,recoverLiveMissesViaApiFootball,fetchBet365LivePayloads};