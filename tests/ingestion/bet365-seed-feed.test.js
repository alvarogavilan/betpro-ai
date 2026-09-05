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

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy, all lanes): odds-api-io-selected-
// consensus.js was rewritten so Bet365 is the only bookmaker ever requested/priced, regardless of
// what a caller configures via BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS -- `usable` collapses to
// ['Bet365'] whenever Bet365 is present among the account's real selected bookmakers. It also now
// always makes a real `/bookmakers/selected` roster call before any odds request (not counted by
// `requested` below, which only tracks `/odds/multi` calls). Verified empirically (not guessed) by
// running fetchBet365SeedFeed directly against this exact mock and inspecting the real request log
// and discovery object.
test('recovers the first distributed Bet365-only consensus from one batched odds request and stops', async () => {
  const now = Date.parse('2026-07-20T14:00:00.000Z');
  const fresh = '2026-07-20T13:59:00.000Z';
  const requested=[];
  const fetchImpl = async url => {
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','SingBet','Unibet']});
    if(parsed.pathname.endsWith('/odds/multi')){
      const eventIds=parsed.searchParams.get('eventIds').split(',');
      requested.push(eventIds);
      assert.equal(parsed.searchParams.get('bookmakers'),'Bet365');
      return response(eventIds.map(eventId=>eventId==='e19'?{
        id:eventId,
        updatedAt:fresh,
        bookmakers:{ Bet365:ml(fresh,2.1,3.2,3.4) }
      }:{id:eventId,updatedAt:fresh,bookmakers:{}}));
    }
    throw new Error(`unexpected_request:${url}`);
  };
  const result = await fetchBet365SeedFeed(
    // Even though a wider basket is configured here, the real account's selected-bookmakers
    // roster (mocked above) is what actually gates `usable` down to Bet365 alone -- this
    // configured value only matters for which names count as "requested" in discovery metadata.
    { BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,SingBet,Unibet' },
    fetchImpl,
    now,
    catalogue(now)
  );

  assert.equal(requested.length,1);
  assert.deepEqual(requested[0].slice(0,2),['e1','e19']);
  assert.equal(requested[0].length,10);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'e19');
  assert.equal(result.events[0].evidenceRole,'BET365_MULTI_BOOKMAKER_SEED');
  const moneyline=result.events[0].odds.filter(row=>row.market==='match_winner');
  assert.ok(moneyline.length>=3);
  const uniqueMoneyline=new Map(moneyline.map(row=>[[row.bookmaker,row.selection].join('|'),row]));
  assert.equal(uniqueMoneyline.size,3);
  assert.equal(new Set(moneyline.map(row=>row.bookmaker)).size,1);
  assert.deepEqual(new Set(moneyline.filter(row=>row.bookmaker==='Bet365').map(row=>row.selection)),new Set(['home','draw','away']));
  assert.equal(result.discovery.mode,'bet365_catalog_selected_multi_bookmaker_consensus');
  assert.equal(result.discovery.candidatesExamined,2);
  assert.equal(result.discovery.distributedCatalogueProbe,true);
  assert.equal(result.discovery.stopsAfterFirstVerifiedConsensus,true);
  assert.equal(result.discovery.bet365ReferenceOnly,false);
  assert.equal(result.discovery.committeeStillRequired,true);
  assert.equal(result.discovery.humanReviewStillRequired,true);
});

// 2026-09-03: under Bet365-only pricing, this scenario now resolves through the real selected-
// consensus path itself (a roster call plus one Bet365-only odds call) instead of falling through
// to the separate reference-only fallback sequence -- Bet365 alone is now always sufficient, so
// the extra fallback round-trip this test used to require no longer happens. Verified empirically.
test('resolves via the Bet365-only selected-consensus path without needing the reference fallback', async () => {
  const now = Date.parse('2026-07-20T14:00:00.000Z');
  const payload = {
    updatedAt:'2026-07-20T13:59:00.000Z',
    bookmakers:{
      Bet365:[{ name:'ML', updatedAt:'2026-07-20T13:59:00.000Z', odds:[{ home:2.1, draw:3.2, away:3.4 }] }]
    }
  };
  let calls=0;
  const fetchImpl = async () => { calls+=1; return response(payload); };
  const result = await fetchBet365SeedFeed(
    { BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:'1' },
    fetchImpl,
    now,
    [{ id:'event-1', startsAt:'2026-07-20T18:00:00.000Z', homeTeam:'Home', awayTeam:'Away' }]
  );

  assert.equal(calls,2,'one selected-bookmakers roster call plus one Bet365-only consensus odds request');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].evidenceRole, 'BET365_MULTI_BOOKMAKER_SEED');
  assert.ok(result.events[0].odds.length>=3);
  assert.deepEqual(new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>row.selection)),new Set(['home','draw','away']));
  assert.equal(result.discovery.bet365ReferenceOnly, false);
  assert.equal(result.discovery.mode,'bet365_catalog_selected_multi_bookmaker_consensus');
  assert.equal(result.discovery.committeeStillRequired, true);
  assert.equal(result.discovery.humanReviewStillRequired, true);
});

test('does not spend extra Bet365 calls after the consensus endpoint rate-limits', async () => {
  const now = Date.parse('2026-07-20T14:00:00.000Z');
  let calls=0;
  const result = await fetchBet365SeedFeed(
    { BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:'3' },
    async () => { calls+=1; return response({ message:'rate limited' },429); },
    now,
    [
      { id:'event-1', startsAt:'2026-07-20T18:00:00.000Z', homeTeam:'Home 1', awayTeam:'Away 1' },
      { id:'event-2', startsAt:'2026-07-20T18:30:00.000Z', homeTeam:'Home 2', awayTeam:'Away 2' }
    ]
  );

  assert.equal(calls,1);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.mode,'bet365_catalog_bounded_consensus_rate_limited');
  assert.equal(result.discovery.consensus.rateLimited,true);
  assert.equal(result.discovery.bet365ReferenceOnly,false);
});
