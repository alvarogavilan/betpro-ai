import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyExactBet365Quote } from '../../src/operations/bet365-exact-quote-gate.js';

class MemoryKV{constructor(entries=[]){this.map=new Map(entries);}async get(k){return this.map.get(k)??null;}async put(k,v){this.map.set(k,v);}}
const NOW='2026-09-07T10:00:00.000Z';
function env(){
  const eventId='getafe-celta';
  const index={schemaVersion:1,updatedAt:NOW,events:[{eventId,homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',startsAt:'2026-09-07T17:00:00.000Z',capturedAt:NOW,marketCount:1}]};
  const snap={schemaVersion:1,source:'odds-api.io',bookmaker:'Bet365',sport:'football',eventId,homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',startsAt:'2026-09-07T17:00:00.000Z',capturedAt:NOW,payloadUpdatedAt:NOW,marketCount:1,markets:[{name:'Asian Handicap',updatedAt:NOW,odds:[{selection:'Getafe CF -0.5',line:-0.5,odds:1.80},{selection:'RC Celta de Vigo +0.5',line:0.5,odds:2.05}]}]};
  return{LIVE_KV:new MemoryKV([
    ['operations:bet365-football-raw-mirror:index:v1',JSON.stringify(index)],
    [`operations:bet365-football-raw-mirror:event:v1:${encodeURIComponent(eventId)}`,JSON.stringify(snap)]
  ])};
}

test('exact Bet365 candidate line and price passes',async()=>{
  const result=await verifyExactBet365Quote(env(),{fixtureId:'getafe-celta',homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',kickoff:'2026-09-07T17:00:00.000Z',market:'asian_handicap',selection:'away',line:0.5,odds:2.05},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,true);
  assert.equal(result.verified.line,0.5);
  assert.equal(result.verified.decimalOdd,2.05);
});

test('Celta +0.25 is blocked when Bet365 mirror has Celta +0.50',async()=>{
  const result=await verifyExactBet365Quote(env(),{fixtureId:'getafe-celta',homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',kickoff:'2026-09-07T17:00:00.000Z',market:'asian_handicap',selection:'away',line:0.25,odds:2.75},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND']);
});

test('same line but stale/wrong candidate odds is blocked',async()=>{
  const result=await verifyExactBet365Quote(env(),{fixtureId:'getafe-celta',homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',kickoff:'2026-09-07T17:00:00.000Z',market:'asian_handicap',selection:'away',line:0.5,odds:2.75},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_EXACT_ODD_MISMATCH']);
});
