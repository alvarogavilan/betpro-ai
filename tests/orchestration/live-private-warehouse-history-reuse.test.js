const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?warehouseHistory=${sequence}`);}

function historicalFixture(season,id){return{canonicalId:`api-football:fixture:${id}`,season:String(season),data:{season:String(season)}};}
function privateContext({homeSeasons=['2025','2026'],awaySeasons=['2025','2026']}={}){
  return{
    available:true,
    blockers:[],
    privateWarehouse:true,
    warehouse:{private:true,source:'betpro-private-football-warehouse'},
    coverage:{private:true,counts:{'team-history':4},datasets:{'team-history':{count:4}}},
    homeFixtures:homeSeasons.map((season,index)=>historicalFixture(season,100+index)),
    awayFixtures:awaySeasons.map((season,index)=>historicalFixture(season,200+index)),
    headToHead:[historicalFixture('2026',300)]
  };
}

const event={
  fixtureId:999,
  homeTeam:'Alpha FC',
  awayTeam:'Beta FC',
  homeTeamId:'11',
  awayTeamId:'22'
};

test('LIVE reuses verified private-warehouse historical context without a second provider-backed loader',async()=>{
  const {profilesForLiveEvent}=await loadModule();
  let fallbackCalls=0;
  const profiles=await profilesForLiveEvent({}, {...event,liveHistoricalContext:privateContext()}, [], async()=>{
    fallbackCalls+=1;
    throw new Error('fallback_must_not_run');
  });
  assert.equal(fallbackCalls,0);
  const home=profiles.find(profile=>profile.name==='Alpha FC');
  const away=profiles.find(profile=>profile.name==='Beta FC');
  assert.equal(home.matches,2);
  assert.equal(away.matches,2);
  assert.deepEqual(home.seasons,['2025','2026']);
  assert.deepEqual(away.seasons,['2025','2026']);
  assert.equal(home.privateWarehouse,true);
  assert.equal(away.privateWarehouse,true);
});

test('LIVE keeps the existing historical fallback when private context is below the two-season baseline',async()=>{
  const {profilesForLiveEvent}=await loadModule();
  let fallbackCalls=0;
  const fallback={
    available:true,
    blockers:[],
    coverage:{baseline:{minimumSeasons:2,ready:true}},
    homeFixtures:[historicalFixture('2025',401),historicalFixture('2026',402)],
    awayFixtures:[historicalFixture('2025',501),historicalFixture('2026',502)],
    headToHead:[]
  };
  const profiles=await profilesForLiveEvent({}, {...event,liveHistoricalContext:privateContext({homeSeasons:['2026'],awaySeasons:['2026']})}, [], async()=>{
    fallbackCalls+=1;
    return fallback;
  });
  assert.equal(fallbackCalls,1);
  assert.equal(profiles.find(profile=>profile.name==='Alpha FC').matches,2);
  assert.equal(profiles.find(profile=>profile.name==='Beta FC').matches,2);
  assert.equal(profiles.find(profile=>profile.name==='Alpha FC').source,'football-library-v1');
});
