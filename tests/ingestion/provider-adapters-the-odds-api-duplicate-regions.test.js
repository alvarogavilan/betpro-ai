const test = require('node:test');
const assert = require('node:assert/strict');
const { fromTheOddsApi } = require('../../src/ingestion/provider-adapters');

test('The Odds API collapses duplicate same-brand regional snapshots before feed dedup and keeps the freshest quote', () => {
  const feed = fromTheOddsApi([{
    id: 'evt-real-shape',
    sport_key: 'soccer_spl',
    sport_title: 'Scottish Premiership',
    commence_time: '2099-08-12T18:00:00.000Z',
    home_team: 'Dundee FC',
    away_team: 'Aberdeen FC',
    bookmakers: [
      {
        key: 'betfair_ex_uk',
        title: 'Betfair',
        last_update: '2099-08-12T12:00:11.000Z',
        markets: [{ key: 'h2h', outcomes: [
          { name: 'Dundee FC', price: 2.86 },
          { name: 'Draw', price: 3.50 },
          { name: 'Aberdeen FC', price: 2.62 }
        ] }]
      },
      {
        key: 'betfair_ex_eu',
        title: 'Betfair',
        last_update: '2099-08-12T12:00:22.000Z',
        markets: [{ key: 'h2h', outcomes: [
          { name: 'Dundee FC', price: 2.84 },
          { name: 'Draw', price: 3.45 },
          { name: 'Aberdeen FC', price: 2.64 }
        ] }]
      },
      {
        key: 'pinnacle',
        title: 'Pinnacle',
        last_update: '2099-08-12T12:00:18.000Z',
        markets: [{ key: 'h2h', outcomes: [
          { name: 'Dundee FC', price: 2.80 },
          { name: 'Draw', price: 3.40 },
          { name: 'Aberdeen FC', price: 2.70 }
        ] }]
      }
    ]
  }]);

  const odds = feed.events[0].odds;
  const betfair = odds.filter(quote => quote.bookmaker === 'Betfair');
  const pinnacle = odds.filter(quote => quote.bookmaker === 'Pinnacle');

  assert.equal(betfair.length, 3, 'same Betfair brand must contribute one current quote per selection, not duplicate regional rows');
  assert.equal(pinnacle.length, 3, 'a genuinely distinct bookmaker must remain untouched');
  assert.deepEqual(betfair.map(quote => [quote.selection, quote.decimalOdd, quote.timestamp]), [
    ['home', 2.84, '2099-08-12T12:00:22.000Z'],
    ['draw', 3.45, '2099-08-12T12:00:22.000Z'],
    ['away', 2.64, '2099-08-12T12:00:22.000Z']
  ]);
});

test('The Odds API duplicate collapse prefers freshness over a better stale price', () => {
  const feed = fromTheOddsApi([{
    id: 'evt-freshness-priority',
    sport_key: 'soccer_spl',
    commence_time: '2099-08-12T18:00:00.000Z',
    home_team: 'Home',
    away_team: 'Away',
    bookmakers: [
      { title: 'Betfair', last_update: '2099-08-12T12:00:00.000Z', markets: [{ key: 'h2h', outcomes: [{ name: 'Home', price: 9.99 }] }] },
      { title: 'Betfair', last_update: '2099-08-12T12:00:30.000Z', markets: [{ key: 'h2h', outcomes: [{ name: 'Home', price: 2.10 }] }] }
    ]
  }]);

  assert.equal(feed.events[0].odds.length, 1);
  assert.equal(feed.events[0].odds[0].decimalOdd, 2.10);
  assert.equal(feed.events[0].odds[0].timestamp, '2099-08-12T12:00:30.000Z');
});
