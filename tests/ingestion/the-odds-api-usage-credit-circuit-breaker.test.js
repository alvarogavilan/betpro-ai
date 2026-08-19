const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchActiveTheOddsApiFootball,
  isUsageCreditsExhausted
} = require('../../src/ingestion/the-odds-api-active-football');

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => data
  };
}

test('recognizes OUT_OF_USAGE_CREDITS only from provider code/message', () => {
  assert.equal(isUsageCreditsExhausted({ providerErrorCode:'OUT_OF_USAGE_CREDITS' }), true);
  assert.equal(isUsageCreditsExhausted({ providerMessage:'OUT_OF_USAGE_CREDITS' }), true);
  assert.equal(isUsageCreditsExhausted({ providerErrorCode:'UNAUTHORIZED_SPORT' }), false);
});

test('stops further The Odds API odds calls after account usage credits are exhausted', async () => {
  const now = Date.parse('2026-08-19T08:00:00.000Z');
  const kickoff = '2026-08-19T12:00:00.000Z';
  const sports = [
    { key:'soccer_alpha', title:'Alpha', group:'Soccer', active:true, has_outrights:false },
    { key:'soccer_beta', title:'Beta', group:'Soccer', active:true, has_outrights:false }
  ];
  let oddsCalls = 0;
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v4/sports/') return response(sports);
    if (parsed.pathname === '/v4/sports/soccer_alpha/events') return response([{ id:'a1', sport_key:'soccer_alpha', commence_time:kickoff, home_team:'A Home', away_team:'A Away' }]);
    if (parsed.pathname === '/v4/sports/soccer_beta/events') return response([{ id:'b1', sport_key:'soccer_beta', commence_time:kickoff, home_team:'B Home', away_team:'B Away' }]);
    if (parsed.pathname.endsWith('/odds/')) {
      oddsCalls += 1;
      return response({ error_code:'OUT_OF_USAGE_CREDITS', message:'Usage quota has been reached' }, 401);
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const out = await fetchActiveTheOddsApiFootball({
    BETPRO_THE_ODDS_API_KEY:'key',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'2',
    BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1'
  }, fetchImpl, now, []);

  assert.equal(oddsCalls, 1);
  assert.equal(out.discovery.oddsSportsRequested, 1);
  assert.equal(out.discovery.oddsRequestFailures.length, 1);
  assert.equal(out.discovery.oddsRequestFailures[0].providerErrorCode, 'OUT_OF_USAGE_CREDITS');
  assert.deepEqual(out.discovery.oddsAccountCircuitBreaker, {
    reason:'OUT_OF_USAGE_CREDITS',
    sportKey:out.discovery.selectedSportKeys[0]
  });
  assert.equal(out.eventCandidates.length, 2);
  assert.equal(out.events.length, 0);
});

test('does not abort other sports for an ordinary sport-specific 401', async () => {
  const now = Date.parse('2026-08-19T08:00:00.000Z');
  const kickoff = '2026-08-19T12:00:00.000Z';
  const sports = [
    { key:'soccer_alpha', title:'Alpha', group:'Soccer', active:true, has_outrights:false },
    { key:'soccer_beta', title:'Beta', group:'Soccer', active:true, has_outrights:false }
  ];
  const oddsCalls = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v4/sports/') return response(sports);
    if (parsed.pathname === '/v4/sports/soccer_alpha/events') return response([{ id:'a1', sport_key:'soccer_alpha', commence_time:kickoff, home_team:'A Home', away_team:'A Away' }]);
    if (parsed.pathname === '/v4/sports/soccer_beta/events') return response([{ id:'b1', sport_key:'soccer_beta', commence_time:kickoff, home_team:'B Home', away_team:'B Away' }]);
    if (parsed.pathname === '/v4/sports/soccer_alpha/odds/') {
      oddsCalls.push('alpha');
      return response({ error_code:'UNAUTHORIZED_SPORT', message:'Not available for this sport' }, 401);
    }
    if (parsed.pathname === '/v4/sports/soccer_beta/odds/') {
      oddsCalls.push('beta');
      return response([{
        id:'b1', sport_key:'soccer_beta', sport_title:'Beta', commence_time:kickoff, home_team:'B Home', away_team:'B Away',
        bookmakers:[{
          key:'book', title:'Book', last_update:'2026-08-19T08:00:00.000Z',
          markets:[{ key:'h2h', outcomes:[{ name:'B Home', price:2.1 },{ name:'Draw', price:3.2 },{ name:'B Away', price:3.4 }] }]
        }]
      }]);
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const out = await fetchActiveTheOddsApiFootball({
    BETPRO_THE_ODDS_API_KEY:'key',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'2',
    BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1'
  }, fetchImpl, now, []);

  assert.deepEqual(oddsCalls, ['alpha','beta']);
  assert.equal(out.discovery.oddsAccountCircuitBreaker, null);
  assert.equal(out.discovery.successfulSportKeys.includes('soccer_beta'), true);
  assert.equal(out.events.length, 1);
});
