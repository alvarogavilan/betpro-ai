import test from 'node:test';
import assert from 'node:assert/strict';
import { observations, fingerprint, settleLiveObservations } from '../../src/operations/live-observation-learning.js';
import { writeLiveAuditRecord } from '../../src/operations/live-daily-audit-ledger.js';

function memoryKv(){
 const rows=new Map();
 return{
  rows,
  async get(key){return rows.get(key)??null;},
  async put(key,value){rows.set(key,value);},
  async list({prefix}){return{keys:[...rows.keys()].filter(key=>key.startsWith(prefix)).map(name=>({name})),list_complete:true};}
 };
}

test('learning observations are prospectively frozen and deduplicated by exact market identity',()=>{
 const prediction={market:'total_goals',selection:'over',line:2.5,period:'live',odds:1.82,modelProbability:0.51,edge:-0.039,expectedValue:-0.071,selectionEligible:false};
 const records=[
  {at:'2026-09-02T02:33:00Z',blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',candidates:[{fixtureId:'1549758',frozenPredictions:[prediction]}]},
  {at:'2026-09-02T02:34:00Z',blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',candidates:[{fixtureId:'1549758',frozenPredictions:[{...prediction,odds:1.90}]}]}
 ];
 const rows=observations(records);
 assert.equal(rows.length,1);
 assert.equal(rows[0].odds,1.82);
 assert.equal(rows[0].observedAt,'2026-09-02T02:33:00Z');
 assert.equal(rows[0].fingerprint,fingerprint(rows[0]));
});

test('legacy exact-market audit is settled without inventing a missing probability',async()=>{
 const LIVE_KV=memoryKv(),nowMs=Date.parse('2026-09-02T14:33:00Z');
 const audit={type:'fast',at:'2026-09-02T13:00:00Z',blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',candidates:[{fixtureId:'1549758',verifiedExactMarkets:[{market:'total_goals',selection:'over',line:2.5,period:'live'}]}]};
 await writeLiveAuditRecord({LIVE_KV},audit,nowMs);
 const result=await settleLiveObservations(
  {LIVE_KV,BETPRO_API_FOOTBALL_KEY:'test'},
  {nowMs,requestRows:async()=>[{fixture:{id:1549758,status:{short:'FT'}},goals:{home:2,away:1}}]}
 );

 assert.equal(result.settled,1);
 const outcomes=[...LIVE_KV.rows.entries()].filter(([key])=>key.startsWith('betpro:live-observation:outcome:v1:')).map(([,value])=>JSON.parse(value));
 assert.equal(outcomes.length,1);
 assert.equal(outcomes[0].modelProbability,null);
 assert.equal(outcomes[0].brierScore,null);
 assert.deepEqual(outcomes[0].rejectionReasons,['LEGACY_OBSERVATION_PROBABILITY_NOT_PERSISTED']);
 assert.match(outcomes[0].reason,/3 goles/);
});
