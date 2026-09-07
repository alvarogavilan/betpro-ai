const test=require('node:test');
const assert=require('node:assert/strict');
const lab=require('../../src/intelligence/mass-replay-task-space');

const event={eventId:'cruz-azul-001',homeTeam:'Cruz Azul',awayTeam:'Pumas',kickoff:'2026-01-10T20:00:00Z'};
const targetsByEvent={'cruz-azul-001':Array.from({length:10},(_,i)=>({market:'TOTALS',selection:i%2?'OVER':'UNDER',line:1.5+i*0.25,period:'full_match'}))};

test('counts replay space without materializing task objects',()=>{
  const models=Array.from({length:100},(_,i)=>`m${i}`);
  const configs=Array.from({length:100},(_,i)=>`c${i}`);
  const plan=lab.buildTeamReplayPlan({teamName:'Cruz Azul',events:[event],targetsByEvent,modelVersions:models,configVersions:configs});
  // 1 event x 6 default clocks x 10 targets x 100 models x 100 configs = 600,000 evaluations.
  assert.equal(plan.evaluations,600000);
  assert.equal(plan.materializesTasks,false);
  assert.equal(plan.taskSpace,'lazy_indexed_v1');
});

test('can declare more than two million evaluations without allocating them',()=>{
  const events=Array.from({length:4},(_,i)=>({...event,eventId:`cruz-azul-${i}`,kickoff:`2026-01-${String(10+i).padStart(2,'0')}T20:00:00Z`}));
  const targets=Object.fromEntries(events.map(item=>[item.eventId,targetsByEvent['cruz-azul-001']]));
  const models=Array.from({length:100},(_,i)=>`m${i}`);
  const configs=Array.from({length:100},(_,i)=>`c${i}`);
  const plan=lab.buildTeamReplayPlan({teamName:'Cruz Azul',events,targetsByEvent:targets,modelVersions:models,configVersions:configs});
  assert.equal(plan.evaluations,2400000);
  assert.equal(Object.prototype.hasOwnProperty.call(plan,'tasks'),false);
});

test('indexed access and sharding are deterministic',()=>{
  const input={events:[event],targetsByEvent,modelVersions:['m1','m2'],configVersions:['c1','c2']};
  const first=lab.replayTaskAtIndex(input,0);
  const again=lab.replayTaskAtIndex(input,0);
  assert.equal(first.taskId,again.taskId);
  assert.equal(first.event.eventId,'cruz-azul-001');
  const shard=[...lab.iterateReplayTasks(input,{shardIndex:1,shardCount:3,limit:5})];
  assert.equal(shard.length,5);
  assert.ok(shard.every(row=>row.globalIndex%3===1));
});

test('team filter excludes unrelated events',()=>{
  const other={eventId:'other',homeTeam:'America',awayTeam:'Pumas',kickoff:'2026-01-12T20:00:00Z'};
  assert.deepEqual(lab.teamFocusedEvents([event,other],'Cruz Azul').map(x=>x.eventId),['cruz-azul-001']);
});
