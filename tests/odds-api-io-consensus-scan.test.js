const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchOddsApiIoConsensusFeed,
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

test('continues beyond first five rejected candidates until a valid consensus event is found', async () => {
  const candidates = Array.from({ length:7 }, (_, index) => ({
    id:String(index + 1),
    homeTeam:`Home ${index + 1}`,
    awayTeam:`Away ${index + 1}`,
    startsAt:'2026-07-14T20:00:00.000Z'
  }));
  const requested = [];
  const fetchImpl = async url => {
    const eventId = new URL(url).searchParams.get('eventId');
    requested.push(eventId);
    const bookmakers = eventId === '6'
      ? {
          Bet365:ml(2,3,4),
          Pinnacle:ml(2.1,3.1,4.1),
          Betfair:ml(2.2,3.2,4.2)
        }
      : {
          Pinnacle:ml(2.1,3.1,4.1),
          Betfair:ml(2.2,3.2,4.2)
        };
    return { ok:true, status:200, json:async () => payload(bookmakers) };
  };

  const result = await fetchOddsApiIoConsensusFeed({
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1',
    BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:'7'
  }, fetchImpl, nowMs, candidates);

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].id, '6');
  assert.deepEqual(requested, ['1','2','3','4','5','6']);
  assert.equal(result.discovery.candidatesExamined, 6);
  assert.equal(result.discovery.eventsAccepted, 1);
  assert.equal(result.discovery.acceptedLimit, 1);
  assert.equal(result.discovery.scanLimit, 7);
});
