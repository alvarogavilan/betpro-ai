const assert = require('node:assert/strict');
const test = require('node:test');
const { boundedSeedLimit, normalizeVerifiedProviderFixture, selectSeedProbeEvents, fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');

test('bounds Bet365 seed requests to the protected capability ceiling', () => {
  assert.equal(boundedSeedLimit(undefined), 12);
  assert.equal(boundedSeedLimit(1), 1);
  assert.equal(boundedSeedLimit(99), 12);
});

test('normalizes only exact provider identities verified in production evidence', () => {
  const normalized = normalizeVerifiedProviderFixture({
    id:'72223908',
    homeTeam:'FK Transinvest B',
    awayTeam:'FC Neptunas Klaipeda'
  });
  assert.equal(normalized.homeTeam, 'Transinvest 2');
  assert.equal(normalized.awayTeam, 'Neptūną Klaipėda');
  assert.equal(normalized.providerIdentityNormalization.verified, true);
  assert.equal(normalizeVerifiedProviderFixture({ homeTeam:'Unrelated FC', awayTeam:'Other FC' }).homeTeam, 'Unrelated FC');
});

test('distributes the seed probe across the complete catalogue', () => {
  const events=Array.from({length:200},(_,index)=>({id:`e${index+1}`}));
  const sampled=selectSeedProbeEvents(events,12);
  assert.equal(sampled.length,12);
  assert.equal(sampled[0].id,'e1');
  assert.equal(sampled[1].id,'e19');
  assert.equal(sampled.at(-1).id,'e200');
});

test('creates a reference-only seed without bypassing committee or human review', async () => {
  const now = Date.parse('2026-07-20T14:00:00.000Z');
  const payload = {
    updatedAt:'2026-07-20T13:59:00.000Z',
    bookmakers:{
      Bet365:[{ name:'ML', updatedAt:'2026-07-20T13:59:00.000Z', odds:[{ home:2.1, draw:3.2, away:3.4 }] }]
    }
  };
  const fetchImpl = async () => ({ ok:true, json:async () => payload });
  const result = await fetchBet365SeedFeed(
    { BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:'1' },
    fetchImpl,
    now,
    [{ id:'event-1', startsAt:'2026-07-20T18:00:00.000Z', homeTeam:'Home', awayTeam:'Away' }]
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].evidenceRole, 'BET365_REFERENCE_SEED');
  assert.equal(result.events[0].odds.length, 3);
  assert.equal(result.discovery.bet365ReferenceOnly, true);
  assert.equal(result.discovery.committeeStillRequired, true);
  assert.equal(result.discovery.humanReviewStillRequired, true);
});

test('finds the same verified event beyond the first three catalogue entries and stops immediately', async () => {
  const now=Date.parse('2026-07-20T14:00:00.000Z');
  const events=Array.from({length:200},(_,index)=>({
    id:`e${index+1}`,
    startsAt:new Date(now+(index+1)*5*60*1000).toISOString(),
    homeTeam:`Home ${index+1}`,
    awayTeam:`Away ${index+1}`
  }));
  const requested=[];
  const fetchImpl=async url=>{
    const eventId=new URL(url).searchParams.get('eventId');
    requested.push(eventId);
    const bookmaker=eventId==='e19'?'Bet365':'Unibet';
    return {
      ok:true,
      json:async()=>({bookmakers:{[bookmaker]:[{name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}]}]}})
    };
  };
  const result=await fetchBet365SeedFeed({BETPRO_ODDS_API_IO_KEY:'secret'},fetchImpl,now,events);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'e19');
  assert.equal(result.discovery.candidatesExamined,2);
  assert.equal(result.discovery.distributedCatalogueProbe,true);
  assert.equal(result.discovery.stopsAfterFirstVerifiedEvent,true);
  assert.deepEqual(requested,['e1','e19']);
});