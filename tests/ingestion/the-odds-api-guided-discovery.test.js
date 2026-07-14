const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchActiveTheOddsApiFootball } = require('../../src/ingestion/the-odds-api-active-football');

const NOW = Date.parse('2026-07-14T06:30:00.000Z');
const kickoff = '2026-07-14T09:00:00.000Z';

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

function oddsEvent(sportKey, id, home, away) {
  return {
    id,
    sport_key: sportKey,
    sport_title: sportKey,
    commence_time: kickoff,
    home_team: home,
    away_team: away,
    bookmakers: [{
      key: 'book-a',
      title: 'Book A',
      last_update: '2026-07-14T06:25:00.000Z',
      markets: [{
        key: 'h2h',
        outcomes: [
          { name: home, price: 2.1 },
          { name: 'Draw', price: 3.2 },
          { name: away, price: 3.4 }
        ]
      }]
    }]
  };
}

test('prioritizes the football competition that overlaps Bet365 targets', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === '/v4/sports/') {
      return response([
        { key: 'soccer_large', group: 'Soccer', active: true, has_outrights: false },
        { key: 'soccer_overlap', group: 'Soccer', active: true, has_outrights: false }
      ]);
    }
    if (parsed.pathname === '/v4/sports/soccer_large/events') {
      return response([
        { id: 'l1', commence_time: kickoff, home_team: 'Other A', away_team: 'Other B' },
        { id: 'l2', commence_time: kickoff, home_team: 'Other C', away_team: 'Other D' }
      ]);
    }
    if (parsed.pathname === '/v4/sports/soccer_overlap/events') {
      return response([{ id: 'o1', commence_time: kickoff, home_team: 'Polissya Zhytomyr FC', away_team: 'Shimizu S Pulse' }]);
    }
    if (parsed.pathname === '/v4/sports/soccer_overlap/odds/') {
      return response([oddsEvent('soccer_overlap', 'o1', 'Polissya Zhytomyr FC', 'Shimizu S Pulse')]);
    }
    throw new Error(`unexpected_url_${parsed.pathname}`);
  };

  const targetEvents = [{ homeTeam: 'FC Polissya Zhytomyr', awayTeam: 'Shimizu S-Pulse', startsAt: kickoff }];
  const result = await fetchActiveTheOddsApiFootball({
    BETPRO_THE_ODDS_API_KEY: 'test-key',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: '1'
  }, fetchImpl, NOW, targetEvents);

  assert.equal(result.discovery.guidedByBet365, true);
  assert.equal(result.discovery.overlappingSports, 1);
  assert.equal(result.discovery.overlappingEvents, 1);
  assert.deepEqual(result.discovery.selectedSportKeys, ['soccer_overlap']);
  assert.equal(result.events.length, 1);
  assert.equal(calls.some(url => url.includes('/soccer_large/odds/')), false);
  assert.equal(calls.some(url => url.includes('/soccer_overlap/odds/')), true);
});
