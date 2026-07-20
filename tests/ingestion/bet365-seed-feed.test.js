const assert = require('node:assert/strict');
const test = require('node:test');
const { boundedSeedLimit, normalizeVerifiedProviderFixture, selectSeedProbeEvents, fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');

function response(payload,status=200){ return { ok:status>=200&&status<300,status,json:async()=>payload }; }
function ml(updatedAt,home,draw,away){ return [{ name:'ML',updatedAt,odds:[{ home,draw,away }] }]; }
function catalogue(now,length=200){
  return Array.from({length},(_,index)=>({
    id:`e${index+1}`,
    startsAt:new Date(now+(index+1)*5*60*1000).toISOString(),
    homeTeam:`Home ${index+1}`,
    awayTeam:`Away ${index+1}`
  }));
}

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

test('recovers a three-bookmaker consensus beyond the first three catalogue entries and stops', async () => {
  const now=Date.parse('2026-07-20T14:00:00.000Z'),fresh='2026-07-20T13:59:00.000Z';
  const events=catalogue(now),requested=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),eventId=parsed.searchParams.get('eventId');
    requested.push(eventId);
    if(eventId!=='e19') return response({bookmakers:{Unibet:ml(fresh,2.2,3.1,3.4)}});
    return response({bookmakers:{
      Bet365:ml(fresh,2.1,3.2,3.4),
      SingBet:ml(fresh,2.15,3.1,3.35),
      Unibet:ml(fresh,2.05,3.25,3.5)
    }});
  };

  const result=await fetchBet365SeedFeed({BETPRO_ODDS_API_IO_KEY:'secret'},fetchImpl,now,events);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'e19');
  assert.equal(result.events[0].evidenceRole,'BET365_MULTI_BOOKMAKER_SEED');
  assert.equal(result.events[0].odds.length,9);
  assert.equal(new Set(result.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.equal(result.discovery.mode,'bet365_catalog_distributed_multi_bookmaker_consensus');
  assert.equal(result.discovery.candidatesExamined,2);
  assert.equal(result.discovery.bet365ReferenceOnly,false);
  assert.equal(result.discovery.minimumBookmakersRequired,3);
  assert.equal(result.discovery.committeeStillRequired,true);
  assert.equal(result.discovery.humanReviewStillRequired,true);
  assert.deepEqual(requested,['e1','e19']);
});

test('keeps one reference-only fallback as a governed blocked diagnostic', async () => {
  const now=Date.parse('2026-07-20T14:00:00.000Z'),fresh='2026-07-20T13:59:00.000Z';
  let calls=0;
  const fetchImpl=async()=>{ calls+=1; return response({bookmakers:{Bet365:ml(fresh,2.1,3.2,3.4)}}); };
  const result=await fetchBet365SeedFeed(
    {BETPRO_ODDS_API_IO_KEY:'secret',BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:'1'},
    fetchImpl,
    now,
    [{id:'event-1',startsAt:'2026-07-20T18:00:00.000Z',homeTeam:'Home',awayTeam:'Away'}]
  );

  assert.equal(calls,2,'one consensus attempt plus one prioritized Bet365-only fallback');
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.equal(result.events[0].odds.length,3);
  assert.equal(result.discovery.bet365ReferenceOnly,true);
  assert.equal(result.discovery.minimumBookmakersRequired,3);
  assert.equal(result.discovery.referenceFallbackExamined,1);
  assert.equal(result.discovery.committeeStillRequired,true);
  assert.equal(result.discovery.humanReviewStillRequired,true);
});