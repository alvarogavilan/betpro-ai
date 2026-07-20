const assert = require('node:assert/strict');
const test = require('node:test');
const { boundedSeedLimit, normalizeVerifiedProviderFixture, fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');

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
