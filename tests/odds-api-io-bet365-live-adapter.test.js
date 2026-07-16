const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

test('matches live events when normalized teams are exact',()=>{
  const fixture={ homeTeam:'Real Betis Balompié',awayTeam:'Sevilla FC' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'a',home:'Real Betis Balompie',away:'Sevilla' }]);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'a');
});

test('matches conservative provider aliases without reversing teams',()=>{
  const fixture={ homeTeam:'FC Copenhagen',awayTeam:'Viborg' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'a',home:'FC Copenhagen Denmark',away:'Viborg FF' }]);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'a');
});

test('rejects generic shared tokens and reversed fixtures',()=>{
  assert.equal(adapter.sameTeams({ homeTeam:'United City',awayTeam:'Sporting Club' },{ home:'United Town',away:'Sporting Lisbon' }),false);
  assert.equal(adapter.sameTeams({ homeTeam:'FC Copenhagen',awayTeam:'Viborg' },{ home:'Viborg FF',away:'FC Copenhagen Denmark' }),false);
});

test('rejects ambiguous live event matches',()=>{
  const fixture={ homeTeam:'Alpha FC',awayTeam:'Beta' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'a',home:'Alpha',away:'Beta' },{ id:'b',home:'Alpha FC',away:'Beta CF' }]);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_AMBIGUOUS');
});

test('fetches Bet365 payload only for matched fixture',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/events')) return new Response(JSON.stringify([{ id:'evt-7',home:'Alpha',away:'Beta' }]),{ status:200 });
    if(url.includes('/odds')) return new Response(JSON.stringify({ updatedAt:'2026-07-15T20:40:00.000Z',bookmakers:{ Bet365:[] } }),{ status:200 });
    throw new Error(`unexpected_${url}`);
  };
  const result=await adapter.fetchBet365LivePayloads({ BETPRO_ODDS_API_IO_KEY:'test-key' },[{ fixtureId:777,homeTeam:'Alpha FC',awayTeam:'Beta' }],fetchImpl);
  assert.equal(Object.keys(result.payloads).length,1);
  assert.equal(result.diagnostics.matches[0].matched,true);
  assert.equal(calls.length,2);
});