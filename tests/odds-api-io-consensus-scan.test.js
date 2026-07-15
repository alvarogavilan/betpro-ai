const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchOddsApiIoConsensusFeed,
  fetchSingleBookmakerConsensus,
  consensusLimits
} = require('../src/ingestion/odds-api-io-bet365-adapter');

const nowMs = Date.parse('2026-07-14T18:00:00.000Z');
const fresh = '2026-07-14T17:59:00.000Z';

function payload(bookmakers) {
  return { bookmakers, updatedAt: fresh };
}
function ml(home, draw, away) {
  return [{ name:'ML', updatedAt:fresh, odds:[{ home, draw, away }] }];
}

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

test('queries bookmakers individually and stops once Bet365 plus two peers are available', async () => {
  const event = { id:'event-1', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z' };
  const requested = [];
  const fetchImpl = async url => {
    const bookmaker = new URL(url).searchParams.get('bookmakers');
    requested.push(bookmaker);
    const prices = {
      Bet365:[2,3,4],
      Pinnacle:[2.1,3.1,4.1],
      Unibet:[2.2,3.2,4.2]
    }[bookmaker];
    return { ok:true, status:200, json:async () => payload({ [bookmaker]:ml(...prices) }) };
  };

  const result = await fetchSingleBookmakerConsensus(
    'test',
    event,
    ['Bet365','Pinnacle','Unibet','Betfair'],
    fetchImpl,
    nowMs
  );

  assert.deepEqual(requested, ['Bet365','Pinnacle','Unibet']);
  assert.equal(Object.keys(result.payload.bookmakers).length, 3);
  assert.equal(result.requests.length, 3);
  assert.equal(result.requests.every(item => item.ok), true);
});

test('continues beyond first five rejected candidates until a valid consensus event is found', async () => {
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
    const bookmaker = parsed.searchParams.get('bookmakers');
    requestedEvents.push(`${eventId}:${bookmaker}`);
    if (eventId !== '6' && bookmaker === 'Bet365') {
      return { ok:true, status:200, json:async () => payload({}) };
    }
    const prices = {
      Bet365:[2,3,4],
      Pinnacle:[2.1,3.1,4.1],
      Unibet:[2.2,3.2,4.2],
      Betfair:[2.3,3.3,4.3],
      WilliamHill:[2.4,3.4,4.4],
      '1xBet':[2.5,3.5,4.5],
      Betway:[2.6,3.6,4.6]
    }[bookmaker];
    return { ok:true, status:200, json:async () => payload({ [bookmaker]:ml(...prices) }) };
  };

  const result = await fetchOddsApiIoConsensusFeed({
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1',
    BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:'7'
  }, fetchImpl, nowMs, candidates);

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].id, '6');
  assert.equal(result.discovery.candidatesExamined, 6);
  assert.equal(result.discovery.eventsAccepted, 1);
  assert.equal(result.discovery.acceptedLimit, 1);
  assert.equal(result.discovery.scanLimit, 7);
  assert.deepEqual(requestedEvents.slice(-3), ['6:Bet365','6:Pinnacle','6:Unibet']);
});