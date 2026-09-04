const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function load(){sequence+=1;return import(`../../src/intelligence/live-historical-context.js?test=${sequence}`);}
function fixture(id,date,homeTeamId,awayTeamId,home,away){return{canonicalId:`api-football:fixture:${id}`,observedAt:date,data:{date,homeTeamId,awayTeamId,teamIds:[homeTeamId,awayTeamId],goals:{home,away}}};}

test('summarizeTeam derives results, goals, BTTS, totals and home-away splits from stored fixtures',async()=>{
  const {summarizeTeam}=await load();
  const team='api-football:team:1';
  const rows=[
    fixture(1,'2026-08-29T20:00:00Z',team,'api-football:team:2',2,1),
    fixture(2,'2026-08-20T20:00:00Z','api-football:team:3',team,0,0),
    fixture(3,'2026-08-10T20:00:00Z',team,'api-football:team:4',1,3)
  ];
  const result=summarizeTeam(rows,team);
  assert.equal(result.matches,3);
  assert.equal(result.wins,1);
  assert.equal(result.draws,1);
  assert.equal(result.losses,1);
  assert.equal(result.goalsFor,3);
  assert.equal(result.goalsAgainst,4);
  assert.equal(result.home.matches,2);
  assert.equal(result.away.matches,1);
  assert.equal(result.bttsPct,66.7);
  assert.equal(result.over25Pct,66.7);
});

test('summarizeHeadToHead keeps both team perspectives over the same meetings',async()=>{
  const {summarizeHeadToHead}=await load();
  const home='api-football:team:1',away='api-football:team:2';
  const rows=[fixture(1,'2026-08-29T20:00:00Z',home,away,2,1),fixture(2,'2026-01-10T20:00:00Z',away,home,3,1)];
  const result=summarizeHeadToHead(rows,home,away);
  assert.equal(result.matches,2);
  assert.equal(result.homeTeam.wins,1);
  assert.equal(result.homeTeam.losses,1);
  assert.equal(result.awayTeam.wins,1);
  assert.equal(result.awayTeam.losses,1);
});

test('pair cache key preserves home-away orientation for venue-specific history',async()=>{
  const {cacheKey}=await load();
  assert.notEqual(cacheKey('api-football:team:20','api-football:team:10'),cacheKey('api-football:team:10','api-football:team:20'));
});

test('getLiveHistoricalContext attaches a real league base rate to summaries.league when leagueId+season are given',async()=>{
  const {getLiveHistoricalContext}=await load();
  let loaderCalls=[];
  const result=await getLiveHistoricalContext({},{fixtureId:1,homeTeamId:'api-football:team:1',awayTeamId:'api-football:team:2',leagueId:39,season:2026},{
    nowMs:Date.parse('2026-08-31T12:00:00Z'),
    internalContextReader:async()=>null,
    leagueAggregateLoader:async(env,leagueId,season)=>{
      loaderCalls.push({leagueId,season});
      return{model:'league-first-half-aggregate-context-v1',available:true,leagueId:String(leagueId),season:String(season),minimumSample:30,fullMatch:{matches:200,over05Pct:78},firstHalf:{matches:200,over05Pct:62}};
    }
  });
  assert.equal(loaderCalls.length,1);
  assert.equal(loaderCalls[0].leagueId,'39');
  assert.equal(loaderCalls[0].season,'2026');
  assert.equal(result.summaries.league.available,true);
  assert.equal(result.summaries.league.firstHalf.over05Pct,62);
  assert.equal(result.summaries.league.fullMatch.over05Pct,78);
});

test('getLiveHistoricalContext degrades honestly (never breaks the team/H2H context) when leagueId or season is missing',async()=>{
  const {getLiveHistoricalContext}=await load();
  const result=await getLiveHistoricalContext({},{fixtureId:1,homeTeamId:'api-football:team:1',awayTeamId:'api-football:team:2'},{
    nowMs:Date.parse('2026-08-31T12:00:00Z'),
    internalContextReader:async()=>null,
    leagueAggregateLoader:async()=>{throw new Error('must not be called without a leagueId+season');}
  });
  assert.equal(result.summaries.league.available,false);
  assert.equal(result.summaries.league.reason,'LEAGUE_ID_OR_SEASON_MISSING');
});

test('WINDOW_SIZES carries a real 49-match window alongside the pre-existing sizes, populated only once >=49 real outcomes exist',async()=>{
  const {WINDOW_SIZES,windowSummaries,teamMetrics}=await load();
  assert.ok(WINDOW_SIZES.includes(49));
  // Still every pre-existing size -- 49 is additive, never a replacement.
  assert.deepEqual([...WINDOW_SIZES].sort((a,b)=>a-b),[10,25,49,50,100,250,500,1000]);
  const outcome=(win)=>({isHome:true,forGoals:win?2:0,againstGoals:win?0:1,result:win?'W':'L',scored:true,conceded:!win,cleanSheet:win,btts:false,totalGoals:win?2:1});
  const fewOutcomes=Array.from({length:30},()=>outcome(true));
  const windowsFew=windowSummaries(fewOutcomes,teamMetrics);
  assert.equal(windowsFew.last25.matches,25);
  assert.equal(windowsFew.last49,undefined,'below 49 real outcomes must never populate a last49 window');
  const fullOutcomes=Array.from({length:60},(_,i)=>outcome(i%2===0));
  const windowsFull=windowSummaries(fullOutcomes,teamMetrics);
  assert.equal(windowsFull.last49.matches,49);
  assert.equal(windowsFull.last50.matches,50);
});

test('getLiveHistoricalContext never lets a league-lookup failure break the primary team/H2H result',async()=>{
  const {getLiveHistoricalContext}=await load();
  const result=await getLiveHistoricalContext({},{fixtureId:1,homeTeamId:'api-football:team:1',awayTeamId:'api-football:team:2',leagueId:39,season:2026},{
    nowMs:Date.parse('2026-08-31T12:00:00Z'),
    internalContextReader:async()=>null,
    leagueAggregateLoader:async()=>{throw new Error('warehouse read failed');}
  });
  assert.equal(result.summaries.league.available,false);
  assert.equal(result.summaries.league.reason,'LEAGUE_AGGREGATE_CONTEXT_FAILED');
  assert.equal(result.blockers[0],'LIVE_HISTORICAL_CONTEXT_LOCAL_MISS');
});