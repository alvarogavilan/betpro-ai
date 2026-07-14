import test from 'node:test';
import assert from 'node:assert/strict';
import discovery from '../src/ingestion/the-odds-api-active-football.js';
import adapters from '../src/ingestion/provider-adapters.js';

const { fetchActiveTheOddsApiFootball, footballSport, withinWindow } = discovery;
const { fromTheOddsApi, isSoccerSportKey, insideTheOddsApiWindow } = adapters;
const NOW = Date.parse('2026-07-14T08:00:00.000Z');

function oddsEvent({ id, sportKey='soccer_test', startsAt, home='Home', away='Away' }) {
  return {
    id,
    sport_key:sportKey,
    sport_title:'Test competition',
    commence_time:startsAt,
    home_team:home,
    away_team:away,
    bookmakers:[{
      key:'book-a', title:'Book A', last_update:'2026-07-14T07:59:00.000Z',
      markets:[{ key:'h2h', outcomes:[{name:home,price:2},{name:'Draw',price:3.2},{name:away,price:3.6}] }]
    }]
  };
}

function response(body, status=200) {
  return { ok:status>=200&&status<300, status, json:async()=>body };
}

test('discovers active football and requests odds only for sports with events inside 24 hours', async () => {
  const urls=[];
  const fetchImpl=async url=>{
    urls.push(url);
    const parsed=new URL(url);
    if(parsed.pathname==='/v4/sports/') return response([
      { key:'soccer_active', group:'Soccer', active:true, has_outrights:false },
      { key:'soccer_empty', group:'Soccer', active:true, has_outrights:false },
      { key:'basketball_nba', group:'Basketball', active:true, has_outrights:false }
    ]);
    if(parsed.pathname==='/v4/sports/soccer_active/events') return response([
      { id:'inside', commence_time:'2026-07-14T12:00:00.000Z' },
      { id:'outside', commence_time:'2026-07-15T09:00:00.000Z' }
    ]);
    if(parsed.pathname==='/v4/sports/soccer_empty/events') return response([]);
    if(parsed.pathname==='/v4/sports/soccer_active/odds/') return response([
      oddsEvent({ id:'inside', sportKey:'soccer_active', startsAt:'2026-07-14T12:00:00.000Z' })
    ]);
    throw new Error(`unexpected_url_${parsed.pathname}`);
  };

  const feed=await fetchActiveTheOddsApiFootball({
    BETPRO_THE_ODDS_API_KEY:'secret',
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'10',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'2'
  },fetchImpl,NOW);

  assert.equal(feed.events.length,1);
  assert.equal(feed.events[0].id,'inside');
  assert.deepEqual(feed.discovery.selectedSportKeys,['soccer_active']);
  assert.equal(feed.discovery.oddsSportsRequested,1);
  assert.equal(urls.filter(url=>url.includes('/odds/')).length,1);
  assert.equal(urls.some(url=>url.includes('basketball_nba')),false);
  assert.equal(urls.some(url=>url.includes('apiKey=secret')),true);
});

test('keeps only soccer events inside the next 24 hours', () => {
  const payload=[
    oddsEvent({ id:'inside', startsAt:'2026-07-14T12:00:00.000Z' }),
    oddsEvent({ id:'outside', startsAt:'2026-07-15T09:00:00.000Z' }),
    oddsEvent({ id:'basket', sportKey:'basketball_nba', startsAt:'2026-07-14T12:00:00.000Z' })
  ];
  const originalNow=Date.now;
  Date.now=()=>NOW;
  try {
    const feed=fromTheOddsApi(payload,{ provider:'the-odds-api' });
    assert.deepEqual(feed.events.map(item=>item.id),['inside']);
    assert.equal(feed.events[0].sport,'football');
  } finally { Date.now=originalNow; }
});

test('football and horizon predicates remain strict', () => {
  assert.equal(footballSport({key:'soccer_spain_la_liga',group:'Soccer',active:true,has_outrights:false}),true);
  assert.equal(footballSport({key:'soccer_futures',group:'Soccer',active:true,has_outrights:true}),false);
  assert.equal(isSoccerSportKey('soccer_spain_la_liga'),true);
  assert.equal(isSoccerSportKey('basketball_nba'),false);
  assert.equal(withinWindow({commence_time:'2026-07-15T07:00:00.000Z'},NOW),true);
  assert.equal(withinWindow({commence_time:'2026-07-15T09:00:00.000Z'},NOW),false);
  assert.equal(insideTheOddsApiWindow({commence_time:'2026-07-14T07:59:59.000Z'},NOW),false);
});
