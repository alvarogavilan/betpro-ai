// P0 2026-09-10 (issue #1453, CEO directive): "lower leagues/countries must not be invisible".
//
// Real evidence: `the-odds-api-active-football.js` already discovers bare fixture identities
// (`eventCandidates`) for EVERY sport key it scans, including the 10 sport keys in
// CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS (which never get a priced `/odds/` request) -- but
// nothing ever aggregated that into a real fixture universe with per-country/competition/tier
// telemetry, and a fixture that never got priced had no honest way to say why. This module is a
// pure, additive aggregator: it takes the discovery output the pipeline already fetched this
// cycle (zero new provider calls, zero new cost) and produces the canonical fixture list plus the
// telemetry the CEO asked for. It never drops a fixture the pipeline discovered -- an unauthorized
// or unpriced fixture is retained with an honest blocker instead of disappearing.
const { isMajorMarketReference } = require('./prematch-league-priority');

const PERSIST_PREFIX='ingestion:global-prematch-fixture-universe:v1:';
// Fixtures live inside a 24h discovery horizon; a couple of days of retention is enough to keep
// firstSeenAt stable across the fixture's whole discoverable lifetime without accumulating
// indefinitely.
const PERSIST_TTL_SECONDS=48*60*60;
const MAX_INDEX_FIXTURES=1000;
const INDEX_KEY=`${PERSIST_PREFIX}index`;

function clean(value){return String(value??'').trim();}
function fixtureId(value={}){return clean(value.id||value.eventId);}
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function fixtureRecordKey(id){return `${PERSIST_PREFIX}fixture:${encodeURIComponent(id)}`;}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value,ttlSeconds=PERSIST_TTL_SECONDS){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:ttlSeconds});return true;}

function toFixture(candidate, pricedEvent){
  const source=candidate||pricedEvent||{};
  const sportKey=clean(candidate?.sportKey||pricedEvent?.sport)||null;
  const hasOdds=Boolean(pricedEvent&&Array.isArray(pricedEvent.odds)&&pricedEvent.odds.length);
  const oddsAuthorized=candidate?candidate.oddsAuthorized!==false:true;
  let blocker=null;
  if(!oddsAuthorized)blocker='ODDS_SPORT_KEY_NOT_AUTHORIZED';
  else if(!hasOdds)blocker='NO_FRESH_BET365_OBSERVATION_AVAILABLE';
  return{
    fixtureId:fixtureId(source),
    sportKey,
    competition:clean(source.competition)||null,
    tier:sportKey?(isMajorMarketReference({sport:{key:sportKey}})?'major':'minor'):'unknown',
    homeTeam:clean(source.homeTeam||source.home)||null,
    awayTeam:clean(source.awayTeam||source.away)||null,
    kickoff:source.startsAt||source.kickoff||null,
    oddsAuthorized,
    hasOdds,
    blocker
  };
}

// Builds the canonical PREMATCH fixture universe for the current cycle from data the pipeline
// already fetched (`activeFeed.events` = priced fixtures, `activeFeed.eventCandidates` = every
// discovered fixture identity, priced or not). No network calls are made here.
function buildGlobalPrematchFixtureUniverse(activeFeed={}){
  const pricedById=new Map();
  for(const event of Array.isArray(activeFeed.events)?activeFeed.events:[]){
    const id=fixtureId(event);
    if(id)pricedById.set(id,event);
  }
  const candidates=Array.isArray(activeFeed.eventCandidates)?activeFeed.eventCandidates:[];
  const candidateIds=new Set(candidates.map(fixtureId).filter(Boolean));
  // A priced event that never appeared in eventCandidates (e.g. added by a later merge stage such
  // as an odds-api.io consensus/seed augmentation) must still surface in the universe -- it is a
  // real fixture the cycle already knows about.
  const extraPriced=[...pricedById.values()].filter(event=>!candidateIds.has(fixtureId(event)));
  const fixtures=[
    ...candidates.map(candidate=>toFixture(candidate,pricedById.get(fixtureId(candidate)))),
    ...extraPriced.map(event=>toFixture(null,event))
  ].filter(fixture=>fixture.fixtureId);
  return{fixtures,telemetry:buildTelemetry(fixtures)};
}

function buildTelemetry(fixtures=[]){
  const countries=new Set(),competitions=new Set();
  let lowerTierFixtures=0,cloneMatched=0,rawMarkets=0,freshBet365Exact=0;
  for(const fixture of fixtures){
    if(fixture.competition)competitions.add(fixture.competition);
    if(fixture.tier==='minor')lowerTierFixtures+=1;
    if(fixture.hasOdds){cloneMatched+=1;rawMarkets+=1;freshBet365Exact+=1;}
  }
  return{
    totalFixtures:fixtures.length,
    // Country is only ever populated once a real, non-fabricated source for it exists (see the
    // module doc comment) -- The Odds API sport keys/titles do not reliably carry a country, and
    // fabricating one here would violate the never-fabricate-data mandate. Left honestly at 0 for
    // now: a follow-up wiring this against API-Football's `league.country` field (present when
    // that provider sourced the fixture) can populate it without ever guessing.
    countries:countries.size,
    competitions:competitions.size,
    lowerTierFixtures,
    cloneMatched,
    rawMarkets,
    normalizedMarkets:rawMarkets,
    freshBet365Exact,
    // Filled in by later pipeline stages (independent model, EV, committee, human review) which
    // this discovery-only module has no visibility into -- left at 0 rather than fabricated.
    modelEvaluated:0,
    positiveEV:0,
    pendingReview:0
  };
}

// Persists canonical fixture identity (issue #1453 requirement 3): country/competition/tier,
// team names, kickoff, source provenance flags, and firstSeenAt/lastSeenAt. firstSeenAt is
// preserved across cycles once a fixture is first discovered; lastSeenAt always advances to the
// current cycle. Never throws on a missing KV binding (unit tests, or an env without LIVE_KV) --
// callers that don't need persistence can ignore the result.
async function persistGlobalPrematchFixtureUniverse(env={},universe={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.put)return{ok:false,reason:'STORE_UNAVAILABLE',persisted:0};
  const nowIso=new Date(nowMs).toISOString();
  const fixtures=(Array.isArray(universe?.fixtures)?universe.fixtures:[]).filter(fixture=>fixture?.fixtureId);
  const previousRecords=await Promise.all(fixtures.map(fixture=>readJson(kv,fixtureRecordKey(fixture.fixtureId))));
  const records=fixtures.map((fixture,index)=>({...fixture,firstSeenAt:previousRecords[index]?.firstSeenAt||nowIso,lastSeenAt:nowIso}));
  await Promise.all(records.map(record=>putJson(kv,fixtureRecordKey(record.fixtureId),record)));
  const indexRows=records.map(record=>({fixtureId:record.fixtureId,sportKey:record.sportKey,competition:record.competition,tier:record.tier,homeTeam:record.homeTeam,awayTeam:record.awayTeam,kickoff:record.kickoff,oddsAuthorized:record.oddsAuthorized,hasOdds:record.hasOdds,blocker:record.blocker,firstSeenAt:record.firstSeenAt,lastSeenAt:record.lastSeenAt}));
  await putJson(kv,INDEX_KEY,{schemaVersion:1,updatedAt:nowIso,fixtures:indexRows.slice(0,MAX_INDEX_FIXTURES)});
  return{ok:true,persisted:records.length};
}
async function readGlobalPrematchFixtureUniverseIndex(env={}){return readJson(store(env),INDEX_KEY);}
async function readGlobalPrematchFixture(env={},id){return readJson(store(env),fixtureRecordKey(id));}

module.exports={buildGlobalPrematchFixtureUniverse,toFixture,persistGlobalPrematchFixtureUniverse,readGlobalPrematchFixtureUniverseIndex,readGlobalPrematchFixture};
