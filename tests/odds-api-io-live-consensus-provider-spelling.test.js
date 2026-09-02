const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

// 2026-08-30 (commit 4692a47d, "P0 LIVE: batch Odds-API.io payload recovery with multi-odds"):
// odds recovery now issues a single /odds/multi request (array response, one entry per
// requested event id) instead of one /odds request per fixture -- confirmed current by the
// still-passing tests/ingestion/odds-api-io-live-multi-odds.test.js.
test('matches demonstrated Nizhniy/Nizhny and Dinamo/Dynamo provider spellings without relaxing fuzzy gates',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/events')) return new Response(JSON.stringify([
      { id:'evt-nn',home:'Nizhny Novgorod',away:'Dynamo Moscow' }
    ]),{status:200});
    if(url.includes('/odds/multi')) return new Response(JSON.stringify([
      { id:'evt-nn',updatedAt:'2026-08-16T14:30:00.000Z',bookmakers:{Bet365:[]} }
    ]),{status:200});
    throw new Error(`unexpected_${url}`);
  };

  const result=await adapter.fetchBet365LivePayloads(
    {BETPRO_ODDS_API_IO_KEY:'test-key'},
    [{fixtureId:160816,homeTeam:'Nizhniy Novgorod',awayTeam:'Dinamo Moscow'}],
    fetchImpl,
    Date.parse('2026-08-16T14:30:05.000Z')
  );

  assert.equal(result.diagnostics.matches.length,1);
  assert.equal(result.diagnostics.matches[0].matched,true);
  assert.equal(result.diagnostics.matches[0].eventId,'evt-nn');
  assert.match(result.diagnostics.matches[0].matchStrategy,/provider_spelling_alias/);
  assert.equal(Object.keys(result.payloads).length,1);
  assert.equal(calls.filter(url=>url.includes('/odds')).length,1);
});

test('provider spelling alias is deliberately bounded to demonstrated variants',()=>{
  assert.equal(adapter.providerSpellingAlias('Nizhniy Novgorod'),'nizhny Novgorod');
  assert.equal(adapter.providerSpellingAlias('Dinamo Moscow'),'dynamo Moscow');
  assert.equal(adapter.providerSpellingAlias('Corinthians SP'),'Corinthians SP');
  assert.equal(adapter.providerSpellingAlias('United City'),'United City');
});
