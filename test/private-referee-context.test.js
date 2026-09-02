import test from 'node:test';
import assert from 'node:assert/strict';
import { indexFixtureRows, getRefereeFixtureIds } from '../src/intelligence/private-football-directory.js';
import { ingestFixtureEvents } from '../src/intelligence/private-football-warehouse.js';
import { getPrivateRefereeContext, refereeCardTally, MIN_MATCHES_FOR_CONTEXT } from '../src/intelligence/private-referee-context.js';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixtureRow=(id,refereeName)=>({fixture:{id,date:'2026-01-01T20:00:00Z',status:{short:'FT'},referee:refereeName},league:{id:1,name:'League',country:'World',season:2026},teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},goals:{home:1,away:0},score:{fulltime:{home:1,away:0}}});

test('refereeCardTally counts yellow/red/penalty events from real fixture events only',()=>{
  const events=[
    {type:'Card',detail:'Yellow Card'},
    {type:'Card',detail:'Red Card'},
    {type:'Card',detail:'Second Yellow card'}, // counts as both a yellow shown AND the resulting dismissal
    {type:'Goal',detail:'Penalty'},
    {type:'Goal',detail:'Missed Penalty'},
    {type:'Goal',detail:'Normal Goal'},
    {type:'subst',detail:'Substitution 1'}
  ];
  assert.deepEqual(refereeCardTally(events),{yellowCards:2,redCards:2,penaltiesAwarded:2});
});

test('a referee never seen before returns an explicit not-indexed result, never a fabricated average',async()=>{
  const env={LIVE_KV:kv()};
  const result=await getPrivateRefereeContext(env,'Unknown Referee');
  assert.equal(result.available,false);
  assert.equal(result.reason,'REFEREE_NOT_YET_INDEXED');
});

test('a referee indexed but with fewer than the minimum real matches carrying events stays unavailable',async()=>{
  const env={LIVE_KV:kv()};
  await indexFixtureRows(env,[fixtureRow(500,'Anthony Taylor'),fixtureRow(501,'Anthony Taylor')]);
  // Only ONE of the two indexed fixtures actually has real ingested events -- the other hasn't
  // been through the (now-fixed) per-fixture detail lane yet.
  await ingestFixtureEvents(env,500,[{type:'Card',detail:'Yellow Card'}],{source:'test'});
  const result=await getPrivateRefereeContext(env,'Anthony Taylor');
  assert.equal(result.available,false);
  assert.equal(result.reason,'NOT_ENOUGH_DATA');
  assert.equal(result.matchesIndexed,2);
  assert.equal(result.matchesWithRealEvents,1);
  assert.equal(result.minimumRequired,MIN_MATCHES_FOR_CONTEXT);
});

test('a referee with enough real matches carrying real events gets a genuine per-match tendency',async()=>{
  const env={LIVE_KV:kv()};
  const ids=[600,601,602];
  await indexFixtureRows(env,ids.map(id=>fixtureRow(id,'Michael Oliver')));
  await ingestFixtureEvents(env,600,[{type:'Card',detail:'Yellow Card'},{type:'Card',detail:'Yellow Card'}],{source:'test'});
  await ingestFixtureEvents(env,601,[{type:'Card',detail:'Red Card'}],{source:'test'});
  await ingestFixtureEvents(env,602,[{type:'Goal',detail:'Penalty'}],{source:'test'});
  const result=await getPrivateRefereeContext(env,'Michael Oliver');
  assert.equal(result.available,true);
  assert.equal(result.matchesIndexed,3);
  assert.equal(result.matchesWithRealEvents,3);
  assert.deepEqual(result.totals,{yellowCards:2,redCards:1,penaltiesAwarded:1});
  assert.equal(result.perMatch.yellowCards,round2(2/3));
  assert.equal(result.warning,null);
  function round2(v){return Math.round(v*100)/100;}
});

test('getRefereeFixtureIds returns the most recently indexed fixtures first, bounded and deduped',async()=>{
  const env={LIVE_KV:kv()};
  await indexFixtureRows(env,[fixtureRow(1,'Ref A')]);
  await indexFixtureRows(env,[fixtureRow(2,'Ref A')]);
  await indexFixtureRows(env,[fixtureRow(1,'Ref A')]); // re-ingesting the same fixture must not duplicate it
  const ids=await getRefereeFixtureIds(env,'Ref A');
  assert.deepEqual(ids,['1','2']);
});
