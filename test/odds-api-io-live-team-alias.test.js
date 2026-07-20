const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

test('accepts a unique multi-token contiguous provider alias',()=>{
  const fixture={fixtureId:1,homeTeam:'New Alipore Suruchi Sangha',awayTeam:'Calcutta Police'};
  const events=[{id:'e1',home:'Suruchi Sangha',away:'Calcutta Police'}];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'e1');
});

test('does not accept a one-token alias',()=>{
  const fixture={fixtureId:1,homeTeam:'New Alipore Suruchi Sangha',awayTeam:'Calcutta Police'};
  const events=[{id:'e1',home:'Sangha',away:'Calcutta Police'}];
  assert.equal(adapter.matchLiveEvent(fixture,events).matched,false);
});

test('keeps ambiguous aliases fail-closed',()=>{
  const fixture={fixtureId:1,homeTeam:'New Alipore Suruchi Sangha',awayTeam:'Calcutta Police'};
  const events=[
    {id:'e1',home:'Suruchi Sangha',away:'Calcutta Police'},
    {id:'e2',home:'Suruchi Sangha',away:'Calcutta Police'}
  ];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_AMBIGUOUS');
});
