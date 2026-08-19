const { fromApiFootball, enrichApiFootballRows } = require('./provider-adapters');
const { requestApiFootballRows, apiFootballRateSnapshot } = require('../intelligence/api-football-backpressure');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');
const { exactFixtureMatch } = require('./api-football-third-bookmaker');
const { resolveApiFootballBaseUrl } = require('./api-football-proxy-base-url');

const BET365_BOOKMAKER_ID = 8;
// API-Football documents PREMATCH /odds as updating every 3 hours.
// This is the provider-capability window only. Strict pick recovery callers may
// request a smaller maxQuoteAgeMs (BetPro uses 900s) without changing other uses.
const MAX_QUOTE_AGE_MS = 3 * 60 * 60 * 1000;
const MAX_DATES = 2;
// Bounded Bet365-first universe scan. Production run 31486275685 on 2026-08-11
// traversed all 10 allowed pages for the current date while API-Football declared
// 15 real pages and still had 418+ requests/minute remaining after the full governed
// cycle. Twenty pages/date covers the observed provider universe with headroom while
// shared backpressure still fails closed on a real provider rate limit. No freshness
// or acceptance gate changes.
const MAX_UNIVERSE_PAGES_PER_DATE = 20;
// 2026-08-09 (issue #837, PR #922 real production evidence, run 31328794007 against main
// 145ae309 at a timing offset clear of the hourly PREMATCH cron): with the fixture-ID-first
// lookup, a real cycle completed 5 of 6 planned real requests before external per-minute
// contention cut it short -- the 2 same-date candidates actually tried both failed the
// (unchanged) 15-minute freshness gate honestly, not a rate limit, leaving up to 13 more
// real same-date candidates never attempted despite real headroom. Raising the per-date cap
// spends more of that already-evidenced headroom searching for a genuinely fresh quote; it
// does not touch MAX_QUOTE_AGE_MS, Bet365-mandatory, or any bookmaker-count threshold.
//
// 2026-08-19: production now feeds 100+ PREMATCH events into this recovery while odds-api.io
// can remain in a 429 cooldown and API-Football is healthy. Keeping the old cap at 6 meant a
// prioritized candidate ranked 7th-12th on the same date could never even receive the real
// fixture + Bet365 lookup despite the previously observed ~450 req/min provider headroom.
// Twelve candidates/date keeps the recovery bounded (max ~26 requests across two dates:
// one /fixtures catalogue plus up to twelve /odds lookups per date), preserves immediate
// fail-closed backpressure on a real rate limit, and does not change the 900s pick freshness
// requirement or any downstream acceptance gate.
const MAX_TARGETED_CANDIDATES = 12;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;

function clean(value){return String(value ?? '').trim();}
function utcDate(nowMs,offset=0){return new Date(nowMs + offset*24*60*60*1000).toISOString().slice(0,10);}
function quoteTime(row={}){const parsed=Date.parse(row.timestamp || row.quoteTimestamp || '');return Number.isFinite(parsed)?parsed:null;}
function quoteAgeLimit(options={}){const configured=Number(options?.maxQuoteAgeMs);return Number.isFinite(configured)&&configured>=0?Math.min(configured,MAX_QUOTE_AGE_MS):MAX_QUOTE_AGE_MS;}
function canonicalTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function teamCompatible(left,right){const a=canonicalTeam(left),b=canonicalTeam(right);return Boolean(a&&b&&a===b);}
function kickoffMs(event={}){return Date.parse(event.startsAt||event.startTime||event.kickoff||event.commenceTime||'');}
function sameFixture(left={},right={}){const a=kickoffMs(left),b=kickoffMs(right);return teamCompatible(left.homeTeam||left.home,right.homeTeam||right.home)&&teamCompatible(left.awayTeam||left.away,right.awayTeam||right.away)&&Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=MAX_KICKOFF_SKEW_MS;}
function isFreshBet365(row={},nowMs=Date.now(),maxQuoteAgeMs=MAX_QUOTE_AGE_MS){
  if(canonicalBookmakerKey(row.bookmaker)!=='bet365')return false;
  const stamp=quoteTime(row),age=stamp===null?NaN:nowMs-stamp,limit=Math.min(Math.max(0,Number(maxQuoteAgeMs)||0),MAX_QUOTE_AGE_MS);
  return Number.isFinite(age)&&age>=0&&age<=limit&&Number(row.decimalOdd)>1;
}
function keepFreshBet365(events=[],nowMs=Date.now(),maxQuoteAgeMs=MAX_QUOTE_AGE_MS){
  return (Array.isArray(events)?events:[]).flatMap(event=>{
    const odds=(Array.isArray(event.odds)?event.odds:[]).filter(row=>isFreshBet365(row,nowMs,maxQuoteAgeMs));
    return odds.length?[{...event,odds}]:[];
  });
}
// 2026-08-12 CEO directive (issue #421): "API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND" alone cannot
// distinguish a genuine coverage gap (API-Football simply never lists this fixture) from a real
// alias/kickoff-skew bug (the fixture is there, close in time, but exactFixtureMatch's team-name
// normalization didn't recognize it). This reports the nearest 3 same-date fixture rows by
// kickoff delta regardless of team-name match, purely for diagnosis -- exactFixtureMatch's own
// matching logic (and the 20-minute kickoff tolerance it enforces) is unchanged.
function nearestFixtureRows(candidate={},fixtureRows=[],limit=3){
  const target=kickoffMs(candidate);
  if(!Number.isFinite(target))return[];
  return(Array.isArray(fixtureRows)?fixtureRows:[])
    .map(row=>({homeTeam:clean(row?.teams?.home?.name),awayTeam:clean(row?.teams?.away?.name),kickoff:row?.fixture?.date||null,fixtureId:row?.fixture?.id??null,deltaMinutes:Number.isFinite(Date.parse(row?.fixture?.date||''))?Math.round(Math.abs(Date.parse(row.fixture.date)-target)/60000):null}))
    .filter(row=>Number.isFinite(row.deltaMinutes))
    .sort((a,b)=>a.deltaMinutes-b.deltaMinutes)
    .slice(0,limit);
}
// 2026-08-12 CEO directive (issue #421): "API_FOOTBALL_BET365_QUOTE_NOT_FRESH_OR_MISSING" was a
// real conclusion but an opaque one -- it never distinguished a genuinely missing Bet365 entry
// from one that was present but simply older than the 15-minute freshness window, and never
// exposed the raw quote so that could be verified rather than guessed. This inspects the raw
// /odds?fixture=ID&bookmaker=8 response row (before any normalization) and reports exactly what
// API-Football returned: whether bookmaker id 8 is present at all, its own real update
// timestamp and age, which bet names it carries, and (when present) the raw Match Winner values
// -- purely additive diagnostics, never used to relax the unchanged 900s freshness gate.
function rawBet365RowDiagnostic(rows=[],nowMs=Date.now()){
  const row=Array.isArray(rows)?rows[0]:null;
  if(!row)return{fixtureRowPresent:false,bet365BookmakerPresent:false,rawUpdate:null,ageSeconds:null,freshWithin900s:false,freshWithinProviderWindow:false,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,betNames:[],matchWinnerValues:null};
  const bet365=(Array.isArray(row.bookmakers)?row.bookmakers:[]).find(book=>Number(book?.id)===BET365_BOOKMAKER_ID||canonicalBookmakerKey(book?.name)==='bet365');
  const rawUpdate=row.update||null;
  const ageMs=rawUpdate?nowMs-Date.parse(rawUpdate):null;
  const ageSeconds=Number.isFinite(ageMs)?Math.round(ageMs/1000):null;
  if(!bet365)return{fixtureRowPresent:true,bet365BookmakerPresent:false,rawUpdate,ageSeconds,freshWithin900s:false,freshWithinProviderWindow:false,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,betNames:[],matchWinnerValues:null};
  const bets=Array.isArray(bet365.bets)?bet365.bets:[];
  const matchWinner=bets.find(bet=>clean(bet?.name).toLowerCase()==='match winner'||clean(bet?.name).toLowerCase()==='1x2');
  return{
    fixtureRowPresent:true,
    bet365BookmakerPresent:true,
    rawUpdate,
    ageSeconds,
    freshWithin900s:Number.isFinite(ageSeconds)&&ageSeconds>=0&&ageSeconds<=900,
    freshWithinProviderWindow:Number.isFinite(ageSeconds)&&ageSeconds>=0&&ageSeconds*1000<=MAX_QUOTE_AGE_MS,
    maxQuoteAgeMs:MAX_QUOTE_AGE_MS,
    betNames:bets.map(bet=>clean(bet?.name)).filter(Boolean),
    matchWinnerValues:matchWinner?(Array.isArray(matchWinner.values)?matchWinner.values.map(value=>({value:value?.value,odd:value?.odd})):[]):null
  };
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

// 2026-08-09 real evidence (issue #837, PR #921 validation run 31326200150 against main
// 554f57bf): the date+bookmaker pagination this function used until now has to scan EVERY
// fixture with a Bet365 quote on a date hoping to stumble onto the exact target -- production
// evidence showed the real per-minute budget exhausted after only 2 of up to 40 real pages,
// before ever reaching a matching fixture. api-football-third-bookmaker.js (the sibling module
// recovering a THIRD bookmaker) already solves this efficiently: resolve the specific real
// fixture ID via one /fixtures?date=X request (matched with the exact same conservative
// home/away/kickoff identity this module already enforces), then request
// /odds?fixture=ID&bookmaker=8 directly -- exactly one targeted odds request per candidate
// instead of up to 10 pages of every fixture on that date. Reuses that module's already-tested
// exactFixtureMatch rather than duplicating fixture-matching logic.
// 2026-08-12 CEO efficiency directive (issue #421, real run 31626910130): this used to return as
// soon as it found ONE fresh match, which was fine for its original single-candidate recovery
// callers (resilient-bet365-recovery-priority.test.js deliberately relies on that to spend only
// one real request on the highest-priority candidate) but forced enrichWithBet365 to invoke this
// whole function once PER EVENT to get multi-event coverage -- and every one of those calls
// re-requested the SAME date's /fixtures catalogue from scratch (7 real events sharing only 2
// real dates produced 7 real /fixtures requests instead of 2). stopAtFirstMatch defaults to true
// so every existing reactive-recovery caller keeps its exact tested behavior; only
// enrichWithBet365's new primary batch call opts into stopAtFirstMatch:false to accumulate every
// match across a whole batch of events with exactly one /fixtures request per distinct date --
// still bounded by MAX_DATES and MAX_TARGETED_CANDIDATES, still stops immediately on a real rate
// limit either way.
async function fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey,options={}){
  const stopAtFirstMatch=options.stopAtFirstMatch!==false,maxQuoteAgeMs=quoteAgeLimit(options);
  const base=resolveApiFootballBaseUrl(env);
  const attempts=[],matchedEvents=[],dates=[...new Set(candidates.map(candidateDate).filter(Boolean))].slice(0,MAX_DATES);
  let targetCandidatesAttempted=0,rateLimited=false;
  for(const date of dates){
    const dateCandidates=candidates.filter(candidate=>candidateDate(candidate)===date).slice(0,MAX_TARGETED_CANDIDATES);
    if(!dateCandidates.length)continue;
    targetCandidatesAttempted+=dateCandidates.length;
    const fixturesUrl=new URL('/fixtures',base);fixturesUrl.searchParams.set('date',date);fixturesUrl.searchParams.set('timezone','UTC');
    let fixtureRows=[];
    try{
      const fixturesResponse=await requestPayload(fetchImpl,fixturesUrl.toString(),apiKey,env?.LIVE_KV);
      fixtureRows=Array.isArray(fixturesResponse.payload?.response)?fixturesResponse.payload.response:[];
      attempts.push({stage:'FIXTURES',date,ok:true,rows:fixtureRows.length,quota:fixturesResponse.quota||null});
    }catch(error){
      attempts.push({stage:'FIXTURES',date,ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});
      if(error?.rateLimited===true){rateLimited=true;break;}
      continue;
    }
    for(const candidate of dateCandidates){
      const candidateId=clean(candidate.id||candidate.eventId)||null;
      const candidateIdentity={homeTeam:clean(candidate.homeTeam||candidate.home)||null,awayTeam:clean(candidate.awayTeam||candidate.away)||null,kickoff:candidate.startsAt||candidate.startTime||candidate.kickoff||null,competition:clean(candidate.competition||candidate.league)||null};
      const matchedFixture=exactFixtureMatch(candidate,fixtureRows);
      const fixtureId=matchedFixture?.fixture?.id??null;
      if(!fixtureId){
        attempts.push({stage:'CANDIDATE_MATCH',candidateId,...candidateIdentity,date,ok:false,reason:'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND',nearestFixtures:nearestFixtureRows(candidate,fixtureRows)});
        continue;
      }
      const oddsUrl=new URL('/odds',base);oddsUrl.searchParams.set('fixture',String(fixtureId));oddsUrl.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));oddsUrl.searchParams.set('page','1');
      try{
        const response=await requestPayload(fetchImpl,oddsUrl.toString(),apiKey,env?.LIVE_KV),payload=response.payload,rows=Array.isArray(payload?.response)?payload.response:[];
        const rawDiagnostic=rawBet365RowDiagnostic(rows,nowMs);
        attempts.push({stage:'ODDS_FIXTURE',date,fixtureId,...candidateIdentity,ok:true,rows:rows.length,quota:response.quota||null,rawBet365:rawDiagnostic,requestedMaxQuoteAgeMs:maxQuoteAgeMs});
        let matched=false;
        if(rows.length){
          const enriched=await enrichApiFootballRows(payload,{url:oddsUrl.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows,env?.LIVE_KV);
          const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);
          const fresh=keepFreshBet365(normalized.events,nowMs,maxQuoteAgeMs),mapped=remapToCandidates(fresh,[candidate]);
          if(mapped.length){
            matchedEvents.push(...mapped);
            attempts.push({stage:'CANDIDATE_MATCH',candidateId,...candidateIdentity,date,fixtureId,ok:true,reason:null,requestedMaxQuoteAgeMs:maxQuoteAgeMs});
            matched=true;
            if(stopAtFirstMatch)return{events:matchedEvents,attempts,targetCandidatesAttempted,rateLimited:false,maxQuoteAgeMs};
          }
        }
        if(!matched){
          const rawDiag=rows.length?rawDiagnostic:null;
          const freshWithinRequestedWindow=Number.isFinite(rawDiag?.ageSeconds)&&rawDiag.ageSeconds>=0&&rawDiag.ageSeconds*1000<=maxQuoteAgeMs;
          const reason=!rows.length?'API_FOOTBALL_NO_ODDS_ROW_FOR_FIXTURE':(!rawDiag.bet365BookmakerPresent?'API_FOOTBALL_BET365_NOT_IN_RESPONSE':(!rawDiag.freshWithinProviderWindow||!freshWithinRequestedWindow?'API_FOOTBALL_BET365_QUOTE_STALE':'API_FOOTBALL_BET365_MATCH_WINNER_MARKET_MISSING'));
          attempts.push({stage:'CANDIDATE_MATCH',candidateId,...candidateIdentity,date,fixtureId,ok:false,reason,rawBet365:rawDiag,requestedMaxQuoteAgeMs:maxQuoteAgeMs});
        }
      }catch(error){
        attempts.push({stage:'ODDS_FIXTURE',date,fixtureId,ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});
        if(error?.rateLimited===true){rateLimited=true;break;}
      }
    }
    if(rateLimited)break;
  }
  return{events:matchedEvents,attempts,targetCandidatesAttempted,rateLimited,maxQuoteAgeMs};
}
async function fetchApiFootballBet365Reference(env={},fetchImpl=fetch,nowMs=Date.now(),candidates=[],options={}){
  const apiKey=clean(env.BETPRO_API_FOOTBALL_KEY),maxQuoteAgeMs=quoteAgeLimit(options);
  if(!apiKey)return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:{attempted:false,reason:'API_FOOTBALL_KEY_REQUIRED'}};
  if(Array.isArray(candidates)&&candidates.length){
    const targeted=await fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey,options);
    return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:targeted.events,discovery:{attempted:true,targetedCandidates:true,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:targeted.maxQuoteAgeMs,maxTargetedCandidates:MAX_TARGETED_CANDIDATES,attempts:targeted.attempts,recoveredEvents:targeted.events.length,candidateMatchedEvents:targeted.events.length,targetCandidatesAttempted:targeted.targetCandidatesAttempted,rateLimited:targeted.rateLimited}};
  }
  const base=resolveApiFootballBaseUrl(env);
  const attempts=[],events=[];
  let universeRateLimited=false;
  for(let offset=0;offset<MAX_DATES;offset+=1){
    const date=utcDate(nowMs,offset);
    let page=1,totalPages=1;
    while(page<=Math.min(totalPages,MAX_UNIVERSE_PAGES_PER_DATE)){
      const url=new URL('/odds',base);url.searchParams.set('date',date);url.searchParams.set('timezone','UTC');url.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));url.searchParams.set('page',String(page));
      try{
        const response=await requestPayload(fetchImpl,url.toString(),apiKey,env?.LIVE_KV),payload=response.payload,rows=Array.isArray(payload?.response)?payload.response:[];
        const providerTotal=Number(payload?.paging?.total);
        totalPages=Number.isFinite(providerTotal)&&providerTotal>0?Math.min(Math.floor(providerTotal),MAX_UNIVERSE_PAGES_PER_DATE):1;
        attempts.push({date,page,ok:true,rows:rows.length,totalPages,providerTotalPages:Number.isFinite(providerTotal)?Math.floor(providerTotal):null,quota:response.quota||null});
        if(rows.length){
          const enriched=await enrichApiFootballRows(payload,{url:url.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows,env?.LIVE_KV);
          const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);
          events.push(...keepFreshBet365(normalized.events,nowMs,maxQuoteAgeMs));
        }
      }catch(error){
        attempts.push({date,page,ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true,classification:error?.classification||null,retryAfterSeconds:Number.isFinite(error?.retryAfterSeconds)?error.retryAfterSeconds:null,quota:error?.providerQuota||null,rateSnapshot:apiFootballRateSnapshot()});
        if(error?.rateLimited===true)universeRateLimited=true;
        break;
      }
      page+=1;
    }
    if(universeRateLimited)break;
  }
  const byFixture=new Map();for(const event of events){const key=[canonicalTeam(event.homeTeam),canonicalTeam(event.awayTeam),event.startsAt].join('|');if(!byFixture.has(key))byFixture.set(key,event);}const unique=[...byFixture.values()];
  return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:unique,discovery:{attempted:true,targetedCandidates:false,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs,attempts,recoveredEvents:unique.length,candidateMatchedEvents:0,maxPagesPerDate:MAX_UNIVERSE_PAGES_PER_DATE,rateLimited:universeRateLimited}};
}

module.exports={BET365_BOOKMAKER_ID,MAX_QUOTE_AGE_MS,MAX_KICKOFF_SKEW_MS,MAX_TARGETED_CANDIDATES,MAX_UNIVERSE_PAGES_PER_DATE,quoteAgeLimit,canonicalTeam,teamCompatible,sameFixture,isFreshBet365,keepFreshBet365,remapToCandidates,candidateDate,fixtureDecoratedOddsRows,rawBet365RowDiagnostic,nearestFixtureRows,fetchTargetedCandidateBet365,fetchApiFootballBet365Reference};