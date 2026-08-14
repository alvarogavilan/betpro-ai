import test from 'node:test';
import assert from 'node:assert/strict';
import adapter from '../../src/ingestion/odds-api-io-bet365-adapter.js';

const { fetchBet365PrematchFeed, normalizeMoneyline, normalizeBet365Markets, insidePrematchWindow, providerStatus } = adapter;
const NOW = Date.parse('2026-07-14T10:00:00.000Z');

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('accepts only events inside the next 24 hours', () => {
  assert.equal(insidePrematchWindow({ date:'2026-07-15T09:59:00.000Z' }, NOW), true);
  assert.equal(insidePrematchWindow({ date:'2026-07-15T10:01:00.000Z' }, NOW), false);
  assert.equal(insidePrematchWindow({ date:'2026-07-14T09:59:00.000Z' }, NOW), false);
});

test('normalizes fresh Bet365 moneyline and rejects stale quotes', () => {
  const event = { id:1 };
  const fresh = normalizeMoneyline(event, { bookmakers:{ Bet365:[{ name:'ML', updatedAt:'2026-07-14T09:55:00.000Z', odds:[{ home:'2.10', draw:'3.40', away:'3.20' }] }] } }, NOW);
  assert.equal(fresh.length, 3);
  assert.deepEqual(fresh[0], { market:'match_winner', period:'full_match', selection:'home', decimalOdd:2.1, bookmaker:'Bet365', timestamp:'2026-07-14T09:55:00.000Z' });
  const stale = normalizeMoneyline(event, { bookmakers:{ Bet365:[{ name:'ML', updatedAt:'2026-07-14T09:40:00.000Z', odds:[{ home:'2.10' }] }] } }, NOW);
  assert.deepEqual(stale, []);
});

test('normalizes governed Bet365 goals, BTTS, handicap, corners and cards markets', () => {
  const payload = { bookmakers:{ Bet365:[
    { name:'Total Goals', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ line:2.5, over:'1.90', under:'1.95' }] },
    { name:'Both Teams To Score', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ yes:'1.80', no:'2.00' }] },
    { name:'Asian Handicap', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ selection:'home', handicap:-0.5, odds:'2.05' }] },
    { name:'Total Corners', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ total:9.5, over:'1.85', under:'1.95' }] },
    { name:'Total Cards', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ total:4.5, over:'1.88', under:'1.92' }] }
  ] } };
  const quotes = normalizeBet365Markets({ id:1 }, payload, NOW);
  assert.equal(quotes.some(q => q.market==='total_goals_over_2_5' && q.selection==='over' && q.line===2.5 && q.period==='full_match'), true);
  assert.equal(quotes.some(q => q.market==='both_teams_to_score' && q.selection==='yes' && q.period==='full_match'), true);
  assert.equal(quotes.some(q => q.market==='asian_handicap' && q.selection==='home' && q.line===-0.5 && q.period==='full_match'), true);
  assert.equal(quotes.some(q => q.market==='total_corners' && q.selection==='under' && q.line===9.5 && q.period==='full_match'), true);
  assert.equal(quotes.some(q => q.market==='total_cards' && q.selection==='over' && q.line===4.5 && q.period==='full_match'), true);
});

test('fetches upcoming football events and requests Bet365 only', async () => {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(url);
    if (url.includes('/events?')) return response([{ id:123, home:'Betis', away:'Sevilla', date:'2026-07-14T20:00:00.000Z', status:'pending', league:{ name:'Friendly' } }]);
    return response({ id:123, bookmakers:{ Bet365:[
      { name:'ML', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ home:'2.00', draw:'3.20', away:'3.60' }] },
      { name:'Total Goals', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ line:2.5, over:'1.90', under:'1.95' }] }
    ] } });
  };
  const feed = await fetchBet365PrematchFeed({ BETPRO_ODDS_API_IO_KEY:'secret-key' }, fetchImpl, NOW);
  assert.equal(feed.source, 'odds-api-io-bet365');
  assert.equal(feed.events.length, 1);
  assert.equal(feed.events[0].odds.every(quote => quote.bookmaker === 'Bet365'), true);
  assert.equal(feed.events[0].odds.some(quote => quote.market === 'total_goals_over_2_5' && quote.line === 2.5), true);
  assert.match(urls[0], /sport=football/);
  assert.match(urls[1], /bookmakers=Bet365/);
});

// 2026-08-14 CEO diagnostic directive: real killed run 31824685360 stalled inside this exact
// function because it unconditionally requested odds for its ENTIRE catalog (up to 200 events),
// unrelated to which real fixtures the caller still needed. Passing candidatesInput now
// pre-filters the catalog by the same fixture-matching predicate joinBet365Feed itself uses, so a
// catalog event that could never join any real candidate never gets a wasted /odds request.
test('with candidatesInput, only requests odds for catalog events matching a real candidate fixture', async () => {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(url);
    if (url.includes('/events?')) {
      return response([
        { id:123, home:'Betis', away:'Sevilla', date:'2026-07-14T20:00:00.000Z', status:'pending', league:{ name:'Friendly' } },
        { id:456, home:'Ajax', away:'PSV', date:'2026-07-14T20:00:00.000Z', status:'pending', league:{ name:'Eredivisie' } }
      ]);
    }
    return response({ id:123, bookmakers:{ Bet365:[
      { name:'ML', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ home:'2.00', draw:'3.20', away:'3.60' }] }
    ] } });
  };
  const candidatesInput = [{ eventId:'evt-1', homeTeam:'Betis', awayTeam:'Sevilla', kickoff:'2026-07-14T20:00:00.000Z' }];
  const feed = await fetchBet365PrematchFeed({ BETPRO_ODDS_API_IO_KEY:'secret-key' }, fetchImpl, NOW, candidatesInput);
  assert.equal(feed.events.length, 1);
  assert.equal(feed.discovery.catalogSize, 2);
  assert.equal(feed.discovery.requestedEvents, 1);
  const oddsRequests = urls.filter(url => url.includes('eventId='));
  assert.equal(oddsRequests.length, 1);
  assert.match(oddsRequests[0], /eventId=123/);
});

test('with no candidatesInput, preserves the original full-catalog behavior', async () => {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(url);
    if (url.includes('/events?')) {
      return response([
        { id:123, home:'Betis', away:'Sevilla', date:'2026-07-14T20:00:00.000Z', status:'pending', league:{ name:'Friendly' } },
        { id:456, home:'Ajax', away:'PSV', date:'2026-07-14T20:00:00.000Z', status:'pending', league:{ name:'Eredivisie' } }
      ]);
    }
    return response({ id:123, bookmakers:{} });
  };
  const feed = await fetchBet365PrematchFeed({ BETPRO_ODDS_API_IO_KEY:'secret-key' }, fetchImpl, NOW);
  const oddsRequests = urls.filter(url => url.includes('eventId='));
  assert.equal(oddsRequests.length, 2);
});

test('status exposes configuration without exposing the key', () => {
  const status = providerStatus({ BETPRO_ODDS_API_IO_KEY:'secret-key' });
  assert.equal(status.configured, true);
  assert.equal(JSON.stringify(status).includes('secret-key'), false);
  assert.equal(status.externalEffects, false);
});
