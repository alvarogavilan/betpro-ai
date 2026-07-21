const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/live-radar-admin.js?identity=${sequence}`);}

test('LIVE radar preserves provider fixture and team identities for historical joins',async()=>{
  const {runLiveRadarScan}=await loadModule();
  const payload={response:[{
    fixture:{id:7001,status:{short:'2H',elapsed:63}},
    league:{id:140,name:'La Liga'},
    teams:{home:{id:541,name:'Real Madrid'},away:{id:529,name:'Barcelona'}},
    goals:{home:1,away:1}
  }]};
  const result=await runLiveRadarScan(
    {BETPRO_API_FOOTBALL_KEY:'identity-test-key'},
    {limit:1,deferStatistics:true,fetchImpl:async()=>new Response(JSON.stringify(payload),{status:200})}
  );
  assert.equal(result.ok,true);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].fixtureId,7001);
  assert.equal(result.events[0].competitionId,140);
  assert.equal(result.events[0].homeTeamId,541);
  assert.equal(result.events[0].awayTeamId,529);
  assert.equal(result.events[0].homeTeam,'Real Madrid');
  assert.equal(result.events[0].awayTeam,'Barcelona');
});
