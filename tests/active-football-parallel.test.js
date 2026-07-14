const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SPORT_SCAN_LIMIT,
  DEFAULT_ODDS_SPORT_LIMIT,
  mapWithConcurrency,
  teamCompatible,
  sameFixture,
  resolveDiscoveryLimits
} = require('../src/ingestion/the-odds-api-active-football');

test('mapWithConcurrency preserves input order and enforces the concurrency limit', async () => {
  let active = 0;
  let maxActive = 0;
  const items = [40, 5, 25, 10, 15, 1];

  const results = await mapWithConcurrency(items, 3, async (delay, index) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, delay));
    active -= 1;
    return `item-${index}`;
  });

  assert.deepEqual(results, ['item-0', 'item-1', 'item-2', 'item-3', 'item-4', 'item-5']);
  assert.equal(maxActive, 3);
});

test('mapWithConcurrency handles an empty list without spawning workers', async () => {
  const results = await mapWithConcurrency([], 4, async value => value);
  assert.deepEqual(results, []);
});

test('expanded radar defaults remain bounded', () => {
  assert.equal(DEFAULT_SPORT_SCAN_LIMIT, 40);
  assert.equal(DEFAULT_ODDS_SPORT_LIMIT, 5);
});

test('Bet365 catalog forces full bounded discovery despite stale lower remote limits', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'24',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'1'
  }, [{ id:'bet365-event' }]), {
    scanLimit:40,
    oddsSportLimit:5,
    guidedByBet365Catalog:true
  });
});

test('configured limits remain available without a Bet365 catalog', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'24',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'2'
  }, []), {
    scanLimit:24,
    oddsSportLimit:2,
    guidedByBet365Catalog:false
  });
});

test('teamCompatible accepts conservative organization aliases', () => {
  assert.equal(teamCompatible('Besiktas', 'Besiktas Istanbul'), true);
  assert.equal(teamCompatible('OFK Dynamo Malzenice', 'Malzenice'), true);
  assert.equal(teamCompatible('France', 'Spain'), false);
  assert.equal(teamCompatible('United', 'Manchester United'), false);
});

test('sameFixture keeps orientation and ten-minute kickoff boundary', () => {
  const event = {
    home_team:'Besiktas',
    away_team:'OFK Dynamo Malzenice',
    commence_time:'2026-07-14T19:00:00.000Z'
  };
  assert.equal(sameFixture(event, {
    homeTeam:'Besiktas Istanbul',
    awayTeam:'Malzenice',
    kickoff:'2026-07-14T19:09:59.000Z'
  }), true);
  assert.equal(sameFixture(event, {
    homeTeam:'Malzenice',
    awayTeam:'Besiktas Istanbul',
    kickoff:'2026-07-14T19:00:00.000Z'
  }), false);
  assert.equal(sameFixture(event, {
    homeTeam:'Besiktas Istanbul',
    awayTeam:'Malzenice',
    kickoff:'2026-07-14T19:10:01.000Z'
  }), false);
});