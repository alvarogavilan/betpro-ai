import test from 'node:test';
import assert from 'node:assert/strict';
import activeFootball from '../../src/ingestion/the-odds-api-active-football.js';

const { fetchActiveTheOddsApiFootball, footballSport, withinWindow } = activeFootball;
const NOW = Date.parse('2026-07-14T06:00:00.000Z');

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('recognizes only active non-outright soccer sports', () => {
  assert.equal(footballSport({ key:'soccer_uefa_champs_league', group:'Soccer', active:true, has_outrights:false }), true);
  assert.equal(footballSport({ key:'basketball_nba', group:'Basketball', active:true, has_outrights:false }), false);
  assert.equal(footballSport({ key:'soccer_world_cup_winner', group:'Soccer', active:true, has_outrights:true }), false);
});

test('accepts only events starting inside the next 24 hours', () => {
  assert.equal(withinWindow({ commence_time:'2026-07-15T05:59:59.000Z' }, NOW), true);
  assert.equal(withinWindow({ commence_time:'2026-07-15T06:00:01.000Z' }, NOW), false);
  assert.equal(withinWindow({ commence_time:'2026-07-14T05:59:59.000Z' }, NOW), false);
});

test('discovers free event lists and requests odds only for active football competitions inside 24 hours', async () => {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === '/v4/sports/') return response([
      { key:'soccer_active_a', group:'Soccer', active:true, has_outrights:false },
      { key:'soccer_active_b', group:'Soccer', active:true, has_outrights:false },
      { key:'basketball_nba', group:'Basketball', active:true, has_outrights:false }
    ]);
    if (parsed.pathname === '/v4/sports/soccer_active_a/events') return response([
      { id:'a1', sport_key:'soccer_active_a', sport_title:'Active A', commence_time:'2026-07-14T12:00:00.000Z', home_team:'Alpha FC', away_team:'Beta FC' }
    ]);
    if (parsed.pathname === '/v4/sports/soccer_active_b/events') return response([
      { id:'b1', sport_key:'soccer_active_b', sport_title:'Active B', commence_time:'2026-07-16T12:00:00.000Z', home_team:'Late FC', away_team:'Later FC' }
    ]);
    if (parsed.pathname === '/v4/sports/soccer_active_a/odds/') return response([
      {
        id:'a1', sport_key:'soccer_active_a', sport_title:'Active A', commence_time:'2026-07-14T12:00:00.000Z', home_team:'Alpha FC', away_team:'Beta FC',
        bookmakers:[
          { key:'book1', title:'Book 1', last_update:'2026-07-14T05:58:00.000Z', markets:[{ key:'h2h', outcomes:[{ name:'Alpha FC', price:2.1 },{ name:'Draw', price:3.2 },{ name:'Beta FC', price:3.4 }] }] },
          { key:'book2', title:'Book 2', last_update:'2026-07-14T05:58:00.000Z', markets:[{ key:'h2h', outcomes:[{ name:'Alpha FC', price:2.0 },{ name:'Draw', price:3.3 },{ name:'Beta FC', price:3.5 }] }] },
          { key:'book3', title:'Book 3', last_update:'2026-07-14T05:58:00.000Z', markets:[{ key:'h2h', outcomes:[{ name:'Alpha FC', price:2.05 },{ name:'Draw', price:3.25 },{ name:'Beta FC', price:3.45 }] }] }
        ]
      }
    ]);
    throw new Error(`unexpected_url_${url}`);
  };

  const feed = await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY:'secret', BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'3' }, fetchImpl, NOW);
  assert.equal(feed.events.length, 1);
  assert.equal(feed.events[0].sport, 'football');
  assert.equal(feed.events[0].competition, 'Active A');
  assert.equal(feed.discovery.activeFootballSports, 2);
  assert.equal(feed.discovery.sportsInside24h, 1);
  assert.equal(feed.discovery.oddsSportsRequested, 1);
  assert.deepEqual(feed.discovery.selectedSportKeys, ['soccer_active_a']);
  assert.equal(urls.filter(url => url.includes('/odds/')).length, 1);
  assert.equal(urls.some(url => url.includes('basketball_nba')), false);
  assert.equal(urls.every(url => !url.includes('secret') || url.includes('apiKey=secret')), true);
});
