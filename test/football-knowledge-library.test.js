const test=require('node:test');
const assert=require('node:assert/strict');
const { aggregateMatches,buildTeamProfile,validateMatch }=require('../src/knowledge/football-knowledge-library.js');

function source(reference){ return { provider:'licensed-provider',reference,observedAt:'2026-07-16T10:00:00Z',licensed:true }; }
function match(overrides={}){
  return { fixtureId:'m1',homeTeamId:'alpha-fc',awayTeamId:'beta-fc',kickoffAt:'2026-01-01T18:00:00Z',stats:{goalsHome:2,goalsAway:1,cornersHome:7,cornersAway:4,yellowCardsHome:2,yellowCardsAway:3,redCardsHome:0,redCardsAway:1,shotsHome:14,shotsAway:8,shotsOnTargetHome:6,shotsOnTargetAway:3},source:source('match:m1'),...overrides };
}

test('builds verified head-to-head totals and averages',()=>{
  const result=aggregateMatches([match(),match({fixtureId:'m2',homeTeamId:'beta-fc',awayTeamId:'alpha-fc',stats:{goalsHome:0,goalsAway:0,cornersHome:5,cornersAway:5,yellowCardsHome:1,yellowCardsAway:4,redCardsHome:0,redCardsAway:0,shotsHome:9,shotsAway:11,shotsOnTargetHome:2,shotsOnTargetAway:4},source:source('match:m2')})],'alpha-fc','beta-fc');
  assert.equal(result.ready,true);
  assert.equal(result.summary.meetings,2);
  assert.equal(result.summary.teamAWins,1);
  assert.equal(result.summary.draws,1);
  assert.equal(result.summary.cornersA,12);
  assert.equal(result.summary.yellowCardsA,6);
  assert.equal(result.averages.goalsA,1);
});

test('rejects match records without licensed provenance',()=>{
  const invalid=match({source:{provider:'provider',reference:'m1',observedAt:'2026-07-16T10:00:00Z',licensed:false}});
  const validation=validateMatch(invalid);
  assert.equal(validation.valid,false);
  assert.equal(validation.blockers.includes('SOURCE_LICENCE_NOT_CONFIRMED'),true);
  const result=aggregateMatches([invalid],'alpha-fc','beta-fc');
  assert.equal(result.ready,false);
  assert.equal(result.summary.meetings,0);
});

test('builds team and verified player profile',()=>{
  const result=buildTeamProfile({teamId:'alpha-fc',name:'Alpha FC',country:'ES',competitionIds:['league-1'],matches:[match()],players:[{playerId:'p1',name:'Player One',position:'FW',appearances:10,starts:8,minutes:720,goals:6,assists:3,shots:25,shotsOnTarget:14,yellowCards:1,redCards:0,injuryStatus:'available',source:source('player:p1')}]});
  assert.equal(result.ready,true);
  assert.equal(result.totals.matches,1);
  assert.equal(result.totals.wins,1);
  assert.equal(result.players.length,1);
  assert.equal(result.players[0].goals,6);
});

test('fails closed on incomplete mandatory match statistics',()=>{
  const incomplete=match({stats:{goalsHome:1,goalsAway:0,cornersHome:4,cornersAway:2,yellowCardsHome:1}});
  const result=buildTeamProfile({teamId:'alpha-fc',matches:[incomplete]});
  assert.equal(result.ready,false);
  assert.equal(result.blockers.includes('NO_VERIFIED_TEAM_MATCHES'),true);
  assert.equal(result.blockers.includes('REJECTED_UNVERIFIED_MATCH_RECORDS'),true);
});
