const test=require('node:test');
const assert=require('node:assert/strict');
const {replayClocks,buildReplayTasks,shardTasks,aggregateReplayResults}=require('../../src/intelligence/as-of-replay-batch');

test('replay clocks produce bounded prematch walk-forward windows',()=>{
  const event={eventId:'e1',kickoff:'2026-09-10T20:00:00Z'};
  const clocks=replayClocks(event,[7*24*3600e3,24*3600e3,3600e3]);
  assert.deepEqual(clocks,['2026-09-03T20:00:00.000Z','2026-09-09T20:00:00.000Z','2026-09-10T19:00:00.000Z']);
});

test('mass replay task builder expands events x windows x markets x versions deterministically',()=>{
  const events=[{eventId:'e1',kickoff:'2026-09-10T20:00:00Z'}];
  const targetsByEvent={e1:[{market:'Corners',selection:'Sevilla',line:null},{market:'Total Goals',selection:'Over',line:2.5}]};
  const tasks=buildReplayTasks({events,targetsByEvent,windowsMs:[3600e3,15*60e3],modelVersions:['m1','m2'],configVersions:['c1']});
  assert.equal(tasks.length,8);
  assert.equal(new Set(tasks.map(x=>x.taskId)).size,8);
});

test('shards are disjoint and cover the original task set',()=>{
  const tasks=Array.from({length:100},(_,i)=>({taskId:String(i)}));
  const a=shardTasks(tasks,0,4),b=shardTasks(tasks,1,4),c=shardTasks(tasks,2,4),d=shardTasks(tasks,3,4);
  const ids=[...a,...b,...c,...d].map(x=>x.taskId);
  assert.equal(ids.length,100);
  assert.equal(new Set(ids).size,100);
});

test('aggregate profitability uses archived decimal quote and flat one-unit stakes',()=>{
  const rows=[
    {target:{market:'Corners'},decision:{action:'PICK',priceState:'PRICED',quote:{price:2.5},settlement:{outcome:'WON'}}},
    {target:{market:'Corners'},decision:{action:'PICK',priceState:'PRICED',quote:{price:1.8},settlement:{outcome:'LOST'}}},
    {target:{market:'Goals'},decision:{action:'NO_PICK',priceState:'PRICED',quote:{price:2.0},settlement:{outcome:'WON'}}}
  ];
  const agg=aggregateReplayResults(rows);
  assert.equal(agg.evaluations,3);
  assert.equal(agg.picks,2);
  assert.equal(agg.noPicks,1);
  assert.equal(agg.staked,2);
  assert.equal(agg.profitUnits,0.5);
  assert.equal(agg.roi,0.25);
});
