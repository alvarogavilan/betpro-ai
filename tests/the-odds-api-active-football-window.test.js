import test from 'node:test';
import assert from 'node:assert/strict';
import adapters from '../src/ingestion/provider-adapters.js';

const { providerConfig, fromTheOddsApi, isSoccerSportKey, insideTheOddsApiWindow } = adapters;

function event({ id, sportKey='soccer_test', startsAt, home='Home', away='Away' }) {
  return {
    id,
    sport_key:sportKey,
    sport_title:'Test competition',
    commence_time:startsAt,
    home_team:home,
    away_team:away,
    bookmakers:[{
      key:'book-a', title:'Book A', last_update:new Date(Date.now()-60_000).toISOString(),
      markets:[{ key:'h2h', outcomes:[{name:home,price:2},{name:'Draw',price:3.2},{name:away,price:3.6}] }]
    }]
  };
}

test('uses aggregated upcoming endpoint with an explicit 24-hour window', () => {
  const cfg = providerConfig({
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_FEED_PROVIDER:'the-odds-api',
    BETPRO_THE_ODDS_API_KEY:'secret'
  });
  const url = new URL(cfg.url);
  assert.equal(url.pathname, '/v4/sports/upcoming/odds');
  assert.equal(url.searchParams.get('markets'), 'h2h,totals');
  assert.ok(url.searchParams.get('commenceTimeFrom'));
  assert.ok(url.searchParams.get('commenceTimeTo'));
  const horizon = Date.parse(url.searchParams.get('commenceTimeTo')) - Date.parse(url.searchParams.get('commenceTimeFrom'));
  assert.equal(horizon, 24*60*60*1000);
  assert.doesNotMatch(cfg.url, /soccer_epl/);
});

test('keeps only soccer events inside the next 24 hours', () => {
  const now = Date.now();
  const payload = [
    event({ id:'inside', startsAt:new Date(now+60*60*1000).toISOString() }),
    event({ id:'outside', startsAt:new Date(now+25*60*60*1000).toISOString() }),
    event({ id:'basket', sportKey:'basketball_nba', startsAt:new Date(now+60*60*1000).toISOString() })
  ];
  const feed = fromTheOddsApi(payload, { provider:'the-odds-api' });
  assert.deepEqual(feed.events.map(item=>item.id), ['inside']);
  assert.equal(feed.events[0].sport, 'football');
});

test('football and horizon predicates remain strict', () => {
  const now = Date.now();
  assert.equal(isSoccerSportKey('soccer_spain_la_liga'), true);
  assert.equal(isSoccerSportKey('basketball_nba'), false);
  assert.equal(insideTheOddsApiWindow({ commence_time:new Date(now+23*60*60*1000).toISOString() }, now), true);
  assert.equal(insideTheOddsApiWindow({ commence_time:new Date(now+25*60*60*1000).toISOString() }, now), false);
  assert.equal(insideTheOddsApiWindow({ commence_time:new Date(now-1000).toISOString() }, now), false);
});
