import test from 'node:test';
import assert from 'node:assert/strict';
import {periodBlock,tableTennisPointHistory,persistFamily} from '../../src/operations/rapid-sports-settled-backfill.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.has(key)?this.map.get(key):null;}
  async put(key,value){this.map.set(key,String(value));}
}

test('tableTennisPointHistory sums only explicit settled p1..pN set scores',()=>{
  const event={scores:{periods:{
    p1:{home:11,away:8},p2:{home:9,away:11},p3:{home:11,away:6},p4:{home:11,away:7},
    ft:{home:3,away:1}
  }}};
  assert.equal(periodBlock(event),event.scores.periods);
  assert.deepEqual(tableTennisPointHistory(event),{
    sets:[
      {key:'p1',home:11,away:8,total:19},
      {key:'p2',home:9,away:11,total:20},
      {key:'p3',home:11,away:6,total:17},
      {key:'p4',home:11,away:7,total:18}
    ],
    homePoints:42,awayPoints:32,totalPoints:74,source:'EXPLICIT_SETTLED_PERIOD_SCORES'
  });
});

test('point history fails closed for missing, incomplete or non-point period shapes',()=>{
  assert.equal(tableTennisPointHistory({scores:{periods:{ft:{home:3,away:1}}}}),null);
  assert.equal(tableTennisPointHistory({scores:{periods:{p1:{home:3,away:1},p2:{home:2,away:1},p3:{home:3,away:0}}}}),null);
  assert.equal(tableTennisPointHistory({scores:{periods:{p1:{home:11,away:8},p2:{home:9,away:11}}}}),null);
});

test('TABLE_TENNIS persistence exposes real point history to loadSettled through normalized KV record',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv};
  const event={id:'tt-points-1',status:'settled',home:'A',away:'B',league:{name:'Setka Cup'},date:'2026-09-10T10:00:00Z',scores:{home:3,away:1,periods:{p1:{home:11,away:8},p2:{home:9,away:11},p3:{home:11,away:6},p4:{home:11,away:7}}}};
  const result=await persistFamily(env,'TABLE_TENNIS','table-tennis',[event],Date.parse('2026-09-11T06:00:00Z'));
  assert.equal(result.usablePointHistories,1);
  const raw=JSON.parse(await kv.get('operations:rapid-sports-settled-backfill:v1:table_tennis:event:tt-points-1'));
  assert.equal(raw.pointHistoryAvailable,true);
  assert.equal(raw.normalized.pointHistory.totalPoints,74);
});
