import test from 'node:test';
import assert from 'node:assert/strict';
import { observations, fingerprint, settleLiveObservations, shadowObservations, liveLearningStatus } from '../../src/operations/live-observation-learning.js';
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


test('unpublished genuine Bet365 LIVE Shadow records are retained as observational evidence',()=>{
 const rows=shadowObservations([
  {recordId:'s1',fixtureId:'900',market:'total_goals',selection:'over',odds:1.75,observedAt:'2026-09-02T12:00:00Z',state:'SHADOW_PENDING_HUMAN_REVIEW',publication:{live:true,status:'live',bet365Verified:true,market:'total_goals',selection:'over',line:2.5,period:'live',modelProbability:0.62,edge:0.048,expectedValue:0.085},telegram:{notificationStatus:'NOTIFICATION_FAILED',lastNotificationError:'TELEGRAM_SEND_FAILED'}},
  {recordId:'s2',fixtureId:'901',market:'total_goals',selection:'over',odds:1.80,observedAt:'2026-09-02T12:00:00Z',publication:{live:true,bet365Verified:false}}
 ]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].fixtureId,'900');
 assert.equal(rows[0].observationSource,'shadow_ledger_unpublished');
 assert.equal(rows[0].blocker,'TELEGRAM_SEND_FAILED');
 assert.equal(rows[0].modelProbability,0.62);
});

test('Shadow observation backfill obtains official result and explanation without publishing',async()=>{
 const LIVE_KV=memoryKv(),nowMs=Date.parse('2026-09-02T15:10:00Z');
 LIVE_KV.rows.set('betpro:shadow:picks:s1',JSON.stringify({recordId:'s1',fixtureId:'900',market:'total_goals',selection:'over',odds:1.75,observedAt:'2026-09-02T12:00:00Z',state:'SHADOW_PENDING_HUMAN_REVIEW',publication:{live:true,status:'live',bet365Verified:true,market:'total_goals',selection:'over',line:2.5,period:'live',modelProbability:0.62},telegram:{notificationStatus:'NOT_ATTEMPTED'}}));
 const result=await settleLiveObservations({LIVE_KV,BETPRO_API_FOOTBALL_KEY:'test'},{nowMs,requestRows:async()=>[{fixture:{id:900,status:{short:'FT'}},goals:{home:2,away:1}}]});
 assert.equal(result.shadowObservations,1);
 assert.equal(result.settled,1);
 const outcome=[...LIVE_KV.rows.entries()].find(([key])=>key.startsWith('betpro:live-observation:outcome:v1:'));
 assert.ok(outcome);
 const value=JSON.parse(outcome[1]);
 assert.equal(value.outcome,'WON');
 assert.equal(value.published,false);
 assert.equal(value.observationSource,'shadow_ledger_unpublished');
 assert.match(value.reason,/3 goles/);
});

test('learning status reports flat-stake return without presenting observations as published picks',async()=>{
 const LIVE_KV=memoryKv();
 LIVE_KV.rows.set('betpro:live-observation:outcome:v1:won',JSON.stringify({settled:true,outcome:'WON',odds:1.75,settledAt:'2026-09-02T12:00:00Z'}));
 LIVE_KV.rows.set('betpro:live-observation:outcome:v1:lost',JSON.stringify({settled:true,outcome:'LOST',odds:1.90,settledAt:'2026-09-02T13:00:00Z'}));
 LIVE_KV.rows.set('betpro:live-observation:outcome:v1:void',JSON.stringify({settled:true,outcome:'VOID',odds:1.80,settledAt:'2026-09-02T14:00:00Z'}));
 const status=await liveLearningStatus({LIVE_KV});
 assert.deepEqual(status.outcomes,{WON:1,LOST:1,VOID:1});
 assert.equal(status.unitStakePerformance.stakeEuros,3);
 assert.equal(status.unitStakePerformance.grossReturnEuros,2.75);
 assert.equal(status.unitStakePerformance.netProfitEuros,-0.25);
 assert.equal(status.unitStakePerformance.finalReturnPerEuroStaked,0.916667);
 assert.equal(status.unitStakePerformance.netProfitPerEuroStaked,-0.083333);
 assert.equal(status.safety.published,false);
 assert.equal(status.safety.scope,'UNPUBLISHED_OBSERVATIONAL_EVIDENCE_ONLY');
});
