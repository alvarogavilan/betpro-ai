const test=require('node:test');
const assert=require('node:assert/strict');
const {putImmutable,readEventTimeline,validateRecord}=require('../src/intelligence/world-sports-immutable-archive');

function kv(){const m=new Map();return{async get(k){return m.get(k)||null;},async put(k,v){m.set(k,v);},m};}

test('archive is content addressed and idempotent',async()=>{
  const store=kv(),input={sourceId:'retrosheet',sport:'baseball',eventId:'game-1',dataClass:'games',availableAt:'2025-04-01T12:00:00Z',payload:{home:'A',away:'B',score:[3,2]}};
  const first=await putImmutable(store,{...input,ingestedAt:'2026-09-07T01:00:00Z'}),second=await putImmutable(store,{...input,ingestedAt:'2026-09-07T02:00:00Z'});
  assert.equal(first.persisted,true);
  assert.equal(second.idempotent,true);
  assert.equal(first.key,second.key);
  assert.equal(first.contentHash,second.contentHash);
});

test('as-of timeline never exposes facts available after replay clock',async()=>{
  const store=kv(),base={sourceId:'retrosheet',sport:'baseball',eventId:'game-2',dataClass:'games'};
  await putImmutable(store,{...base,availableAt:'2025-04-01T10:00:00Z',payload:{state:'scheduled'}});
  await putImmutable(store,{...base,availableAt:'2025-04-01T13:00:00Z',payload:{state:'final'}});
  const beforeFinal=await readEventTimeline(store,{sport:'baseball',eventId:'game-2',asOf:'2025-04-01T12:00:00Z'});
  assert.equal(beforeFinal.length,1);
  assert.equal(beforeFinal[0].payload.state,'scheduled');
});

test('generic open archive cannot pretend to support an unsupported sport or data class',()=>{
  assert.throws(()=>validateRecord({sourceId:'retrosheet',sport:'soccer',eventId:'x',dataClass:'games',availableAt:'2025-01-01T00:00:00Z'}),/SOURCE_SPORT_MISMATCH/);
  assert.throws(()=>validateRecord({sourceId:'retrosheet',sport:'baseball',eventId:'x',dataClass:'historical_odds',availableAt:'2025-01-01T00:00:00Z'}),/DATA_CLASS_UNSUPPORTED/);
});
