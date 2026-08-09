const { fromApiFootball, enrichApiFootballRows, API_FOOTBALL_BASE_URL } = require('./provider-adapters');
const { requestApiFootballRows, apiFootballRateSnapshot } = require('../intelligence/api-football-backpressure');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');

const BET365_BOOKMAKER_ID = 8;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_DATES = 2;
const MAX_TARGETED_CANDIDATES = 2;
const MAX_TARGETED_ODDS_PAGES_PER_DATE = 10;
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

// Targeted recovery intentionally queries API-Football's Bet365-only /odds endpoint directly.
// Production evidence on 2026-08-09 showed page=1 returning exactly 10 rows while none matched
// the already-known The Odds API candidates. API-Football paginates this endpoint, so scan a small,
// bounded number of pages and stop immediately when an exact fixture with fresh Bet365 is found.
// Even the worst case (10 pages per date, two dates) remains far below the Ultra 450/min limit,
// while preserving strict fixture identity, Bet365-only quotes and the unchanged 15-minute gate.
async function fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey){
  const attempts=[],dates=[...new Set(candidates.map(candidateDate).filter(Boolean))].slice(0,MAX_DATES);
  let targetCandidatesAttempted=0,rateLimited=false;
  for(const date of dates){
    const dateCandidates=candidates.filter(candidate=>candidateDate(candidate)===date).slice(0,MAX_TARGETED_CANDIDATES);
    if(!dateCandidates.length)continue;
    targetCandidatesAttempted+=dateCandidates.length;
    let foundForDate=false;
    for(let page=1;page<=MAX_TARGETED_ODDS_PAGES_PER_DATE;page+=1){
      const url=new URL('/odds',API_FOOTBALL_BASE_URL);url.searchParams.set('date',date);url.searchParams.set('timezone','UTC');url.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));url.searchParams.set('page',String(page));
      try{
        const response=await requestPayload(fetchImpl,url.toString(),apiKey,env?.LIVE_KV),payload=response.payload,rows=Array.isArray(payload?.response)?payload.response:[];
        const totalPagesRaw=Number(payload?.paging?.total),totalPages=Number.isFinite(totalPagesRaw)&&totalPagesRaw>0?Math.floor(totalPagesRaw):null;
        attempts.push({stage:'ODDS_DATE',date,page,ok:true,rows:rows.length,totalPages,quota:response.quota||null});
        if(rows.length){
          const enriched=await enrichApiFootballRows(payload,{url:url.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows,env?.LIVE_KV);
          const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);
          const fresh=keepFreshBet365(normalized.events,nowMs),mapped=remapToCandidates(fresh,dateCandidates);
          if(mapped.length){
            for(const candidate of dateCandidates){
              const matched=mapped.some(event=>clean(event.id||event.eventId)===clean(candidate.id||candidate.eventId));
              attempts.push({stage:'CANDIDATE_MATCH',candidateId:clean(candidate.id||candidate.eventId)||null,date,page,ok:matched,reason:matched?null:'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND_ON_MATCHING_PAGE'});
            }
            return{events:mapped,attempts,targetCandidatesAttempted,rateLimited:false};
          }
        }
        if(rows.length===0|| (totalPages!==null&&page>=totalPages))break;
      }catch(error){
        attempts.push({stage:'ODDS_DATE',date,page,ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});
        if(error?.rateLimited===true){rateLimited=true;break;}
        break;
      }
    }
    if(rateLimited)break;
    if(!foundForDate){
      for(const candidate of dateCandidates)attempts.push({stage:'CANDIDATE_MATCH',candidateId:clean(candidate.id||candidate.eventId)||null,date,ok:false,reason:'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'});
    }
  }
  return{events:[],attempts,targetCandidatesAttempted,rateLimited};
}
async function fetchApiFootballBet365Reference(env={},fetchImpl=fetch,nowMs=Date.now(),candidates=[]){
  const apiKey=clean(env.BETPRO_API_FOOTBALL_KEY);
  if(!apiKey)return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:{attempted:false,reason:'API_FOOTBALL_KEY_REQUIRED'}};
  if(Array.isArray(candidates)&&candidates.length){
    const targeted=await fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey);
    return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:targeted.events,discovery:{attempted:true,targetedCandidates:true,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,maxTargetedCandidates:MAX_TARGETED_CANDIDATES,maxTargetedOddsPagesPerDate:MAX_TARGETED_ODDS_PAGES_PER_DATE,attempts:targeted.attempts,recoveredEvents:targeted.events.length,candidateMatchedEvents:targeted.events.length,targetCandidatesAttempted:targeted.targetCandidatesAttempted,rateLimited:targeted.rateLimited}};
  }
  const attempts=[],events=[];
  for(let offset=0;offset<MAX_DATES;offset+=1){
    const url=new URL('/odds',API_FOOTBALL_BASE_URL);url.searchParams.set('date',utcDate(nowMs,offset));url.searchParams.set('timezone','UTC');url.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));url.searchParams.set('page','1');
    try{const response=await requestPayload(fetchImpl,url.toString(),apiKey,env?.LIVE_KV),payload=response.payload,rows=Array.isArray(payload?.response)?payload.response:[];attempts.push({date:utcDate(nowMs,offset),ok:true,rows:rows.length,quota:response.quota||null});if(!rows.length)continue;const enriched=await enrichApiFootballRows(payload,{url:url.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows,env?.LIVE_KV);const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);events.push(...keepFreshBet365(normalized.events,nowMs));}
    catch(error){attempts.push({date:utcDate(nowMs,offset),ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});if(error?.rateLimited===true)break;}
  }
  const byFixture=new Map();for(const event of events){const key=[canonicalTeam(event.homeTeam),canonicalTeam(event.awayTeam),event.startsAt].join('|');if(!byFixture.has(key))byFixture.set(key,event);}const unique=[...byFixture.values()];
  return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:unique,discovery:{attempted:true,targetedCandidates:false,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,attempts,recoveredEvents:unique.length,candidateMatchedEvents:0}};
}

module.exports={BET365_BOOKMAKER_ID,MAX_QUOTE_AGE_MS,MAX_KICKOFF_SKEW_MS,MAX_TARGETED_CANDIDATES,MAX_TARGETED_ODDS_PAGES_PER_DATE,canonicalTeam,teamCompatible,sameFixture,isFreshBet365,keepFreshBet365,remapToCandidates,candidateDate,fixtureDecoratedOddsRows,fetchTargetedCandidateBet365,fetchApiFootballBet365Reference};
