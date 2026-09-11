const { fromApiFootball, enrichApiFootballRows } = require('./provider-adapters');
const { requestApiFootballRows, apiFootballRateSnapshot } = require('../intelligence/api-football-backpressure');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');
const { exactFixtureMatch } = require('./api-football-third-bookmaker');
const { resolveApiFootballBaseUrl } = require('./api-football-proxy-base-url');

const BET365_BOOKMAKER_ID = 8;
// API-Football documents PREMATCH /odds as updating every 3 hours.
// This is the provider-capability window only. Strict pick recovery callers use 900s.
const MAX_QUOTE_AGE_MS = 3 * 60 * 60 * 1000;
const PICK_RECOVERY_MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_DATES = 2;
const MAX_UNIVERSE_PAGES_PER_DATE = 20;
const MAX_TARGETED_CANDIDATES = 12;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;

function clean(value){return String(value ?? '').trim();}
function utcDate(nowMs,offset=0){return new Date(nowMs + offset*24*60*60*1000).toISOString().slice(0,10);}
function quoteTime(row={}){const parsed=Date.parse(row.timestamp || row.quoteTimestamp || '');return Number.isFinite(parsed)?parsed:null;}
function quoteAgeLimit(options={}){
  const configured=Number(options?.maxQuoteAgeMs);
  if(Number.isFinite(configured)&&configured>=0)return Math.min(configured,MAX_QUOTE_AGE_MS);
  // stopAtFirstMatch:false is the governed multi-candidate pick recovery path used by
  // enrichWithBet365. It must inherit the pick pipeline's unchanged <=900s contract rather
  // than the provider's broader 3h capability window. Other callers keep the provider default.
  if(options?.stopAtFirstMatch===false)return PICK_RECOVERY_MAX_QUOTE_AGE_MS;
  return MAX_QUOTE_AGE_MS;
}
function canonicalTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function teamCompatible(left,right){const a=canonicalTeam(left),b=canonicalTeam(right);return Boolean(a&&b&&a===b);}
function sameTeamTokenShape(left,right){const a=canonicalTeam(left),b=canonicalTeam(right);if(!a||!b)return false;return a.split(' ').length===b.split(' ').length;}
function kickoffMs(event={}){return Date.parse(event.startsAt||event.startTime||event.kickoff||event.commenceTime||'');}
function fixtureRow(event={}){return{fixture:{date:event.startsAt||event.startTime||event.kickoff||event.commenceTime||null},teams:{home:{name:event.homeTeam||event.home||''},away:{name:event.awayTeam||event.away||''}}};}
function sameFixture(left={},right={}){const a=kickoffMs(left),b=kickoffMs(right);if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>MAX_KICKOFF_SKEW_MS)return false;if(!sameTeamTokenShape(left.homeTeam||left.home,right.homeTeam||right.home)||!sameTeamTokenShape(left.awayTeam||left.away,right.awayTeam||right.away))return false;return Boolean(exactFixtureMatch(left,[fixtureRow(right)]));}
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
function nearestFixtureRows(candidate={},fixtureRows=[],limit=3){
  const target=kickoffMs(candidate);
  if(!Number.isFinite(target))return[];
  return(Array.isArray(fixtureRows)?fixtureRows:[])
    .map(row=>({homeTeam:clean(row?.teams?.home?.name),awayTeam:clean(row?.teams?.away?.name),kickoff:row?.fixture?.date||null,fixtureId:row?.fixture?.id??null,deltaMinutes:Number.isFinite(Date.parse(row?.fixture?.date||''))?Math.round(Math.abs(Date.parse(row.fixture.date)-target)/60000):null}))
    .filter(row=>Number.isFinite(row.deltaMinutes))
    .sort((a,b)=>a.deltaMinutes-b.deltaMinutes)
    .slice(0,limit);
}
function rawBet365RowDiagnostic(rows=[],nowMs=Date.now()){
  const row=Array.isArray(rows)?rows[0]:null;
  if(!row)return{fixtureRowPresent:false,bet365BookmakerPresent:false,rawUpdate:null,ageSeconds:null,freshWithin900s:false,freshWithinProviderWindow:false,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,betNames:[],matchWinnerValues:null,bets:[]};
  const bet365=(Array.isArray(row.bookmakers)?row.bookmakers:[]).find(book=>Number(book?.id)===BET365_BOOKMAKER_ID||canonicalBookmakerKey(book?.name)==='bet365');
  const rawUpdate=row.update||null;
  const ageMs=rawUpdate?nowMs-Date.parse(rawUpdate):null;
  const ageSeconds=Number.isFinite(ageMs)?Math.round(ageMs/1000):null;
  if(!bet365)return{fixtureRowPresent:true,bet365BookmakerPresent:false,rawUpdate,ageSeconds,freshWithin900s:false,freshWithinProviderWindow:false,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,betNames:[],matchWinnerValues:null,bets:[]};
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
    matchWinnerValues:matchWinner?(Array.isArray(matchWinner.values)?matchWinner.values.map(value=>({value:value?.value,odd:value?.odd})):[]):null,
    // P0 2026-09-11 (CEO directive: the Bet365 odds connection must never have a single point of
    // failure): the raw, complete, unfiltered set of Bet365 markets for this fixture -- every bet
    // API-Football's own response actually carries, not just match winner. This lets a caller
    // build a full-market Bet365 payload from this SAME already-fetched row without a second
    // request, e.g. as a genuine cross-provider fallback when odds-api.io itself is rate-limited
    // or down (see rawBet365MarketPayload() below).
    bets
  };
}
// Repackages the raw API-Football Bet365 `bets` array (this provider's native shape:
// bets[].values[] with .value/.odd/.handicap) into the SAME raw shape odds-api.io's own payloads
// carry (payload.bookmakers.Bet365 = [{name, updatedAt, odds:[{selection,odd,line}]}]) --
// bet365-live-quote-normalizer.js's normalizeLiveQuotes()/normalizeBet365LiveQuotes() already
// parse exactly this shape regardless of which real provider produced it. This never invents a
// market, selection or price API-Football didn't itself report -- it is a pure reshape of the
// same real data, so the exact-identity and freshness gates downstream apply completely
// unchanged to whichever provider actually supplied the row.
function rawBet365MarketPayload(diagnostic={}){
  const bets=Array.isArray(diagnostic.bets)?diagnostic.bets:[];
  if(!bets.length)return null;
  return{bookmakers:{Bet365:bets.map(bet=>({
    name:clean(bet?.name||bet?.label),
    updatedAt:diagnostic.rawUpdate||null,
    odds:(Array.isArray(bet?.values)?bet.values:[]).map(value=>({selection:value?.value??value?.name??value?.label,odd:value?.odd,line:value?.handicap??value?.total??value?.line??null}))
  })).filter(market=>market.name&&market.odds.length)}};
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
async function requestPayload(fetchImpl,url,apiKey,store,lane='prematch'){
  let quota=null;
  try{
    const payload=await requestApiFootballRows({
      url,
      headers:{accept:'application/json','x-apisports-key':apiKey},
      fetchImpl,
      returnPayload:true,
      store,
      lane,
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

async function fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey,options={}){
  const stopAtFirstMatch=options.stopAtFirstMatch!==false,maxQuoteAgeMs=quoteAgeLimit(options);
  const base=resolveApiFootballBaseUrl(env);
  const attempts=[],matchedEvents=[],rawPayloadsByCandidateId={},dates=[...new Set(candidates.map(candidateDate).filter(Boolean))].slice(0,MAX_DATES);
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
        // P0 2026-09-11 (CEO directive: the Bet365 connection must never have a single point of
        // failure): capture the full raw Bet365 market payload for this candidate whenever the
        // row is genuinely present and within the provider's own capability freshness window --
        // independent of whether fromApiFootball()'s match_winner-oriented matching below
        // succeeds, so a caller needing e.g. a live totals/handicap market (not match_winner) can
        // still recover a real, complete Bet365 quote from this SAME already-made request.
        if(rawDiagnostic.bet365BookmakerPresent&&rawDiagnostic.freshWithinProviderWindow){
          const rawPayload=rawBet365MarketPayload(rawDiagnostic);
          if(rawPayload&&candidateId)rawPayloadsByCandidateId[candidateId]={payload:rawPayload,rawUpdate:rawDiagnostic.rawUpdate,ageSeconds:rawDiagnostic.ageSeconds};
        }
        let matched=false;
        if(rows.length){
          const enriched=await enrichApiFootballRows(payload,{url:oddsUrl.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows,env?.LIVE_KV,'prematch');
          const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);
          const fresh=keepFreshBet365(normalized.events,nowMs,maxQuoteAgeMs),mapped=remapToCandidates(fresh,[candidate]);
          if(mapped.length){
            matchedEvents.push(...mapped);
            attempts.push({stage:'CANDIDATE_MATCH',candidateId,...candidateIdentity,date,fixtureId,ok:true,reason:null,requestedMaxQuoteAgeMs:maxQuoteAgeMs});
            matched=true;
            if(stopAtFirstMatch)return{events:matchedEvents,attempts,targetCandidatesAttempted,rateLimited:false,maxQuoteAgeMs,rawPayloadsByCandidateId};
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
  return{events:matchedEvents,attempts,targetCandidatesAttempted,rateLimited,maxQuoteAgeMs,rawPayloadsByCandidateId};
}
async function fetchApiFootballBet365Reference(env={},fetchImpl=fetch,nowMs=Date.now(),candidates=[],options={}){
  const apiKey=clean(env.BETPRO_API_FOOTBALL_KEY),maxQuoteAgeMs=quoteAgeLimit(options);
  if(!apiKey)return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:{attempted:false,reason:'API_FOOTBALL_KEY_REQUIRED'}};
  if(Array.isArray(candidates)&&candidates.length){
    const targeted=await fetchTargetedCandidateBet365(env,fetchImpl,nowMs,candidates,apiKey,options);
    return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:targeted.events,rawPayloadsByCandidateId:targeted.rawPayloadsByCandidateId||{},discovery:{attempted:true,targetedCandidates:true,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:targeted.maxQuoteAgeMs,maxTargetedCandidates:MAX_TARGETED_CANDIDATES,attempts:targeted.attempts,recoveredEvents:targeted.events.length,candidateMatchedEvents:targeted.events.length,targetCandidatesAttempted:targeted.targetCandidatesAttempted,rateLimited:targeted.rateLimited}};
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
          const enriched=await enrichApiFootballRows(payload,{url:url.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows,env?.LIVE_KV,'prematch');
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
  return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:unique,rawPayloadsByCandidateId:{},discovery:{attempted:true,targetedCandidates:false,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs,attempts,recoveredEvents:unique.length,candidateMatchedEvents:0,maxPagesPerDate:MAX_UNIVERSE_PAGES_PER_DATE,rateLimited:universeRateLimited}};
}

module.exports={BET365_BOOKMAKER_ID,MAX_QUOTE_AGE_MS,PICK_RECOVERY_MAX_QUOTE_AGE_MS,MAX_KICKOFF_SKEW_MS,MAX_TARGETED_CANDIDATES,MAX_UNIVERSE_PAGES_PER_DATE,quoteAgeLimit,canonicalTeam,teamCompatible,sameFixture,isFreshBet365,keepFreshBet365,remapToCandidates,candidateDate,fixtureDecoratedOddsRows,rawBet365RowDiagnostic,rawBet365MarketPayload,nearestFixtureRows,fetchTargetedCandidateBet365,fetchApiFootballBet365Reference};