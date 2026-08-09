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

test('recovers the first distributed three-bookmaker consensus from one batched odds request and stops', async () => {
  const now = Date.parse('2026-07-20T14:00:00.000Z');
  const fresh = '2026-07-20T13:59:00.000Z';
  const requested=[];
  const fetchImpl = async url => {
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','SingBet','Unibet']});
    if(parsed.pathname.endsWith('/odds/multi')){
      const eventIds=parsed.searchParams.get('eventIds').split(',');
      requested.push(eventIds);
      assert.equal(parsed.searchParams.get('bookmakers'),'Bet365,SingBet,Unibet');
      return response(eventIds.map(eventId=>eventId==='e19'?{
        id:eventId,
        updatedAt:fresh,
        bookmakers:{
          Bet365:ml(fresh,2.1,3.2,3.4),
          SingBet:ml(fresh,2.15,3.1,3.35),
          Unibet:ml(fresh,2.05,3.25,3.5)
        }
      }:{id:eventId,updatedAt:fresh,bookmakers:{Unibet:ml(fresh,2.2,3.1,3.4)}}));
    }
    throw new Error(`unexpected_request:${url}`);
  };
  const result = await fetchBet365SeedFeed(
    // 2026-08-09 (issue #837, CEO architectural directive): production no longer requests a wide
    // bundle by default (a live account diagnostic confirmed this odds-api.io plan only has
    // Bet365 and Winamax FR selected) -- this test still exercises the still-valid
    // three-bookmaker batched-consensus-then-stop behavior for a hypothetical account with a
    // different real selection, configured explicitly here so it is decoupled from the default.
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
  assert.ok(moneyline.length>=9);
  const uniqueMoneyline=new Map(moneyline.map(row=>[[row.bookmaker,row.selection].join('|'),row]));
  assert.equal(uniqueMoneyline.size,9);
  assert.equal(new Set(moneyline.map(row=>row.bookmaker)).size,3);
  for(const bookmaker of ['Bet365','SingBet','Unibet']){
    assert.deepEqual(new Set(moneyline.filter(row=>row.bookmaker===bookmaker).map(row=>row.selection)),new Set(['home','draw','away']));
  }
  assert.equal(result.discovery.mode,'bet365_catalog_selected_multi_bookmaker_consensus');
  assert.equal(result.discovery.candidatesExamined,2);
  assert.equal(result.discovery.distributedCatalogueProbe,true);
  assert.equal(result.discovery.stopsAfterFirstVerifiedConsensus,true);
  assert.equal(result.discovery.bet365ReferenceOnly,false);
  assert.equal(result.discovery.minimumBookmakersRequired,3);
  assert.equal(result.discovery.committeeStillRequired,true);
  assert.equal(result.discovery.humanReviewStillRequired,true);
});

test('keeps a reference-only fallback without bypassing committee or human review', async () => {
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

  assert.equal(calls,3,'one bounded consensus request plus the governed Bet365 reference recovery sequence');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].evidenceRole, 'BET365_REFERENCE_SEED');
  assert.ok(result.events[0].odds.length>=3);
  assert.deepEqual(new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>row.selection)),new Set(['home','draw','away']));
  assert.equal(result.discovery.bet365ReferenceOnly, true);
  assert.equal(result.discovery.minimumBookmakersRequired,3);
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
