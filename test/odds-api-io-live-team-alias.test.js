const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

test('accepts a unique multi-token contiguous provider alias',()=>{
  const fixture={fixtureId:1,homeTeam:'New Alipore Suruchi Sangha',awayTeam:'Calcutta Police'};
  const events=[{id:'e1',home:'Suruchi Sangha',away:'Calcutta Police'}];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'e1');
  assert.equal(result.strategy,'exact_alias');
});

test('accepts a unique high-confidence ordered provider spelling variant',()=>{
  const fixture={fixtureId:1,homeTeam:'Inter Milan',awayTeam:'Gimcheon Sangmu'};
  const events=[{id:'e1',home:'Internazionale Milano',away:'Gimcheon Sangmu'}];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'e1');
  assert.equal(result.strategy,'unique_similarity');
  assert.ok(result.score>=adapter.UNIQUE_SIMILARITY_MIN_AVERAGE);
});

test('accepts a short provider abbreviation only when both teams form one unique high-confidence event',()=>{
  const fixture={fixtureId:1,homeTeam:'Ulsan HD',awayTeam:'Gimcheon Sangmu'};
  const events=[
    {id:'e1',home:'Ulsan Hyundai',away:'Gimcheon Sangmu'},
    {id:'e2',home:'Ulsan Citizen',away:'Pocheon'}
  ];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'e1');
  assert.equal(result.strategy,'unique_similarity');
});

test('does not accept a one-token alias',()=>{
  const fixture={fixtureId:1,homeTeam:'New Alipore Suruchi Sangha',awayTeam:'Calcutta Police'};
  const events=[{id:'e1',home:'Sangha',away:'Calcutta Police'}];
  assert.equal(adapter.matchLiveEvent(fixture,events).matched,false);
});

test('keeps exact aliases ambiguous and fail-closed',()=>{
  const fixture={fixtureId:1,homeTeam:'New Alipore Suruchi Sangha',awayTeam:'Calcutta Police'};
  const events=[
    {id:'e1',home:'Suruchi Sangha',away:'Calcutta Police'},
    {id:'e2',home:'Suruchi Sangha',away:'Calcutta Police'}
  ];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_AMBIGUOUS');
});

test('keeps similar provider spellings ambiguous and fail-closed',()=>{
  const fixture={fixtureId:1,homeTeam:'Inter Milan',awayTeam:'Gimcheon Sangmu'};
  const events=[
    {id:'e1',home:'Internazionale Milano',away:'Gimcheon Sangmu'},
    {id:'e2',home:'Internazionale Milano',away:'Gimcheon Sangmu'}
  ];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_AMBIGUOUS');
});

test('does not fuzzy-match two different clubs that share only one token',()=>{
  const fixture={fixtureId:1,homeTeam:'Manchester City',awayTeam:'Real Betis'};
  const events=[{id:'e1',home:'Manchester United',away:'Real Madrid'}];
  const result=adapter.matchLiveEvent(fixture,events);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_NOT_FOUND');
});
