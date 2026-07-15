const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchBet365PrematchEvents,
  fetchOddsApiIoConsensusFeed,
  fetchMultiBookmakerConsensus,
  consensusBookmakers,
  consensusLimits,
  eventLimit
} = require('../src/ingestion/odds-api-io-bet365-adapter');

const nowMs = Date.parse('2026-07-14T18:00:00.000Z');
const fresh = '2026-07-14T17:59:00.000Z';

function payload(bookmakers) {
  return { bookmakers, updatedAt: fresh };
}
function ml(home, draw, away) {
  return [{ name:'ML', updatedAt:fresh, odds:[{ home, draw, away }] }];
}

test('uses a deep but bounded Bet365 catalog by default', () => {
  assert.equal(eventLimit({}), 200);
  assert.equal(eventLimit({ BETPRO_ODDS_API_IO_EVENT_LIMIT:'500' }), 250);
  assert.equal(eventLimit({ BETPRO_ODDS_API_IO_EVENT_LIMIT:'75' }), 75);
});

test('requests the expanded pending-football catalog', async () => {
  let requestedLimit = null;
  const fetchImpl = async url => {
    requestedLimit = new URL(url).searchParams.get('limit');
    return { ok:true, status:200, json:async () => [] };
  };
  await fetchBet365PrematchEvents({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs);
  assert.equal(requestedLimit, '200');
});

test('consensusLimits separates accepted target from bounded catalog scan', () => {
  assert.deepEqual(consensusLimits({}, 20), { acceptedLimit:5, scanLimit:20 });
  assert.deepEqual(
    consensusLimits({
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'2',
      BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:'9'
    }, 20),
    { acceptedLimit:2, scanLimit:9 }
  );
});

test('uses documented Odds-API.io bookmaker names with Bet365 first', () => {
  assert.deepEqual(consensusBookmakers({}), ['Bet365','SingBet','Unibet','William Hill','Betway']);
});

test('queries documented bookmakers in one bounded request', async () => {
  const event = { id:'event-1', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z' };
  const requested = [];
  const fetchImpl = async url => {
    requested.push(new URL(url).searchParams.get('bookmakers'));
    return {
      ok:true,
      status:200,
      json:async () => payload({
        Bet365:ml(2,3,4),
        SingBet:ml(2.1,3.1,4.1),
        Unibet:ml(2.2,3.2,4.2)
      })
    };
  };
  const result = await fetchMultiBookmakerConsensus(
    'test', event, ['Bet365','SingBet','Unibet','William Hill','Betway'], fetchImpl
  );
  assert.deepEqual(requested, ['Bet365,SingBet,Unibet,William Hill,Betway']);
  assert.equal(Object.keys(result.payload.bookmakers).length, 3);
  assert.equal(result.requests.length, 1);
});

test('continues beyond rejected candidates until a valid consensus event is found', async () => {
  const candidates = Array.from({ length:7 }, (_, index) => ({
    id:String(index + 1),
    homeTeam:`Home ${index + 1}`,
    awayTeam:`Away ${index + 1}`,
    startsAt:'2026-07-14T20:00:00.000Z'
  }));
  const requestedEvents = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    const eventId = parsed.searchParams.get('eventId');
    requestedEvents.push(eventId);
    const bookmakers = eventId === '6'
      ? {
          Bet365:ml(2,3,4),
          SingBet:ml(2.1,3.1,4.1),
          Unibet:ml(2.2,3.2,4.2)
        }
      : { Bet365:ml(2,3,4) };
    return { ok:true, status:200, json:async () => payload(bookmakers) };
  };
  const result = await fetchOddsApiIoConsensusFeed({
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1',
    BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:'7'
  }, fetchImpl, nowMs, candidates);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].id, '6');
  assert.equal(result.discovery.candidatesExamined, 6);
  assert.equal(result.discovery.bookmakerRequests, 6);
  assert.equal(result.discovery.rateLimited, false);
  assert.equal(result.discovery.capabilityBlocked, false);
  assert.deepEqual(requestedEvents, ['1','2','3','4','5','6']);
});

test('stops immediately after provider rate limiting', async () => {
  const candidates = [{ id:'1' }, { id:'2' }, { id:'3' }];
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok:false, status:429, json:async () => ({}) };
  };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(calls, 1);
  assert.equal(result.discovery.candidatesExamined, 1);
  assert.equal(result.discovery.rateLimited, true);
  assert.equal(result.discovery.failures[0].reason, 'odds_api_io_http_429');
});

test('stops unsupported multi-bookmaker scans after first 403', async () => {
  const candidates = [{ id:'1' }, { id:'2' }, { id:'3' }];
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok:false, status:403, json:async () => ({}) };
  };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(calls, 1);
  assert.equal(result.discovery.candidatesExamined, 1);
  assert.equal(result.discovery.capabilityBlocked, true);
  assert.equal(result.discovery.failures[0].reason, 'odds_api_io_http_403');
});
