const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function historyModule(){sequence+=1;return import(`../src/intelligence/live-historical-context.js?deep=${sequence}`);}
async function telegramModule(){sequence+=1;return import(`../src/runtime/live-candidate-private-telegram.js?deep=${sequence}`);}

function fixture(id,date,homeId,awayId,homeGoals,awayGoals,halfHome,halfAway){
  return{
    canonicalId:`fixture:api-football:${id}`,
    data:{
      date:new Date(date).toISOString(),
      homeTeamId:`api-football:team:${homeId}`,
      awayTeamId:`api-football:team:${awayId}`,
      goals:{home:homeGoals,away:awayGoals},
      score:{halftime:{home:halfHome,away:halfAway}}
    }
  };
}

function buildArchive(){
  const base=Date.parse('2026-08-31T12:00:00Z'),shared=[];
  for(let i=0;i<20;i+=1)shared.push(fixture(`h2h-${i}`,base-i*86_400_000,101,202,i%3,(i+1)%3,i%2,(i+1)%2));
  const home=[...shared],away=[...shared];
  for(let i=20;i<180;i+=1)home.push(fixture(`home-${i}`,base-i*86_400_000,101,303,i%4,(i+2)%3,i%2,(i+1)%2));
  for(let i=20;i<160;i+=1)away.push(fixture(`away-${i}`,base-i*86_400_000,404,202,(i+1)%3,i%4,(i+1)%2,i%2));
  return{home,away};
}

test('LIVE uses the full verified archive beyond 100 while preserving recent windows and full H2H first-half history',async()=>{
  const {getLiveHistoricalContext,MAX_FIXTURES}=await historyModule();
  const archive=buildArchive();
  let providerCalls=0;
  const result=await getLiveHistoricalContext({}, {fixtureId:999,homeTeamId:101,awayTeamId:202,limit:2500}, {
    nowMs:Date.parse('2026-08-31T12:01:00Z'),
    internalContextReader:async()=>({
      home:{history:{items:archive.home}},
      away:{history:{items:archive.away}},
      coverage:{available:true}
    }),
    profileLoader:async()=>{providerCalls+=1;throw new Error('provider should not be called');}
  });
  assert.equal(MAX_FIXTURES,2500);
  assert.equal(providerCalls,0);
  assert.equal(result.available,true);
  assert.equal(result.summaries.home.matches,180);
  assert.equal(result.summaries.away.matches,160);
  assert.equal(result.summaries.home.recent10.matches,10);
  assert.equal(result.summaries.home.windows.last100.matches,100);
  assert.equal(result.summaries.home.windows.last50.matches,50);
  assert.equal(result.summaries.home.windows.last25.matches,25);
  assert.equal(result.summaries.home.windows.last10.matches,10);
  assert.equal(result.summaries.home.windows.full.matches,180);
  assert.equal(result.summaries.headToHead.matches,20);
  assert.equal(result.summaries.headToHead.firstHalf.homeTeam.matches,20);
  assert.equal(result.summaries.headToHead.firstHalf.awayTeam.matches,20);
  assert.equal(result.warehouse.maxFixturesPerTeam,2500);
  assert.equal(result.warehouse.analysisPolicy,'FULL_VERIFIED_ARCHIVE_PLUS_MULTI_WINDOW_WITH_GOAL_MARGIN');
});

test('private LIVE dossier leads with full sample, keeps recent form secondary and includes first-half H2H',async()=>{
  const {historicalLines}=await telegramModule();
  const metric=(matches,value)=>({matches,over05Pct:value,scoredPct:value,wins:Math.round(matches*.5),draws:Math.round(matches*.2),losses:matches-Math.round(matches*.5)-Math.round(matches*.2)});
  const deep={
    home:{...metric(180,62),windows:{last100:metric(100,64),last50:metric(50,66),last25:metric(25,68),last10:metric(10,70)}},
    away:{...metric(160,59),windows:{last100:metric(100,60),last50:metric(50,62),last25:metric(25,64),last10:metric(10,60)}},
    firstHalf:{
      home:{...metric(170,61),windows:{last100:metric(100,63),last50:metric(50,64),last25:metric(25,68),last10:metric(10,70)}},
      away:{...metric(150,57),windows:{last100:metric(100,58),last50:metric(50,60),last25:metric(25,60),last10:metric(10,60)}}
    },
    headToHead:{
      homeTeam:metric(20,65),awayTeam:metric(20,55),
      firstHalf:{homeTeam:metric(20,60),awayTeam:metric(20,50)}
    }
  };
  const lines=historicalLines({market:'first_half_total_goals_live',line:0.5,selection:'over',homeTeam:'Alpha',awayTeam:'Beta'},{deep,analysedHomeFixtures:180,analysedAwayFixtures:160,analysedHeadToHead:20});
  const text=lines.join('\n');
  assert.match(text,/Muestra analizada/);
  assert.match(text,/local 180/);
  assert.match(text,/total 104\/170/);
  assert.match(text,/100p/);
  assert.match(text,/50p/);
  assert.match(text,/10p/);
  assert.match(text,/marcó en 1ª parte/);
  assert.match(text,/H2H 20 enfrentamientos/);
  assert.doesNotMatch(text,/últimos 10[^=]*base/i);
});