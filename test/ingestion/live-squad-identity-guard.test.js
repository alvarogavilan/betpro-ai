const test=require('node:test');
const assert=require('node:assert/strict');
const {
  squadIdentitySignature,
  teamSquadIdentityCompatible,
  fixtureSquadIdentityCompatible,
  matchLiveEvent
}=require('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

test('real Bulleen case cannot match senior API-Football fixture to Bet365 U23 event',()=>{
  const fixture={ fixtureId:1522163,homeTeam:'Bulleen Lions',awayTeam:'North Sunshine Eagles' };
  const catalog=[{ id:'68161086',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23' }];
  const result=matchLiveEvent(fixture,catalog);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_NOT_FOUND');
});

test('U23 fixture cannot match a senior Bet365 event in the reverse direction',()=>{
  const fixture={ fixtureId:1,homeTeam:'Bulleen Lions U23',awayTeam:'North Sunshine Eagles U23' };
  const catalog=[{ id:'senior-1',home:'Bulleen Lions',away:'North Sunshine Eagles' }];
  assert.equal(matchLiveEvent(fixture,catalog).matched,false);
});

test('matching U23 identities remain eligible for exact matching',()=>{
  const fixture={ fixtureId:1,homeTeam:'Bulleen Lions U23',awayTeam:'North Sunshine Eagles U23' };
  const catalog=[{ id:'u23-1',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23' }];
  const result=matchLiveEvent(fixture,catalog);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'u23-1');
});

test('senior identities remain eligible for normal matching',()=>{
  const fixture={ fixtureId:1,homeTeam:'Bulleen Lions',awayTeam:'North Sunshine Eagles' };
  const catalog=[{ id:'senior-1',home:'Bulleen Lions',away:'North Sunshine Eagles' }];
  assert.equal(matchLiveEvent(fixture,catalog).matched,true);
});

test('women and reserve qualifiers cannot collapse into senior identity',()=>{
  assert.equal(teamSquadIdentityCompatible('Melbourne Victory Women','Melbourne Victory'),false);
  assert.equal(teamSquadIdentityCompatible('Melbourne Victory Reserves','Melbourne Victory'),false);
  assert.equal(teamSquadIdentityCompatible('Melbourne Victory B','Melbourne Victory'),false);
  assert.equal(teamSquadIdentityCompatible('Melbourne Victory II','Melbourne Victory B'),true);
});

test('different youth age groups are distinct identities',()=>{
  assert.equal(teamSquadIdentityCompatible('Example FC U21','Example FC U23'),false);
  assert.equal(teamSquadIdentityCompatible('Example FC U23','Example FC U23'),true);
  assert.equal(squadIdentitySignature('Example FC U23'),'u23');
});

test('fixture identity requires both home and away squad qualifiers to agree',()=>{
  assert.equal(fixtureSquadIdentityCompatible(
    {homeTeam:'Alpha U23',awayTeam:'Beta U23'},
    {home:'Alpha U23',away:'Beta'}
  ),false);
});

test('provider spelling aliases still work when squad identity agrees',()=>{
  const fixture={ fixtureId:101,homeTeam:'Dinamo Minsk',awayTeam:'Nizhniy Novgorod' };
  const catalog=[{ id:'bet365-1',home:'Dynamo Minsk',away:'Nizhny Novgorod' }];
  const result=matchLiveEvent(fixture,catalog);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'bet365-1');
  assert.match(result.strategy,/provider_spelling_alias/);
});
