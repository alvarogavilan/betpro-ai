const test=require('node:test');
const assert=require('node:assert/strict');

// LIVE reads this index only from local storage; provider access belongs to bounded backfill, never the hot path.
class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
let seq=0;async function load(){seq+=1;return import(`../../src/intelligence/football-individual-warehouse.js?test=${seq}`);}

test('indexes real individual entities by team, player and fixture for zero-provider LIVE reads',async()=>{
  const {persistIndexedFootballEntity,getTeamIndividualContext,getPlayerIndividualContext}=await load(),LIVE_KV=new MemoryKV(),env={LIVE_KV},teamId='api-football:team:10',playerId='api-football:player:99',fixtureId='api-football:fixture:777';
  await persistIndexedFootballEntity(env,{type:'injury',provider:'api-football',externalId:'777:99:injury',canonicalId:'api-football:injury:777:99',name:'Player 99',teamId,playerId,fixtureId,data:{teamId,playerId,fixtureId,type:'Injury',reason:'Hamstring'}});
  await persistIndexedFootballEntity(env,{type:'statistic',provider:'api-football',externalId:'777:99:stats',canonicalId:'api-football:statistic:777:99',teamId,playerId,fixtureId,data:{teamId,playerId,fixtureId,scope:'player_fixture',statistics:[{games:{minutes:82,rating:'7.4'}}]}});
  const team=await getTeamIndividualContext(env,teamId),player=await getPlayerIndividualContext(env,playerId);
  assert.equal(team.providerRequests,0);
  assert.equal(team.counts.injury,1);
  assert.equal(team.counts.statistic,1);
  assert.equal(player.counts.injury,1);
  assert.equal(player.counts.statistic,1);
  assert.equal(team.entities.injury[0].data.reason,'Hamstring');
});

test('same player data may be indexed for a team without fabricating unsupported entity types',async()=>{
  const {persistIndexedFootballEntity,getTeamIndividualContext}=await load(),env={LIVE_KV:new MemoryKV()},teamId='api-football:team:20';
  await persistIndexedFootballEntity(env,{type:'lineup',provider:'api-football',externalId:'888:20',canonicalId:'api-football:lineup:888:20',teamId,fixtureId:'api-football:fixture:888',data:{teamId,fixtureId:'api-football:fixture:888',formation:'4-3-3',playerIds:['api-football:player:1']}});
  const context=await getTeamIndividualContext(env,teamId);
  assert.equal(context.counts.lineup,1);
  assert.equal(context.entities.lineup[0].data.formation,'4-3-3');
});