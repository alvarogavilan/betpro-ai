const assert = require('node:assert/strict');
const test = require('node:test');
const { boundedSeedLimit, normalizeVerifiedProviderFixture, fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');

function response(payload,status=200){ return { ok:status>=200&&status<300,status,json:async()=>payload }; }
function ml(updatedAt,home,draw,away){ return [{ name:'ML',updatedAt,odds:[{ home,draw,away }] }]; }

test('bounds Bet365 seed requests conservatively', () => {
  assert.equal(boundedSeedLimit(undefined), 3);
  assert.equal(boundedSeedLimit(1), 1);
  assert.equal(boundedSeedLimit(99), 5);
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

test('recovers a bounded three-bookmaker consensus directly from the fresh Bet365 catalog', async () => {
  const now = Date.parse('2026-07-20T14:00:00.000Z');
  const fresh = '2026-07-20T13:59:00.000Z';
  let calls=0;
  const fetchImpl = async url => {
    calls+=1;
    const parsed=new URL(url);
    assert.equal(parsed.searchParams.get('bookmakers'),'Bet365,SingBet,Unibet,William Hill,Betway');
    return response({
      updatedAt:fresh,
      bookmakers:{
        Bet365:ml(fresh,2.1,3.2,3.4),
        SingBet:ml(fresh,2.15,3.1,3.35),
        Unibet:ml(fresh,2.05,3.25,3.5)
      }
    });
  };
  const result = await fetchBet365SeedFeed(
    { BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:'1' },
    fetchImpl,
    now,
    [{ id:'event-1', startsAt:'2026-07-20T18:00:00.000Z', homeTeam:'Home', awayTeam:'Away' }]
  );

  assert.equal(calls,1);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].evidenceRole,'BET365_MULTI_BOOKMAKER_SEED');
  assert.equal(result.events[0].odds.length,9);
  assert.equal(new Set(result.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.equal(result.discovery.mode,'bet365_catalog_bounded_multi_bookmaker_consensus');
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

  assert.equal(calls,2,'one bounded consensus attempt plus one Bet365-only fallback');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].evidenceRole, 'BET365_REFERENCE_SEED');
  assert.equal(result.events[0].odds.length, 3);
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