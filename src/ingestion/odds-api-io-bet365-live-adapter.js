const prematchCatalog=require('./odds-api-io-bet365-adapter.js');

const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_LIMIT=100;
const DEFAULT_RECOVERY_LIMIT=8;
const MAX_RECOVERY_LIMIT=12;
const SAFE_ALIAS_NOISE=new Set(['ff','denmark']);
const UNIQUE_SIMILARITY_MIN_TEAM=0.72;
const UNIQUE_SIMILARITY_MIN_AVERAGE=0.82;
const UNIQUE_SIMILARITY_MARGIN=0.12;
const RATE_LIMIT_COOLDOWN_KEY='provider:odds-api-io:verify-cooldown:v1';
const DEFAULT_RATE_LIMIT_COOLDOWN_MS=15*60*1000;
const MAX_RATE_LIMIT_COOLDOWN_MS=6*60*60*1000;
const LIVE_CATALOG_FUTURE_TOLERANCE_MS=30*60*1000;
const { CATALOG_CACHE_KEY,CATALOG_FRESH_TTL_MS,CATALOG_STALE_FALLBACK_TTL_MS }=prematchCatalog;

function text(value){ return typeof value==='string' ? value.trim() : ''; }
function key(env={}){ const value=text(env.BETPRO_ODDS_API_IO_KEY); if(!value) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY'); return value; }
function normalizeName(value){ return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(fc|cf|sc|afc|club|deportivo|calcio|nk|fk|sk|ofk|pfc|bk|ac|as|cd|ud|sv|vfb|tsv|mtk|if|umf|ca|rc|dbk|kf)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim(); }
function eventTeams(event={}){ return { home:normalizeName(event.home || event.homeTeam || event.teams?.home?.name), away:normalizeName(event.away || event.awayTeam || event.teams?.away?.name) }; }
function apiUrl(path,params={}){ const url=new URL(`${BASE_URL}${path}`); for(const [name,value] of Object.entries(params)) if(value!==undefined&&value!==null&&value!=='') url.searchParams.set(name,value); return url.toString(); }
function responseHeader(response,name){ try{return text(response?.headers?.get?.(name));}catch(_){return '';} }
function safeErrorDetail(body){ const detail=text(body?.error||body?.message); return detail.slice(0,200)||null; }
function parseResetMs(value){
  const raw=text(value);
  if(!raw) return null;
  const numeric=Number(raw);
  if(Number.isFinite(numeric)) return numeric>1e12?numeric:numeric*1000;
  const parsed=Date.parse(raw);
  return Number.isFinite(parsed)?parsed:null;
}
function parseRetryAfterMs(value,nowMs=Date.now()){
  const raw=text(value);
  if(!raw) return null;
  const seconds=Number(raw);
  if(Number.isFinite(seconds)&&seconds>=0) return nowMs+seconds*1000;
  const parsed=Date.parse(raw);
  return Number.isFinite(parsed)?parsed:null;
}
function rateLimitMetadata(response,body){
  const resetRaw=responseHeader(response,'x-ratelimit-reset');
  const resetMs=parseResetMs(resetRaw);
  return {
    limit:responseHeader(response,'x-ratelimit-limit')||null,
    remaining:responseHeader(response,'x-ratelimit-remaining')||null,
    reset:resetMs===null?null:new Date(resetMs).toISOString(),
    retryAfter:responseHeader(response,'retry-after')||null,
    detail:safeErrorDetail(body)
  };
}
async function fetchJson(url,fetchImpl=fetch){
  const response=await fetchImpl(url,{ headers:{ accept:'application/json' } });
  let body=null,invalidJson=false;
  try{ body=await response.json(); }catch(_){ invalidJson=true; }
  if(!response?.ok){
    const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);
    error.status=response?.status||null;
    if(response?.status===429) error.rateLimit=rateLimitMetadata(response,body);
    throw error;
  }
  if(invalidJson) throw new Error('odds_api_io_invalid_json');
  return body;
}
function aliasTokens(value){ return normalizeName(value).split(' ').filter(Boolean).filter(token=>!SAFE_ALIAS_NOISE.has(token)); }
function contiguousMultiTokenAlias(shorter,longer){
  if(shorter.length<2||shorter.length>=longer.length) return false;
  for(let start=0;start<=longer.length-shorter.length;start+=1){
    if(shorter.every((token,index)=>token===longer[start+index])) return true;
  }
  return false;
}
function conservativeTeamAlias(left,right){
  const a=aliasTokens(left),b=aliasTokens(right);
  if(!a.length||!b.length) return false;
  if(a.length===b.length) return a.every((token,index)=>token===b[index]);
  return a.length<b.length ? contiguousMultiTokenAlias(a,b) : contiguousMultiTokenAlias(b,a);
}
function sameTeams(left={},right={}){ const a=eventTeams(left),b=eventTeams(right); return conservativeTeamAlias(a.home,b.home)&&conservativeTeamAlias(a.away,b.away); }
function tokenSimilarity(left,right){
  const a=new Set(aliasTokens(left));
  const b=new Set(aliasTokens(right));
  if(!a.size||!b.size) return 0;
  let overlap=0;
  for(const token of a) if(b.has(token)) overlap+=1;
  return overlap/Math.max(a.size,b.size);
}
function tokenShapeSimilarity(left,right){
  if(left===right) return 1;
  const minimum=Math.min(left.length,right.length);
  if(!minimum) return 0;
  let prefix=0;
  while(prefix<minimum&&left[prefix]===right[prefix]) prefix+=1;
  if(prefix>=3) return prefix/minimum;
  if(minimum<=3&&prefix>=1) return 0.5;
  return 0;
}
function orderedTokenSimilarity(left,right){
  const a=aliasTokens(left),b=aliasTokens(right);
  if(a.length<2||a.length!==b.length) return 0;
  const score=a.reduce((sum,token,index)=>sum+tokenShapeSimilarity(token,b[index]),0)/a.length;
  return Number(score.toFixed(3));
}
function teamSimilarity(left,right){ return Math.max(tokenSimilarity(left,right),orderedTokenSimilarity(left,right)); }
function candidateSimilarity(fixture={},event={}){
  const left=eventTeams(fixture),right=eventTeams(event);
  const homeScore=teamSimilarity(left.home,right.home);
  const awayScore=teamSimilarity(left.away,right.away);
  return { homeScore,awayScore,score:Number(((homeScore+awayScore)/2).toFixed(3)) };
}
function candidateScore(fixture={},event={}){ return candidateSimilarity(fixture,event).score; }
function nearestLiveCandidates(fixture={},events=[],limit=3){
  return events
    .map(event=>({ eventId:String(event?.id||''),...eventTeams(event),...candidateSimilarity(fixture,event) }))
    .filter(item=>item.eventId&&item.score>0)
    .sort((a,b)=>b.score-a.score||a.eventId.localeCompare(b.eventId))
    .slice(0,Math.max(1,Math.min(5,Number(limit)||3)));
}
function uniqueSimilarityMatch(fixture={},events=[]){
  const ranked=events
    .map(event=>({ event,...candidateSimilarity(fixture,event) }))
    .filter(item=>item.homeScore>=UNIQUE_SIMILARITY_MIN_TEAM&&item.awayScore>=UNIQUE_SIMILARITY_MIN_TEAM&&item.score>=UNIQUE_SIMILARITY_MIN_AVERAGE)
    .sort((left,right)=>right.score-left.score||String(left.event?.id||'').localeCompare(String(right.event?.id||'')));
  if(!ranked.length) return { matched:false,event:null,reason:'BET365_LIVE_EVENT_NOT_FOUND' };
  if(ranked.length>1&&ranked[0].score-ranked[1].score<UNIQUE_SIMILARITY_MARGIN) return { matched:false,event:null,reason:'BET365_LIVE_EVENT_AMBIGUOUS' };
  return { matched:true,event:ranked[0].event,reason:null,strategy:'unique_similarity',score:ranked[0].score };
}
function matchLiveEvent(fixture={},events=[]){
  const matches=events.filter(event=>sameTeams(fixture,event));
  if(matches.length===1) return { matched:true,event:matches[0],reason:null,strategy:'exact_alias',score:1 };
  if(matches.length>1) return { matched:false,event:null,reason:'BET365_LIVE_EVENT_AMBIGUOUS' };
  return uniqueSimilarityMatch(fixture,events);
}
function store(env={}){ return env.LIVE_KV || env.BETPRO_MEMORY || null; }
function cooldownDuration(env={}){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS); return Number.isFinite(configured)&&configured>=0?Math.min(MAX_RATE_LIMIT_COOLDOWN_MS,configured):DEFAULT_RATE_LIMIT_COOLDOWN_MS; }
function nextUtcMidnightMs(nowMs=Date.now()){
  const date=new Date(nowMs);
  return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1,0,0,0,0);
}
function isDailyQuotaExhausted(detail){
  const value=text(detail).toLowerCase();
  return value.includes('daily limit')||value.includes('resets at midnight');
}
function cooldownTarget(env={},nowMs=Date.now(),rateLimit={}){
  const resetMs=parseResetMs(rateLimit?.reset);
  if(isDailyQuotaExhausted(rateLimit?.detail)){
    const providerResetMs=Number.isFinite(resetMs)&&resetMs>nowMs?resetMs:nowMs;
    return { untilMs:Math.max(providerResetMs,nextUtcMidnightMs(nowMs)),source:'daily-quota-midnight-utc',dailyQuotaExhausted:true };
  }
  if(Number.isFinite(resetMs)&&resetMs>nowMs) return { untilMs:Math.min(resetMs,nowMs+MAX_RATE_LIMIT_COOLDOWN_MS),source:'x-ratelimit-reset',dailyQuotaExhausted:false };
  const retryAfterMs=parseRetryAfterMs(rateLimit?.retryAfter,nowMs);
  if(Number.isFinite(retryAfterMs)&&retryAfterMs>nowMs) return { untilMs:Math.min(retryAfterMs,nowMs+MAX_RATE_LIMIT_COOLDOWN_MS),source:'retry-after',dailyQuotaExhausted:false };
  return { untilMs:nowMs+cooldownDuration(env),source:'configured-fallback',dailyQuotaExhausted:false };
}
async function readCooldown(env={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.get) return null;
  try{
    const raw=await kv.get(RATE_LIMIT_COOLDOWN_KEY);
    const parsed=raw?JSON.parse(raw):null;
    const untilMs=Date.parse(parsed?.until||'');
    if(!Number.isFinite(untilMs)||untilMs<=nowMs) return null;
    return { ...parsed,until:new Date(untilMs).toISOString(),remainingMs:untilMs-nowMs,reason:'ODDS_API_IO_RATE_LIMITED' };
  }catch(_){ return null; }
}
async function writeCooldown(env={},nowMs=Date.now(),rateLimit={}){
  const kv=store(env);
  const target=cooldownTarget(env,nowMs,rateLimit);
  const durationMs=Math.max(1000,target.untilMs-nowMs);
  const until=new Date(target.untilMs).toISOString();
  const stored={
    until,reason:'ODDS_API_IO_RATE_LIMITED',source:target.source,dailyQuotaExhausted:target.dailyQuotaExhausted===true,
    limit:text(rateLimit?.limit)||null,remaining:text(rateLimit?.remaining)||null,reset:text(rateLimit?.reset)||null,retryAfter:text(rateLimit?.retryAfter)||null,
    detail:text(rateLimit?.detail).slice(0,200)||null
  };
  if(kv?.put){
    try{ await kv.put(RATE_LIMIT_COOLDOWN_KEY,JSON.stringify(stored),{ expirationTtl:Math.max(60,Math.ceil(durationMs/1000)) }); }catch(_){}
  }
  return { ...stored,remainingMs:durationMs };
}
function plausibleLiveCatalogEvent(event={},nowMs=Date.now()){
  const startsAtMs=Date.parse(event.startsAt||event.date||event.kickoff||event.startTime||'');
  return Number.isFinite(startsAtMs)
    && startsAtMs<=nowMs+LIVE_CATALOG_FUTURE_TOLERANCE_MS
    && startsAtMs>=nowMs-CATALOG_STALE_FALLBACK_TTL_MS;
}
function cacheDiagnostics(cache={}){
  return {
    used:cache.used===true,source:cache.source||'shared_prematch_catalog',reason:cache.reason||null,fetchedAt:cache.fetchedAt||null,
    ageMs:Number.isFinite(cache.ageMs)?cache.ageMs:null,eventsAccepted:Array.isArray(cache.events)?cache.events.length:Number(cache.eventsAccepted)||0
  };
}
async function readSharedLiveCatalog(env={},nowMs=Date.now(),maxAgeMs=CATALOG_FRESH_TTL_MS){
  const kv=store(env);
  if(!kv?.get) return { used:false,reason:'CATALOG_CACHE_UNAVAILABLE',events:[] };
  try{
    const raw=await kv.get(CATALOG_CACHE_KEY);
    const parsed=raw?JSON.parse(raw):null;
    const fetchedAtMs=Date.parse(parsed?.fetchedAt||'');
    const ageMs=nowMs-fetchedAtMs;
    if(!Array.isArray(parsed?.events)||!Number.isFinite(ageMs)||ageMs<0||ageMs>maxAgeMs){
      return { used:false,reason:'CATALOG_CACHE_MISSING_OR_EXPIRED',fetchedAt:parsed?.fetchedAt||null,ageMs,events:[] };
    }
    const events=parsed.events.filter(event=>plausibleLiveCatalogEvent(event,nowMs));
    return { used:events.length>0,source:'shared_prematch_catalog',reason:events.length?'BOUNDED_SHARED_CATALOG':'NO_PLAUSIBLE_LIVE_EVENTS',fetchedAt:parsed.fetchedAt,ageMs,events };
  }catch(_){ return { used:false,reason:'CATALOG_CACHE_INVALID',events:[] }; }
}
function liveCatalogAttempt(mode,url,payload,extra={}){ return { mode,urlPath:new URL(url).pathname,ok:true,count:Array.isArray(payload)?payload.length:0,...extra }; }
function liveStatus(event={}){ return text(event?.status).toLowerCase()==='live'; }
function fixtureParticipantNames(fixture={}){
  return [text(fixture.homeTeam||fixture.home||fixture.teams?.home?.name),text(fixture.awayTeam||fixture.away||fixture.teams?.away?.name)].filter(name=>name.length>=3);
}
function participantId(participant={}){ const id=participant?.id; return id===undefined||id===null?'':String(id); }
function participantName(participant={}){ return text(participant?.name); }
function uniqueParticipantMatch(target='',participants=[]){
  const rows=(Array.isArray(participants)?participants:[]).filter(item=>participantId(item)&&participantName(item));
  const exact=rows.filter(item=>conservativeTeamAlias(target,participantName(item)));
  if(exact.length===1)return{matched:true,participant:exact[0],strategy:'exact_alias',score:1};
  if(exact.length>1)return{matched:false,participant:null,reason:'BET365_LIVE_PARTICIPANT_AMBIGUOUS'};
  const ranked=rows.map(item=>({participant:item,score:teamSimilarity(target,participantName(item))})).filter(item=>item.score>=UNIQUE_SIMILARITY_MIN_AVERAGE).sort((a,b)=>b.score-a.score||participantId(a.participant).localeCompare(participantId(b.participant)));
  if(!ranked.length)return{matched:false,participant:null,reason:'BET365_LIVE_PARTICIPANT_NOT_FOUND'};
  if(ranked.length>1&&ranked[0].score-ranked[1].score<UNIQUE_SIMILARITY_MARGIN)return{matched:false,participant:null,reason:'BET365_LIVE_PARTICIPANT_AMBIGUOUS'};
  return{matched:true,participant:ranked[0].participant,strategy:'unique_similarity',score:ranked[0].score};
}
function dedupeCatalogEvents(events=[]){ return [...new Map(events.map(event=>[String(event?.id||''),event]).filter(([id])=>id)).values()]; }
function liveRecoveryLimit(env={},fixtures=[]){ return Math.max(1,Math.min(MAX_RECOVERY_LIMIT,Number(env.BETPRO_LIVE_BET365_QUERY_LIMIT||DEFAULT_RECOVERY_LIMIT),Array.isArray(fixtures)?fixtures.length:0)); }
async function recoverLiveCatalogByParticipant(env={},fixtures=[],fetchImpl=fetch,nowMs=Date.now()){
  const apiKey=key(env),events=[],attempts=[];
  let cooldown=null;
  for(const fixture of (Array.isArray(fixtures)?fixtures:[]).slice(0,liveRecoveryLimit(env,fixtures))){
    let participantMatch=null;
    for(const search of fixtureParticipantNames(fixture)){
      const participantUrl=apiUrl('/participants',{apiKey,sport:'football',search});
      try{
        const payload=await fetchJson(participantUrl,fetchImpl);
        const matched=uniqueParticipantMatch(search,payload);
        attempts.push(liveCatalogAttempt('participant_search',participantUrl,payload,{matched:matched.matched===true,reason:matched.reason||null}));
        if(matched.matched){participantMatch=matched;break;}
      }catch(error){
        const message=String(error?.message||error);
        const quota=error?.rateLimit&&typeof error.rateLimit==='object'?error.rateLimit:null;
        attempts.push({mode:'participant_search',urlPath:'/v3/participants',ok:false,error:message,...(quota?{quota}:{})});
        if(/429|rate/i.test(message)){cooldown=await writeCooldown(env,nowMs,quota||{});break;}
      }
    }
    if(cooldown)break;
    if(!participantMatch?.matched)continue;
    const eventsUrl=apiUrl('/events',{apiKey,sport:'football',participantId:participantId(participantMatch.participant),status:'live',bookmaker:'Bet365'});
    try{
      const payload=await fetchJson(eventsUrl,fetchImpl);
      const liveRows=(Array.isArray(payload)?payload:[]).filter(event=>liveStatus(event)&&plausibleLiveCatalogEvent(event,nowMs));
      const matched=matchLiveEvent(fixture,liveRows);
      attempts.push(liveCatalogAttempt('participant_live_events',eventsUrl,payload,{liveCount:liveRows.length,matched:matched.matched===true}));
      if(matched.matched)events.push(matched.event);
    }catch(error){
      const message=String(error?.message||error);
      const quota=error?.rateLimit&&typeof error.rateLimit==='object'?error.rateLimit:null;
      attempts.push({mode:'participant_live_events',urlPath:'/v3/events',ok:false,error:message,...(quota?{quota}:{})});
      if(/429|rate/i.test(message)){cooldown=await writeCooldown(env,nowMs,quota||{});break;}
    }
  }
  return{events:dedupeCatalogEvents(events),attempts,cooldown};
}
function catalogMatchesAnyFixture(fixtures=[],events=[]){
  const targets=Array.isArray(fixtures)?fixtures:[];
  const catalog=Array.isArray(events)?events:[];
  if(!targets.length)return catalog.length>0;
  return targets.some(fixture=>matchLiveEvent(fixture,catalog).matched===true);
}
async function fetchDedicatedLiveFallback(env={},fetchImpl=fetch,nowMs=Date.now()){
  const apiKey=key(env);
  const url=apiUrl('/events/live',{apiKey,sport:'football'});
  try{
    const payload=await fetchJson(url,fetchImpl);
    const events=(Array.isArray(payload)?payload:[]).filter(event=>plausibleLiveCatalogEvent(event,nowMs));
    return{events,attempt:liveCatalogAttempt('dedicated_live_events_fallback',url,payload,{eventsAccepted:events.length}),cooldown:null};
  }catch(error){
    const message=String(error?.message||error);
    const quota=error?.rateLimit&&typeof error.rateLimit==='object'?error.rateLimit:null;
    const cooldown=/429|rate/i.test(message)?await writeCooldown(env,nowMs,quota||{}):null;
    return{events:[],attempt:{mode:'dedicated_live_events_fallback',urlPath:'/v3/events/live',ok:false,error:message,...(quota?{quota}:{})},cooldown};
  }
}
async function fetchLiveCatalog(env={},fetchImpl=fetch,nowMs=Date.now(),fixtures=[]){
  const apiKey=key(env);
  const activeCooldown=await readCooldown(env,nowMs);
  if(activeCooldown){
    const cached=await readSharedLiveCatalog(env,nowMs,CATALOG_STALE_FALLBACK_TTL_MS);
    return { events:cached.used?cached.events:[],attempts:[],cooldown:activeCooldown,suppressed:true,cache:{...cacheDiagnostics(cached),usableAfterCooldown:cached.used===true} };
  }
  const cached=await readSharedLiveCatalog(env,nowMs);
  if(cached.used&&catalogMatchesAnyFixture(fixtures,cached.events)) return { events:cached.events,attempts:[],cooldown:null,suppressed:false,cache:cacheDiagnostics(cached) };
  let events=[];
  const attempts=[];
  let cooldown=null;
  const bet365Url=apiUrl('/events',{ apiKey,sport:'football',status:'live',bookmaker:'Bet365',limit:Math.max(1,Math.min(250,Number(env.BETPRO_ODDS_API_IO_LIVE_EVENT_LIMIT||DEFAULT_LIMIT))) });
  try{
    const payload=await fetchJson(bet365Url,fetchImpl);
    attempts.push(liveCatalogAttempt('status_live_bet365_primary',bet365Url,payload));
    if(Array.isArray(payload)) events.push(...payload);
  }catch(error){
    const message=String(error?.message||error);
    const quota=error?.rateLimit&&typeof error.rateLimit==='object'?error.rateLimit:null;
    attempts.push({ mode:'status_live_bet365_primary',urlPath:'/v3/events',ok:false,error:message,...(quota?{quota}:{}) });
    if(/429|rate/i.test(message)) cooldown=await writeCooldown(env,nowMs,quota||{});
  }
  if(!catalogMatchesAnyFixture(fixtures,events)&&!cooldown){
    const dedicated=await fetchDedicatedLiveFallback(env,fetchImpl,nowMs);
    events.push(...dedicated.events);
    attempts.push(dedicated.attempt);
    cooldown=dedicated.cooldown||cooldown;
  }
  if(!catalogMatchesAnyFixture(fixtures,events)&&!cooldown&&Array.isArray(fixtures)&&fixtures.length){
    const recovery=await recoverLiveCatalogByParticipant(env,fixtures,fetchImpl,nowMs);
    events.push(...recovery.events);
    attempts.push(...recovery.attempts);
    cooldown=recovery.cooldown||cooldown;
  }
  events=dedupeCatalogEvents(events);
  return { events,attempts,cooldown,suppressed:false,cache:cacheDiagnostics(cached) };
}
async function fetchBet365LivePayloads(env={},fixtures=[],fetchImpl=fetch,nowMs=Date.now()){
  const apiKey=key(env);
  const catalog=await fetchLiveCatalog(env,fetchImpl,nowMs,fixtures);
  const payloads={};
  const matches=[];
  let oddsCooldown=null;
  for(const fixture of fixtures){
    const fixtureId=fixture?.fixtureId;
    const matched=matchLiveEvent(fixture,catalog.events);
    if(!fixtureId||!matched.matched){ matches.push({ fixtureId,matched:false,reason:matched.reason,nearestCandidates:nearestLiveCandidates(fixture,catalog.events) }); continue; }
    if(catalog.suppressed===true||oddsCooldown){
      matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1,reason:'ODDS_API_IO_RATE_LIMITED' });
      continue;
    }
    try{
      const payload=await fetchJson(apiUrl('/odds',{ apiKey,eventId:matched.event.id,bookmakers:'Bet365' }),fetchImpl);
      payloads[String(fixtureId)]=payload;
      matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1 });
    }catch(error){
      const message=String(error?.message||error);
      const quota=error?.rateLimit&&typeof error.rateLimit==='object'?error.rateLimit:null;
      if(/429|rate/i.test(message)) oddsCooldown=await writeCooldown(env,nowMs,quota||{});
      matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,matchStrategy:matched.strategy||'exact_alias',matchScore:Number.isFinite(matched.score)?matched.score:1,reason:oddsCooldown?'ODDS_API_IO_RATE_LIMITED':message,...(quota?{quota}:{}) });
    }
  }
  return { payloads,diagnostics:{ provider:'odds-api-io-bet365-live',catalogEvents:catalog.events.length,catalogEventDetails:catalog.events.map(event=>({ eventId:String(event?.id||''),...eventTeams(event),startsAt:event.startsAt||event.date||event.kickoff||event.startTime||null })),catalogAttempts:catalog.attempts,catalogCache:catalog.cache||null,cooldown:oddsCooldown||catalog.cooldown||null,suppressedByCooldown:catalog.suppressed===true||Boolean(oddsCooldown),matches } };
}

module.exports={ BASE_URL,DEFAULT_RECOVERY_LIMIT,MAX_RECOVERY_LIMIT,RATE_LIMIT_COOLDOWN_KEY,LIVE_CATALOG_FUTURE_TOLERANCE_MS,UNIQUE_SIMILARITY_MIN_TEAM,UNIQUE_SIMILARITY_MIN_AVERAGE,UNIQUE_SIMILARITY_MARGIN,normalizeName,eventTeams,aliasTokens,contiguousMultiTokenAlias,conservativeTeamAlias,sameTeams,tokenSimilarity,tokenShapeSimilarity,orderedTokenSimilarity,teamSimilarity,candidateSimilarity,candidateScore,nearestLiveCandidates,uniqueSimilarityMatch,matchLiveEvent,parseResetMs,parseRetryAfterMs,rateLimitMetadata,cooldownTarget,readCooldown,writeCooldown,plausibleLiveCatalogEvent,readSharedLiveCatalog,liveCatalogAttempt,liveStatus,fixtureParticipantNames,participantId,participantName,uniqueParticipantMatch,dedupeCatalogEvents,liveRecoveryLimit,recoverLiveCatalogByParticipant,catalogMatchesAnyFixture,fetchDedicatedLiveFallback,fetchLiveCatalog,fetchBet365LivePayloads };