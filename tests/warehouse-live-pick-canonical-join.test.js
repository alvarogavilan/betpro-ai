import test from 'node:test';
import assert from 'node:assert/strict';
import { ingestSeasonFixtures } from '../src/intelligence/private-football-warehouse.js';
import { getLiveHistoricalContext } from '../src/intelligence/live-historical-context.js';
import {
  profilesForLiveEvent,
  findProfile,
  buildLiveCanonicalPick
} from '../src/orchestration/governed-pick-review-cycle.js';

function kv(){
  const data=new Map();
  return{
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);}
  };
}

function fixture(id,season,homeId,homeName,awayId,awayName,homeGoals=2,awayGoals=1){
  return{
    fixture:{id,date:`${season}-05-01T20:00:00Z`,status:{short:'FT',elapsed:90},venue:{id:9,name:'Stadium'}},
    league:{id:140,name:'League',country:'Spain',season,round:'Regular Season'},
    teams:{home:{id:homeId,name:homeName},away:{id:awayId,name:awayName}},
    goals:{home:homeGoals,away:awayGoals},
    score:{halftime:{home:1,away:0},fulltime:{home:homeGoals,away:awayGoals}}
  };
}

function liveEvent(context){
  return{
    fixtureId:9001,
    competition:'League',
    homeTeam:'United',
    awayTeam:'United',
    homeTeamId:1,
    awayTeamId:2,
    minute:62,
    scoreline:'1-1',
    liveHistoricalContext:context,
    radar:{
      signalCount:4,
      momentumScore:72,
      dominantSide:'home',
      signals:['shots','shots_on_target','corners','territory'],
      values:{shots:{home:14,away:7},shotsOnTarget:{home:6,away:2},corners:{home:7,away:2}},
      suggestedThesis:'la presión, los tiros a puerta y el ritmo sostienen la selección',
      bestVerifiedMarket:{
        market:'total_goals',
        selection:'over 2.5',
        line:2.5,
        period:'live',
        modelProbability:0.64,
        edge:0.084,
        expectedValue:0.152,
        confidence:74,
        opportunityScore:82,
        bet365Verified:true,
        selectionEligible:true
      }
    }
  };
}

test('warehouse history reaches a canonical LIVE pick through exact team IDs even when names collide',async()=>{
  const env={LIVE_KV:kv()};
  await ingestSeasonFixtures(env,[
    fixture(101,2024,1,'United',11,'Rival A'),
    fixture(102,2024,2,'United',12,'Rival B',1,0)
  ],{leagueId:140,season:2024});
  await ingestSeasonFixtures(env,[
    fixture(201,2025,13,'Rival C',1,'United',0,2),
    fixture(202,2025,14,'Rival D',2,'United',1,1)
  ],{leagueId:140,season:2025});

  const context=await getLiveHistoricalContext(env,{
    fixtureId:9001,
    homeTeamId:1,
    awayTeamId:2,
    season:2025
  },{nowMs:Date.parse('2026-09-02T05:00:00Z')});

  assert.equal(context.available,true);
  assert.equal(context.warehouse.identityJoin.exact,true);
  assert.equal(context.warehouse.identityJoin.homeTeamId,'api-football:team:1');
  assert.equal(context.warehouse.identityJoin.awayTeamId,'api-football:team:2');

  const event=liveEvent(context);
  const profiles=await profilesForLiveEvent(env,event,[
    {name:'United',teamId:999,matches:500,source:'legacy-wrong-team'}
  ]);
  assert.equal(findProfile(profiles,'United',1).teamId,'1');
  assert.equal(findProfile(profiles,'United',2).teamId,'2');
  assert.equal(findProfile(profiles,'United',999).source,'legacy-wrong-team');

  const selected=event.radar.bestVerifiedMarket;
  const bet365={bookmaker:'Bet365',decimalOdd:1.80,timestamp:'2026-09-02T05:00:00.000Z',line:2.5,period:'live'};
  const built=buildLiveCanonicalPick({
    event,
    scan:{generatedAt:'2026-09-02T05:00:00.000Z'},
    profiles,
    consensus:{ok:true,bet365,quotes:[bet365],bookmakerCount:1,candidatesExamined:1,selectedCandidate:selected}
  });

  assert.equal(built.ok,true);
  assert.equal(built.pick.source.opportunity.historicalContext.identityJoin.exact,true);
  assert.equal(built.pick.source.opportunity.historicalContext.identityJoin.homeProfileTeamId,'api-football:team:1');
  assert.equal(built.pick.source.opportunity.historicalContext.identityJoin.awayProfileTeamId,'api-football:team:2');
});

test('same-name profiles with different IDs cannot satisfy LIVE historical evidence',()=>{
  const event=liveEvent(null);
  const selected=event.radar.bestVerifiedMarket;
  const bet365={bookmaker:'Bet365',decimalOdd:1.80,timestamp:'2026-09-02T05:00:00.000Z',line:2.5,period:'live'};
  const built=buildLiveCanonicalPick({
    event,
    scan:{generatedAt:'2026-09-02T05:00:00.000Z'},
    profiles:[
      {name:'United',teamId:999,matches:500},
      {name:'United',teamId:888,matches:500}
    ],
    consensus:{ok:true,bet365,quotes:[bet365],bookmakerCount:1,candidatesExamined:1,selectedCandidate:selected}
  });
  assert.equal(built.ok,false);
  assert.ok(built.blockers.includes('HOME_HISTORICAL_PROFILE_REQUIRED'));
  assert.ok(built.blockers.includes('AWAY_HISTORICAL_PROFILE_REQUIRED'));
});
