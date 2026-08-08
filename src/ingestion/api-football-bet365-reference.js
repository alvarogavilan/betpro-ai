const { fromApiFootball, enrichApiFootballRows, API_FOOTBALL_BASE_URL } = require('./provider-adapters');
const { requestApiFootballRows, apiFootballRateSnapshot } = require('../intelligence/api-football-backpressure');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');
const { exactFixtureMatch } = require('./api-football-third-bookmaker');

const BET365_BOOKMAKER_ID = 8;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_DATES = 2;
const MAX_TARGETED_CANDIDATES = 2;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;

function clean(value){return String(value ?? '').trim();}
function utcDate(nowMs,offset=0){return new Date(nowMs + offset*24*60*60*1000).toISOString().slice(0,10);}
function quoteTime(row={}){const parsed=Date.parse(row.timestamp || row.quoteTimestamp || '');return Number.isFinite(parsed)?parsed:null;}
function canonicalTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function teamCompatible(left,right){const a=canonicalTeam(left),b=canonicalTeam(right);return Boolean(a&&b&&a===b);}
function kickoffMs(event={}){return Date.parse(event.startsAt||event.startTime||event.kickoff||event.commenceTime||'');}
function sameFixture(left={},right={}){const a=kickoffMs(left),b=kickoffMs(right);return teamCompatible(left.homeTeam||left.home,right.homeTeam||right.home)&&teamCompatible(left.awayTeam||left.away,right.awayTeam||right.away)&&Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=MAX_KICKOFF_SKEW_MS;}
function isFreshBet365(row={},nowMs=Date.now()){
  if(canonicalBookmakerKey(row.bookmaker)!=='bet365')return false;
  const stamp=quoteTime(row),age=stamp===null?NaN:nowMs-stamp;
  return Number.isFinite(age)&&age>=0&&age<=MAX_QUOTE_AGE_MS&&Number(row.decimalOdd)>1;
}
function keepFreshBet365(events=[],nowMs=Date.now()){
  return (Array.isArray(events)?events:[]).flatMap(event=>{
    const odds=(Array.isArray(event.odds)?event.odds:[]).filter(row=>isFreshBet365(row,nowMs));
    return odds.length?[{...event,odds}]:[];
  });
}
function remapToCandidates(events=[],candidates=[]){
  if(!Array.isArray(candidates)||!candidates.length)return events;
  const used=new Set(),mapped=[];
  for(const candidate of candidates){
    const index=events.findIndex((event,i)=>!used.has(i)&&sameFixture(candidate,event));
    if(index<0)continue;
    used.add(index);
    const reference=events[index];
    mapped.push({...candidate,odds:[...(Array.isArray(candidate.odds)?candidate.odds:[]),...(Array.isArray(reference.odds)?reference.odds:[])],apiFootballBet365Reference:true,apiFootballReferenceEventId:reference.id});
  }
  return mapped;
}
async function requestPayload(fetchImpl,url,apiKey,store){
  let quota=null;
  try{
    const payload=await requestApiFootballRows({
      url,
      headers:{accept:'application/json','x-apisports-key':apiKey},
      fetchImpl,
      returnPayload:true,
      store,
      onResponse(response){
        const read=name=>response?.headers?.get?.(name)??response?.headers?.get?.(name.toLowerCase())??null;
        quota={httpStatus:Number(response?.status)||null,requestLimit:read('x-ratelimit-requests-limit'),requestsRemaining:read('x-ratelimit-requests-remaining'),minuteLimit:read('x-ratelimit-limit'),minuteRemaining:read('x-ratelimit-remaining'),retryAfter:read('retry-after')};
        return quota;
      }
    });
    return{payload,quota};
  }catch(error){if(!error.providerQuota&&quota)error.providerQuota=quota;throw error;}
}
function candidateDate(candidate={}){const ms=kickoffMs(candidate);return Number.isFinite(ms)?new Date(ms).toISOString().slice(0,10):null;}
function fixtureDecoratedOddsRows(payload={},fixture={}){
  return (Array.isArray(payload?.response)?payload.response:[]).map(row=>({
    ...row,
    fixture:{...(fixture?.fixture||{}),...(row?.fixture||{})},
    league:row?.league||fixture?.league,
    teams:row?.teams||fixture?.teams
  }));
}
async function fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey){
  const attempts=[],dates=[...new Set(candidates.map(candidateDate).filter(Boolean))].slice(0,MAX_DATES),fixturesByDate=new Map();
  // Real evidence (issue #837, run 31269788863): the first date's FIXTURES call succeeded with
  // 1213 rows (quota 449/450 remaining) but the second date immediately hit MINUTE_RATE_LIMITED --
  // the old code discarded the entire attempt right there (targetCandidatesAttempted:0,
  // recoveredEvents:0), throwing away a real, already-paid-for fixtures response instead of still
  // matching candidates against it. Stop requesting further dates on a rate limit (never spend more
  // of the same tight budget), but keep whatever dates already succeeded and proceed to the
  // candidate-matching loop below, exactly like PR #872's "don't discard real data because of an
  // unrelated narrow failure" fix.
  let dateFetchRateLimited=false;
  for(const date of dates){
    const url=new URL('/fixtures',API_FOOTBALL_BASE_URL);url.searchParams.set('date',date);url.searchParams.set('timezone','UTC');
    try{const response=await requestPayload(fetchImpl,url.toString(),apiKey,env?.LIVE_KV),rows=Array.isArray(response.payload?.response)?response.payload.response:[];fixturesByDate.set(date,rows);attempts.push({stage:'FIXTURES',date,ok:true,rows:rows.length,quota:response.quota||null});}
    catch(error){attempts.push({stage:'FIXTURES',date,ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});if(error?.rateLimited===true){dateFetchRateLimited=true;break;}}
  }
  let targetCandidatesAttempted=0;
  for(const candidate of candidates){
    if(targetCandidatesAttempted>=MAX_TARGETED_CANDIDATES)break;
    const date=candidateDate(candidate),fixtures=fixturesByDate.get(date);
    if(!fixtures){attempts.push({stage:'FIXTURE_MATCH',candidateId:clean(candidate.id||candidate.eventId)||null,date,ok:false,reason:fixturesByDate.has(date)?'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND':'API_FOOTBALL_FIXTURES_UNAVAILABLE_FOR_DATE'});continue;}
    const matched=exactFixtureMatch(candidate,fixtures);
    if(!matched){attempts.push({stage:'FIXTURE_MATCH',candidateId:clean(candidate.id||candidate.eventId)||null,date,ok:false,reason:'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'});continue;}
    const fixtureId=matched?.fixture?.id;if(!fixtureId)continue;
    targetCandidatesAttempted+=1;
    const url=new URL('/odds',API_FOOTBALL_BASE_URL);url.searchParams.set('fixture',String(fixtureId));url.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));url.searchParams.set('page','1');
    try{
      const response=await requestPayload(fetchImpl,url.toString(),apiKey,env?.LIVE_KV),rows=fixtureDecoratedOddsRows(response.payload,matched);
      attempts.push({stage:'ODDS',candidateId:clean(candidate.id||candidate.eventId)||null,fixtureId,ok:true,rows:rows.length,quota:response.quota||null});
      const normalized=fromApiFootball({source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),response:rows},{provider:'api-football-bet365'},nowMs);
      const fresh=keepFreshBet365(normalized.events,nowMs),mapped=remapToCandidates(fresh,[candidate]);
      if(mapped.length)return{events:mapped,attempts,targetCandidatesAttempted,rateLimited:false};
    }catch(error){
      attempts.push({stage:'ODDS',candidateId:clean(candidate.id||candidate.eventId)||null,fixtureId,ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});
      if(error?.rateLimited===true)return{events:[],attempts,targetCandidatesAttempted,rateLimited:true};
    }
  }
  return{events:[],attempts,targetCandidatesAttempted,rateLimited:dateFetchRateLimited};
}
async function fetchApiFootballBet365Reference(env={},fetchImpl=fetch,nowMs=Date.now(),candidates=[]){
  const apiKey=clean(env.BETPRO_API_FOOTBALL_KEY);
  if(!apiKey)return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:{attempted:false,reason:'API_FOOTBALL_KEY_REQUIRED'}};
  if(Array.isArray(candidates)&&candidates.length){
    const targeted=await fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey);
    return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:targeted.events,discovery:{attempted:true,targetedCandidates:true,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,maxTargetedCandidates:MAX_TARGETED_CANDIDATES,attempts:targeted.attempts,recoveredEvents:targeted.events.length,candidateMatchedEvents:targeted.events.length,targetCandidatesAttempted:targeted.targetCandidatesAttempted,rateLimited:targeted.rateLimited}};
  }
  const attempts=[],events=[];
  for(let offset=0;offset<MAX_DATES;offset+=1){
    const url=new URL('/odds',API_FOOTBALL_BASE_URL);url.searchParams.set('date',utcDate(nowMs,offset));url.searchParams.set('timezone','UTC');url.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));url.searchParams.set('page','1');
    try{const response=await requestPayload(fetchImpl,url.toString(),apiKey,env?.LIVE_KV),payload=response.payload,rows=Array.isArray(payload?.response)?payload.response:[];attempts.push({date:utcDate(nowMs,offset),ok:true,rows:rows.length,quota:response.quota||null});if(!rows.length)continue;const enriched=await enrichApiFootballRows(payload,{url:url.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows);const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);events.push(...keepFreshBet365(normalized.events,nowMs));}
    catch(error){attempts.push({date:utcDate(nowMs,offset),ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});if(error?.rateLimited===true)break;}
  }
  const byFixture=new Map();for(const event of events){const key=[canonicalTeam(event.homeTeam),canonicalTeam(event.awayTeam),event.startsAt].join('|');if(!byFixture.has(key))byFixture.set(key,event);}const unique=[...byFixture.values()];
  return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:unique,discovery:{attempted:true,targetedCandidates:false,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,attempts,recoveredEvents:unique.length,candidateMatchedEvents:0}};
}

module.exports={BET365_BOOKMAKER_ID,MAX_QUOTE_AGE_MS,MAX_KICKOFF_SKEW_MS,MAX_TARGETED_CANDIDATES,canonicalTeam,teamCompatible,sameFixture,isFreshBet365,keepFreshBet365,remapToCandidates,candidateDate,fixtureDecoratedOddsRows,fetchTargetedCandidateBet365,fetchApiFootballBet365Reference};
