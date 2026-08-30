const test=require('node:test');
const assert=require('node:assert/strict');

function fixture(id,date,homeId,awayId,htHome,htAway,ftHome=htHome,ftAway=htAway){return{canonicalId:`api-football:fixture:${id}`,date,homeTeamId:`api-football:team:${homeId}`,awayTeamId:`api-football:team:${awayId}`,goals:{home:ftHome,away:ftAway},score:{halftime:{home:htHome,away:htAway}}};}

test('first-half evidence uses broad team samples independently of small H2H',async()=>{
  const history=await import('../src/intelligence/live-historical-context.js');
  const home=[];const away=[];
  for(let i=0;i<40;i++)home.push(fixture(1000+i,new Date(Date.UTC(2026,0,1+i)).toISOString(),'10',String(100+i),i%5===0?0:1,i%3===0?1:0,2,1));
  for(let i=0;i<36;i++)away.push(fixture(2000+i,new Date(Date.UTC(2026,1,1+i)).toISOString(),String(200+i),'20',i%4===0?0:1,i%2===0?1:0,1,1));
  const homeSummary=history.summarizeFirstHalf(home,'10');
  const awaySummary=history.summarizeFirstHalf(away,'20');
  assert.equal(homeSummary.matches,40);
  assert.equal(awaySummary.matches,36);
  assert.ok(homeSummary.over05Pct>70);
  assert.ok(awaySummary.over05Pct>70);
});

test('market evidence prioritizes current first-half shots and regular XI',async()=>{
  const mod=await import('../src/operations/ceo-live-candidate-feedback-v2.js');
  const roster={items:Array.from({length:11},(_,i)=>({canonicalId:`api-football:player:${i+1}`,name:`Titular ${i+1}`,statistics:[{games:{appearences:20,lineups:i<9?18:8,minutes:1400}}]}))};
  const lineups=[{team:{name:'Equipo Local'},formation:'4-2-3-1',startXI:Array.from({length:11},(_,i)=>({player:{id:i+1,name:`Titular ${i+1}`}}))}];
  const event={fixtureId:1,homeTeam:'Equipo Local',awayTeam:'Equipo Visitante',minute:31,radar:{period:'1H',values:{home:{shotsOnTarget:4,totalShots:9,xg:0.78,corners:3},away:{shotsOnTarget:2,totalShots:5,xg:0.41,corners:1}},momentumScore:69,signalCount:4,recommendedMarkets:[{market:'first_half_total_goals_live',selection:'over',period:'1h',evidence:{minute:31,totalShotsOnTarget:6,totalShots:14,totalXg:1.19,homeShotsOnTarget:4,awayShotsOnTarget:2}}]},liveHistoricalContext:{summaries:{firstHalf:{home:{matches:40,over05Pct:82.5,over15Pct:47.5,scoredPct:70,concededPct:42.5,recent10:{over05Pct:90}},away:{matches:36,over05Pct:77.8,over15Pct:41.7,scoredPct:61.1,concededPct:50,recent10:{over05Pct:80}}},home:{matches:40},away:{matches:36},headToHead:{matches:3}},currentFixture:{lineups},homeRoster:roster,awayRoster:null}};
  const candidate={fixtureId:'1',homeTeam:'Equipo Local',awayTeam:'Equipo Visitante',market:'first_half_total_goals_live',selection:'over',period:'1h',line:0.5};
  const evidence=mod.marketEvidence(event,candidate);
  assert.equal(evidence.live.totalShotsOnTarget,6);
  assert.equal(evidence.live.totalShots,14);
  assert.equal(evidence.firstHalf.home.matches,40);
  assert.equal(evidence.h2hMatches,3);
  assert.equal(evidence.current.homeLineup.matched,11);
  assert.equal(evidence.current.homeLineup.regular,9);
  assert.equal(evidence.current.homeLineup.regularPct,81.8);
  const message=mod.buildMessage(candidate,evidence);
  assert.match(message,/Tiros a puerta: <b>6<\/b>/);
  assert.match(message,/40 partidos/);
  assert.match(message,/H2H: <b>3<\/b>/);
  assert.match(message,/contexto secundario/);
  assert.match(message,/9 regulares/);
});
