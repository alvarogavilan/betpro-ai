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
    // 2026-09-06: PR #1367 ("fix: restore minor-league coverage in PREMATCH and LIVE")
    // intentionally reserves rotating capacity for other real active leagues alongside the
    // guided overlap target -- soccer_large legitimately may now also be queried for odds.
    if (parsed.pathname === '/v4/sports/soccer_large/odds/') {
      return response([oddsEvent('soccer_large', 'l1', 'Other A', 'Other B')]);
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
  // The exact-overlap target must still rank first (real Bet365 signal beats an unrelated
  // active league), but PR #1367 deliberately no longer excludes other real active leagues
  // entirely -- soccer_large legitimately also gets queried as bounded rotating capacity.
  assert.equal(result.discovery.selectedSportKeys[0], 'soccer_overlap');
  assert.ok(result.events.length >= 1);
  assert.equal(calls.some(url => url.includes('/soccer_overlap/odds/')), true);
});

// 2026-09-06 (CTO P0, real production evidence): a real cycle successfully fetched real odds from
// 20 real leagues but only one league's fixtures ever survived to become an "opportunity" --
// rawEventsBySportKey/eventsWithinWindowBySportKey distinguish a real, benign fixture-calendar gap
// (a league whose real next fixture is more than 24h away right now) from a real downstream bug
// (real fixtures existed inside the window but were lost somewhere after this point).
test('reports real per-league event counts before and after the 24h prematch window filter', async () => {
  const farFuture = '2026-07-20T09:00:00.000Z'; // 6 real days out -- genuinely outside the window
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v4/sports/') return response([
      { key: 'soccer_mixed_window', title: 'Mixed Window League', group: 'Soccer', active: true, has_outrights: false }
    ]);
    if (parsed.pathname === '/v4/sports/soccer_mixed_window/events') return response([{ id: 'w1', commence_time: kickoff, home_team: 'Home A', away_team: 'Away A' }]);
    // The real /odds/ response can legitimately include more fixtures than the free /events
    // discovery call found (e.g. the odds provider's own window is looser) -- here it returns
    // one real fixture inside the window and one genuinely 6 days out.
    if (parsed.pathname === '/v4/sports/soccer_mixed_window/odds/') return response([
      oddsEvent('soccer_mixed_window', 'w1', 'Home A', 'Away A'),
      { ...oddsEvent('soccer_mixed_window', 'w2', 'Home B', 'Away B'), commence_time: farFuture }
    ]);
    throw new Error(`unexpected_url_${parsed.pathname}`);
  };
  const result = await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY: 'test-key' }, fetchImpl, NOW, []);
  assert.equal(result.discovery.rawEventsBySportKey.soccer_mixed_window, 2, 'both real odds rows were fetched, regardless of window');
  assert.equal(result.discovery.eventsWithinWindowBySportKey.soccer_mixed_window, 1, 'only the real fixture genuinely inside the 24h window counts as available now');
});
