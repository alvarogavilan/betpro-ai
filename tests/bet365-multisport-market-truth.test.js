'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../src/ingestion/bet365-multisport-market-truth.js');

test('normalizes basketball player points and quarter totals without football assumptions',()=>{
  const payload={sport:'basketball',id:'nba-1',updatedAt:'2026-09-06T22:00:00Z',bookmakers:{Bet365:[
    {name:'Player Points',odds:[{player:'Jayson Tatum',selection:'Over',line:28.5,odds:1.90},{player:'Jayson Tatum',selection:'Under',line:28.5,odds:1.90}]},
    {name:'1st Quarter Total',odds:[{selection:'Over',line:55.5,odds:1.87},{selection:'Under',line:55.5,odds:1.95}]}
  ]}};
  const q=m.normalizeMarketInventory(payload);
  assert.equal(q.length,4);
  assert.ok(q.some(x=>x.sport==='basketball'&&x.scope==='player'&&x.player==='Jayson Tatum'&&x.line===28.5));
  assert.ok(q.some(x=>x.period==='first_quarter'&&x.family==='total'));
});

test('normalizes tennis set and game scoped markets',()=>{
  const payload={sport:'tennis',id:'tennis-1',bookmakers:{Bet365:[
    {name:'1st Set Winner',odds:[{selection:'Player A',odds:1.72},{selection:'Player B',odds:2.10}]},
    {name:'Game 5 Winner',odds:[{selection:'Player A',odds:1.80},{selection:'Player B',odds:1.90}]}
  ]}};
  const q=m.normalizeMarketInventory(payload);
  assert.ok(q.some(x=>x.period==='first_set'));
  assert.ok(q.some(x=>x.period==='game_5'));
});

test('preserves team and player entity identity for sportsbook props',()=>{
  const payload={sport:'football',id:'bot-pal',bookmakers:{Bet365:[
    {name:'Team Shots on Target',odds:[{team:'Botafogo',selection:'Over',line:5.5,odds:2.10}]},
    {name:'Player Shots on Target',odds:[{player:'Alvaro Montoro',selection:'2+',line:2,odds:2.10}]}
  ]}};
  const q=m.normalizeMarketInventory(payload);
  assert.ok(q.some(x=>x.team==='Botafogo'&&x.family==='team_shots_on_target'));
  assert.ok(q.some(x=>x.player==='Alvaro Montoro'&&x.family==='player_shots_on_target'));
});

test('coverage summary is sport agnostic',()=>{
  const summary=m.coverageSummary([
    {sport:'mma',family:'method_of_victory',period:'full_event',player:'Fighter A'},
    {sport:'basketball',family:'player_points',period:'full_event',player:'Player B'}
  ]);
  assert.deepEqual(new Set(summary.sports_seen),new Set(['mma','basketball']));
  assert.equal(summary.players_seen,2);
});
