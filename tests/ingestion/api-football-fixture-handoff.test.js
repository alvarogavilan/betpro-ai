const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeFeed } = require('../../src/ingestion/feed-pipeline');
const { embeddedExactFixture, joinIntelligenceEvidence, resolveFixture } = require('../../src/intelligence/intelligence-evidence-join');

function response(rows,status=200){return{ok:status>=200&&status<300,status,json:async()=>({response:rows})};}
function fixtureRow(id,homeId,home,awayId,away,date,status='NS',homeGoals=null,awayGoals=null){
  return{
    fixture:{id,date,status:{short:status},venue:{name:'Verified Ground'},referee:'Verified Referee'},
    league:{id:10,name:'Verified League',season:2026},
    teams:{home:{id:homeId,name:home},away:{id:awayId,name:away}},
    goals:{home:homeGoals,away:awayGoals}
  };
}
function marketOdds(timestamp){
  const prices={Bet365:[2.1,3.2,3.4],'Winamax FR':[2.08,3.22,3.45],Pinnacle:[2.12,3.18,3.48]};
  return Object.entries(prices).flatMap(([bookmaker,values])=>['home','draw','away'].map((selection,index)=>({market:'match_winner',selection,decimalOdd:values[index],bookmaker,timestamp})));
}
function apiEnv(){return{BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'};}

test('normalization and market consensus preserve the validated API-Football fixture identity',()=>{
  const now=Date.now(),timestamp=new Date(now-60*1000).toISOString(),kickoff=new Date(now+60*60*1000).toISOString();
  const embedded=fixtureRow(1589418,2240,'Mjallby AIF',667,'Lincoln Red Imps FC',kickoff);
  const raw={source:'cross-provider',fetchedAt:timestamp,events:[{
    id:'event-1',sport:'football',competition:'Champions League Qualifying',startsAt:kickoff,
    homeTeam:'Mjallby AIF',awayTeam:'Lincoln Red Imps',status:'scheduled',apiFootballFixture:embedded,odds:marketOdds(timestamp)
  }]};
  const result=normalizeFeed(raw,{requireRealMetrics:true});
  assert.equal(result.accepted.length,3);
  assert.equal(result.accepted.every(item=>item.apiFootballFixture?.fixture?.id===1589418),true);
  assert.equal(result.accepted.every(item=>item.consensusTrace?.validBookmakers===3),true);
});

test('embedded exact fixture eliminates duplicate identity discovery while preserving evidence calls',async()=>{
  const kickoff='2026-07-21T16:00:00.000Z';
  const embedded=fixtureRow(1589418,2240,'Mjallby AIF',667,'Lincoln Red Imps FC',kickoff);
  const opportunity={eventId:'event-1',homeTeam:'Mjallby AIF',awayTeam:'Lincoln Red Imps',kickoff,market:'match_winner',selection:'home',modelProbabilityPct:55,fairOdd:1.82,expectedValue:5,expectedEdge:3,apiFootballFixture:embedded,availableOdds:[{bookmaker:'Bet365',decimalOdd:2.1,quoteTimestamp:'2026-07-20T21:20:00.000Z'},{bookmaker:'Winamax FR',decimalOdd:2.08,quoteTimestamp:'2026-07-20T21:20:00.000Z'},{bookmaker:'Pinnacle',decimalOdd:2.12,quoteTimestamp:'2026-07-20T21:20:00.000Z'}],bet365Reference:{bookmaker:'Bet365',decimalOdd:2.1,quoteTimestamp:'2026-07-20T21:20:00.000Z'},consensusTrace:{model:'market-consensus-v1'}};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push({path:parsed.pathname,params:Object.fromEntries(parsed.searchParams)});
    if(parsed.pathname.endsWith('/fixtures/headtohead'))return response([fixtureRow(3,2240,'Mjallby AIF',667,'Lincoln Red Imps FC','2025-07-21T16:00:00.000Z','FT',2,1)]);
    if(parsed.pathname.endsWith('/fixtures')&&parsed.searchParams.get('team')==='2240')return response([fixtureRow(1,2240,'Mjallby AIF',900,'Other','2026-07-10T16:00:00.000Z','FT',2,0)]);
    if(parsed.pathname.endsWith('/fixtures')&&parsed.searchParams.get('team')==='667')return response([fixtureRow(2,901,'Other',667,'Lincoln Red Imps FC','2026-07-11T16:00:00.000Z','FT',0,1)]);
    throw new Error(`unexpected_identity_lookup:${url}`);
  };
  const result=await joinIntelligenceEvidence([opportunity],apiEnv(),fetchImpl);
  assert.equal(result.metrics.joined,1);
  assert.equal(result.metrics.failed,0);
  assert.equal(result.opportunities[0].historicalContext.fixtureId,1589418);
  assert.equal(result.opportunities[0].intelligenceEvidence.resolution.method,'embedded_exact_fixture');
  assert.equal(result.opportunities[0].intelligenceEvidence.resolution.revalidated,true);
  assert.equal(calls.length,3);
  assert.equal(calls.some(call=>call.params.date),false);
  assert.equal(calls.some(call=>call.path.endsWith('/teams')),false);
});

test('reversed embedded fixture is rejected and cannot bypass normal resolution',async()=>{
  const kickoff='2026-07-21T16:00:00.000Z';
  const opportunity={homeTeam:'Mjallby AIF',awayTeam:'Lincoln Red Imps',kickoff,apiFootballFixture:fixtureRow(1589418,667,'Lincoln Red Imps FC',2240,'Mjallby AIF',kickoff)};
  assert.equal(embeddedExactFixture(opportunity),null);
  let calls=0;
  await assert.rejects(resolveFixture(opportunity,apiEnv(),async()=>{calls++;return response([]);}),/api_football_fixture_match_not_found/);
  assert.ok(calls>=3);
});
