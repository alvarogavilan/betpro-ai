import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveTargetedTeamHistory } from '../src/intelligence/private-football-warehouse.js';
import { getLiveHistoricalContext } from '../src/intelligence/live-historical-context.js';

function kv(){const data=new Map();return{async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixture=(id,date,homeId,awayId,home,away)=>({
  canonicalId:`api-football:fixture:${id}`,externalId:String(id),observedAt:date,season:'2025',competitionId:'api-football:league:140',provider:'api-football',
  data:{status:'FT',homeTeamId:`api-football:team:${homeId}`,homeTeam:`T${homeId}`,awayTeamId:`api-football:team:${awayId}`,awayTeam:`T${awayId}`,goalsHome:home,goalsAway:away,score:{fulltime:{home,away}}}
});

test('live historical context uses private warehouse with zero provider calls when both teams are present',async()=>{
  const env={LIVE_KV:kv()};
  const shared=fixture(1,'2025-08-01T20:00:00Z',1,2,2,1);
  await archiveTargetedTeamHistory(env,1,[shared,fixture(2,'2025-07-01T20:00:00Z',3,1,0,1)]);
  await archiveTargetedTeamHistory(env,2,[shared,fixture(3,'2025-07-02T20:00:00Z',2,4,3,0)]);
  const result=await getLiveHistoricalContext(env,{homeTeamId:'api-football:team:1',awayTeamId:'api-football:team:2'},{nowMs:Date.parse('2025-08-02T00:00:00Z'),fetchImpl:async()=>{throw new Error('provider should not be called');}});
  assert.equal(result.available,true);
  assert.equal(result.warehouse.source,'betpro-private-football-warehouse');
  assert.equal(result.warehouse.hotPathProviderCalls,0);
  assert.equal(result.summaries.home.matches,2);
  assert.equal(result.summaries.away.matches,2);
  assert.equal(result.summaries.headToHead.matches,1);
});
