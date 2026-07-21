const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?library=${sequence}`);}

function fixture(season,id){return{canonicalId:`fixture-${id}`,season,data:{season}};}
function liveEvent(){return{
  fixtureId:777,competitionId:99,homeTeamId:10,awayTeamId:20,competition:'Test League',homeTeam:'Alpha',awayTeam:'Beta',minute:64,scoreline:'0-0',
  radar:{
    bestVerifiedMarket:{market:'next_goal',selection:'home',line:null,modelProbability:0.64,edge:0.14,expectedValue:0.28,opportunityScore:84,confidence:0.76},
    signalCount:4,dominantSide:'home',momentumScore:72,signals:['xg:home','shotsOnTarget:home','totalShots:home','corners:home'],
    suggestedThesis:'Alpha presenta presión observable respaldada por cuatro señales estadísticas en directo.',
    values:{home:{xg:1.8,shotsOnTarget:7,totalShots:15,corners:8,possession:62},away:{xg:0.4,shotsOnTarget:2,totalShots:6,corners:2,possession:38}}
  }
};}
function consensus(){const timestamp='2026-07-21T15:00:00.000Z';const quotes=[
  {bookmaker:'Bet365',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:2},
  {bookmaker:'SingBet',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:2.04},
  {bookmaker:'Unibet',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:1.98}
];return{ok:true,quotes,bookmakerCount:3,bet365:quotes[0],blockers:[]};}

test('joins football-library profiles only when both teams have real fixtures across two seasons',async()=>{
  const {profilesForLiveEvent,profileMatches,buildLiveCanonicalPick}=await loadModule();
  const loader=async()=>({
    available:true,blockers:[],
    coverage:{baseline:{ready:true,minimumSeasons:2},seasons:['2024','2025']},
    homeFixtures:[fixture('2024','h1'),fixture('2024','h2'),fixture('2025','h3')],
    awayFixtures:[fixture('2024','a1'),fixture('2025','a2')],
    headToHead:[fixture('2025','x1')]
  });
  const profiles=await profilesForLiveEvent({},liveEvent(),[],loader);
  assert.equal(profiles.length,2);
  assert.equal(profileMatches(profiles.find(row=>row.name==='Alpha')),3);
  assert.equal(profileMatches(profiles.find(row=>row.name==='Beta')),2);
  assert.deepEqual(profiles.find(row=>row.name==='Alpha').seasons,['2024','2025']);
  assert.equal(profiles.every(row=>row.source==='football-library-v1'),true);
  const built=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles,consensus:consensus()});
  assert.equal(built.ok,true);
  assert.equal(built.pick.dossier.evidence.historical.source,'football-library-v1');
  assert.equal(built.pick.dossier.evidence.historical.sampleSize,2);
});

test('fails closed when either team lacks a two-season historical baseline',async()=>{
  const {profilesForLiveEvent}=await loadModule();
  const loader=async()=>({
    available:true,blockers:['HISTORICAL_BASELINE_INCOMPLETE'],
    coverage:{baseline:{ready:false,minimumSeasons:2},seasons:['2025']},
    homeFixtures:[fixture('2025','h1')],awayFixtures:[fixture('2025','a1')],headToHead:[]
  });
  const profiles=await profilesForLiveEvent({},liveEvent(),[],loader);
  assert.deepEqual(profiles,[]);
});
