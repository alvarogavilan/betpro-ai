import { readBet365FootballMirrorIndex, readBet365FootballMirrorEvent, persistBet365FootballRawPayload } from '../ingestion/bet365-football-raw-mirror.js';
import normalizer from '../ingestion/bet365-market-normalizer.js';
import referenceJoiner from '../ingestion/bet365-reference-joiner.js';
import { fetchBet365PrematchEvents, fetchBet365Reference } from '../ingestion/odds-api-io-bet365-adapter.js';

const text=v=>String(v??'').trim();
// 2026-09-09 (P0, real bug found while adding on-demand fixture-resolution test coverage):
// Number(null)===0, so a naive `Number(v)` here silently turned a genuinely lineless candidate
// (feed-pipeline.js's quoteDimensions sets line:null for every NO_LINE_MARKET_FAMILIES market --
// match_winner, btts, double_chance, draw_no_bet) into the numeric value 0 instead of null, while
// the matching real Bet365 quote for that same lineless market carries no `line` key at all
// (undefined). lineEq(undefined, null) then compared null against a fabricated 0 and always
// returned false -- meaning EVERY exact-quote verification for a no-line market family failed
// with BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND regardless of how correct and fresh the real
// Bet365 quote actually was. Fixed with the same null/undefined/''-guard already used everywhere
// else in this codebase for exactly this class of bug.
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const cleanTeam=v=>text(v).toLowerCase().replace(/[^a-z0-9]+/g,'');
const lineEq=(a,b)=>{const x=num(a),y=num(b);if(x===null&&y===null)return true;if(x===null||y===null)return false;return Math.abs(x-y)<1e-9;};
const sameText=(a,b)=>text(a).toLowerCase()===text(b).toLowerCase();

function candidateFixture(candidate={}){
  return {id:text(candidate.fixtureId),eventId:text(candidate.fixtureId),homeTeam:text(candidate.homeTeam),awayTeam:text(candidate.awayTeam),startsAt:candidate.kickoff||null,date:candidate.kickoff||null};
}
function fallbackSameFixture(a={},b={}){
  const sameTeams=cleanTeam(a.homeTeam)===cleanTeam(b.homeTeam)&&cleanTeam(a.awayTeam)===cleanTeam(b.awayTeam);
  if(!sameTeams)return false;
  const ax=Date.parse(a.startsAt||a.date||''),bx=Date.parse(b.startsAt||b.date||'');
  return Number.isFinite(ax)&&Number.isFinite(bx)?Math.abs(ax-bx)<=15*60*1000:true;
}
function matchesFixture(a,b){try{return referenceJoiner?.sameFixture?.(a,b)===true||fallbackSameFixture(a,b);}catch{return fallbackSameFixture(a,b);}}

function normalizedQuotes(snapshot={}){
  const markets=Array.isArray(snapshot.markets)?snapshot.markets:[];
  return normalizer.normalizeBet365MarketRows(markets,{bookmaker:'Bet365',timestamp:snapshot.payloadUpdatedAt||snapshot.capturedAt||null,context:{homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam}});
}
function quoteMatches(candidate={},quote={}){
  const market=text(candidate.market||candidate.family);
  const family=normalizer.canonicalFamily(market)||market;
  const period=text(candidate.period||'full_match')||'full_match';
  return sameText(quote.family||quote.market,family)&&sameText(quote.period||'full_match',period)&&sameText(quote.selection,candidate.selection)&&lineEq(quote.line,candidate.line);
}

// 2026-09-09 (P0, real production evidence): the pre-built mirror index is populated by a
// SEPARATE, unguided cron (bet365-football-mirror-cycle.js) that just grabs odds-api.io's first
// 20-40 "pending" football events globally with zero relevance to what the real PREMATCH pipeline
// actually found and priced this cycle -- real evidence showed the mirror's own sample dominated
// by unrelated minor leagues (Uganda, Tanzania, Paraguay, Malaysia FA Cup) while the governed
// cycle's real accepted candidate came from a completely different, unrelated fixture. A genuinely
// good candidate (real Bet365 reference, real independent model, real positive EV) was therefore
// failing this final pre-send check with BET365_MIRROR_FIXTURE_NOT_FOUND for a purely structural
// reason -- the mirror never happened to sample that exact fixture -- not because no real,
// verifiable Bet365 quote for it actually exists. odds-api.io's own Bet365 catalog
// (fetchBet365PrematchEvents) is the SAME real catalog the main PREMATCH pipeline already queries
// this cycle to guide discovery (provider-orchestrator.js's activeDiscoveryFeed) -- it is cached
// (CATALOG_CACHE_KEY), so calling it again here is a cache hit, not a new request, in the common
// case where this candidate was found in the same real cycle. On a genuine cache miss this costs
// at most one bounded catalog fetch plus one bounded per-event odds fetch (never a retry loop),
// and any failure (missing key, rate limit, no match) falls through to the exact same fail-closed
// BET365_MIRROR_FIXTURE_NOT_FOUND this function already returned -- never fabricates a quote, never
// relaxes the exact market/selection/line/price match required below.
async function resolveOnDemandSnapshot(env={},candidate={},target={},options={}){
  const apiKey=text(env.BETPRO_ODDS_API_IO_KEY);
  if(!apiKey)return null;
  const fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now());
  try{
    const catalog=await fetchBet365PrematchEvents(env,fetchImpl,nowMs);
    const matched=(Array.isArray(catalog)?catalog:[]).find(item=>matchesFixture(target,item));
    if(!matched)return null;
    const {payload}=await fetchBet365Reference(apiKey,matched,fetchImpl);
    if(!Array.isArray(payload?.bookmakers?.Bet365)||!payload.bookmakers.Bet365.length)return null;
    await persistBet365FootballRawPayload(env,payload,matched,nowMs);
    return readBet365FootballMirrorEvent(env,matched.id);
  }catch{
    return null;
  }
}

async function freshMirrorSnapshot(env,eventId,nowMs,maxAgeMs){
  const snapshot=await readBet365FootballMirrorEvent(env,eventId);
  const capturedMs=Date.parse(snapshot?.capturedAt||''),ageMs=nowMs-capturedMs;
  const fresh=Boolean(snapshot)&&Number.isFinite(capturedMs)&&ageMs>=0&&ageMs<=maxAgeMs;
  return{snapshot:snapshot||null,fresh};
}
// 2026-09-13 (real production evidence, P0 issue #837: a genuinely good, real accepted PREMATCH
// candidate this cycle failed BET365_MIRROR_QUOTE_STALE and never reached the CEO at all): the
// broad mirror index is refreshed by a SEPARATE, unguided cron sampling a bounded batch of
// pending events each cycle (see resolveOnDemandSnapshot's own comment below) -- a real fixture
// the PREMATCH pipeline just found a genuine, positive-EV candidate for can legitimately sit
// stale in that broad sample between refreshes. Previously, finding ANY row here (even a stale
// one) skipped the on-demand refresh entirely, so this failed even though a fresh, targeted
// quote for that exact fixture was one bounded real API call away. This function only ever runs
// for the small number of candidates that already passed every other real gate (never the full
// per-cycle opportunity set), so falling through to on-demand on staleness costs at most one
// bounded catalog + per-event fetch per candidate -- the same real budget already documented and
// accepted for the "not found at all" case.
async function resolveMirrorSnapshot(env={},candidate={},options={}){
  const index=await readBet365FootballMirrorIndex(env);
  const rows=Array.isArray(index?.events)?index.events:[];
  const target=candidateFixture(candidate);
  let row=rows.find(r=>text(r.eventId)===text(candidate.fixtureId));
  if(!row){const matches=rows.filter(r=>matchesFixture(target,{eventId:r.eventId,homeTeam:r.homeTeam,awayTeam:r.awayTeam,startsAt:r.startsAt}));if(matches.length===1)row=matches[0];}
  const nowMs=Number(options.nowMs??Date.now()),maxAgeMs=Number(options.maxAgeMs??(candidate.live===true?60_000:900_000));
  const broad=row?await freshMirrorSnapshot(env,row.eventId,nowMs,maxAgeMs):{snapshot:null,fresh:false};
  if(broad.fresh)return broad.snapshot;
  const onDemand=await resolveOnDemandSnapshot(env,candidate,target,options);
  return onDemand||broad.snapshot;
}

export async function verifyExactBet365Quote(env={},candidate={},options={}){
  const nowMs=Number(options.nowMs??Date.now()),maxAgeMs=Number(options.maxAgeMs??(candidate.live===true?60_000:900_000));
  const snapshot=await resolveMirrorSnapshot(env,candidate,{...options,nowMs,maxAgeMs});
  if(!snapshot)return{ok:false,blockers:['BET365_MIRROR_FIXTURE_NOT_FOUND'],verified:null};
  const capturedMs=Date.parse(snapshot.capturedAt||''),ageMs=nowMs-capturedMs;
  if(!Number.isFinite(capturedMs)||ageMs<0||ageMs>maxAgeMs)return{ok:false,blockers:['BET365_MIRROR_QUOTE_STALE'],verified:null,ageMs:Number.isFinite(ageMs)?ageMs:null,maxAgeMs};
  const quotes=normalizedQuotes(snapshot),quote=quotes.find(q=>quoteMatches(candidate,q));
  if(!quote)return{ok:false,blockers:['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND'],verified:null,mirrorEventId:snapshot.eventId,marketCount:snapshot.marketCount};
  const price=num(quote.decimalOdd),candidatePrice=num(candidate.odds);
  if(price===null||price<=1)return{ok:false,blockers:['BET365_EXACT_ODD_INVALID'],verified:null};
  if(candidatePrice!==null&&Math.abs(price-candidatePrice)>1e-9)return{ok:false,blockers:['BET365_EXACT_ODD_MISMATCH'],verified:{...quote,capturedAt:snapshot.capturedAt,mirrorEventId:snapshot.eventId},candidateOdd:candidatePrice};
  return{ok:true,blockers:[],verified:{...quote,capturedAt:snapshot.capturedAt,mirrorEventId:snapshot.eventId,homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam}};
}

export default {verifyExactBet365Quote};
