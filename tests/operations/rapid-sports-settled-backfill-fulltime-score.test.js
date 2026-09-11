import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvedScore,scoreUsable,persistFamily} from '../../src/operations/rapid-sports-settled-backfill.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.has(key)?this.map.get(key):null;}
  async put(key,value){this.map.set(key,String(value));}
}

test('settled rapid history accepts an explicit periods.ft score and feeds it into normalized history',async()=>{
  const event={
    id:'tt-ft-1',status:'settled',home:'Player A',away:'Player B',
    league:{name:'Setka Cup'},date:'2026-09-10T12:00:00Z',
    periods:{ft:{home:3,away:1}}
  };
  assert.deepEqual(resolvedScore(event),{home:3,away:1,total:4});
  assert.equal(scoreUsable(event),true);

  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const result=await persistFamily(env,'TABLE_TENNIS','table-tennis',[event],Date.parse('2026-09-11T06:00:00Z'));
  assert.equal(result.usableScores,1);

  const raw=JSON.parse(await kv.get('operations:rapid-sports-settled-backfill:v1:table_tennis:event:tt-ft-1'));
  assert.equal(raw.scoreUsable,true);
  assert.deepEqual(raw.normalized.score,{home:3,away:1,total:4});
});

test('settled rapid history remains fail-closed when no explicit score exists',()=>{
  const event={id:'missing-score',status:'settled',home:'A',away:'B'};
  assert.equal(resolvedScore(event),null);
  assert.equal(scoreUsable(event),false);
});
