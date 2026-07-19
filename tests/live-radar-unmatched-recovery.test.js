const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function loadModule() {
  sequence += 1;
  return import(`../src/operations/live-radar-verified-scan.js?unmatched=${sequence}`);
}

test('automatic Bet365 mode does not recover statistics for unmatched fixtures', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  const base = {
    events: [{
      fixtureId: 123,
      statisticsError: 'LIVE_STATS_EMPTY',
      radar: { blockers: ['LIVE_STATS_MISSING'], recommendedMarkets: [] }
    }]
  };
  let calls = 0;
  const result = await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY: 'test-key' },
    base,
    {},
    {
      requireBet365Match: true,
      statisticsRecoveryLimit: 1,
      fetchImpl: async () => {
        calls += 1;
        throw new Error('unmatched fixture must not call API-Football');
      }
    }
  );

  assert.equal(calls, 0);
  assert.equal(result.diagnostics.attempted, false);
  assert.equal(result.diagnostics.eligibleFixtures, 0);
  assert.deepEqual(result.diagnostics.targetedFixtureIds, []);
  assert.deepEqual(result.events, base.events);
});

test('matched recovery requests statistics directly without refetching fixture', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  const base = {
    events: [{
      fixtureId: 456,
      status: '2H',
      minute: 67,
      homeTeam: 'Alpha',
      awayTeam: 'Beta',
      scoreline: '1-0',
      statisticsError: 'LIVE_STATS_DEFERRED',
      radar: { blockers: ['LIVE_STATS_MISSING'], recommendedMarkets: [] }
    }]
  };
  const calls = [];
  const result = await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY: 'test-key' },
    base,
    { '456': { bookmakers: { Bet365: [] } } },
    {
      requireBet365Match: true,
      statisticsRecoveryLimit: 1,
      fetchImpl: async url => {
        calls.push(url);
        assert.match(url,/\/fixtures\/statistics\?fixture=456$/);
        return new Response(JSON.stringify({ response:[
          { team:{ name:'Alpha' },statistics:[{ type:'Shots on Goal',value:5 }] },
          { team:{ name:'Beta' },statistics:[{ type:'Shots on Goal',value:2 }] }
        ] }),{ status:200 });
      }
    }
  );

  assert.equal(calls.length,1);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[456]);
  assert.equal(result.events[0].statisticsError,null);
  assert.equal(result.events[0].radar.applicable,true);
});
