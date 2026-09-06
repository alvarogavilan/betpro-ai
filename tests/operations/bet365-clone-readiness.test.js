import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBet365CloneReadiness } from '../../src/operations/bet365-clone-readiness.js';
import { INDEX_KEY as MIRROR_INDEX_KEY, STATUS_KEY as MIRROR_STATUS_KEY } from '../../src/ingestion/bet365-football-raw-mirror.js';
import { STATUS_KEY as WS_STATUS_KEY } from '../../src/ingestion/odds-api-io-bet365-websocket-capability.js';
import { INDEX_KEY as OPENING_INDEX_KEY } from '../../src/ingestion/bet365-opening-market-ledger.js';

class MemoryKV{
  constructor(entries={}){this.map=new Map(Object.entries(entries));}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
const j=value=>JSON.stringify(value);

test('clone readiness fails closed when persisted evidence is absent',async()=>{
  const result=await buildBet365CloneReadiness({LIVE_KV:new MemoryKV()});
  assert.equal(result.cloneReady,false);
  assert.deepEqual(result.blockers,[
    'BET365_RAW_MIRROR_EMPTY_OR_UNPROVEN',
    'BET365_WEBSOCKET_UNPROVEN_OR_DISABLED',
    'BET365_OPENING_LEDGER_EMPTY_OR_UNPROVEN'
  ]);
});

test('REST data alone is not enough to declare the clone ready',async()=>{
  const kv=new MemoryKV({
    [MIRROR_INDEX_KEY]:j({updatedAt:'2026-09-07T00:00:00Z',events:[{eventId:'e1',marketCount:12}]}),
    [MIRROR_STATUS_KEY]:j({ok:true,finishedAt:'2026-09-07T00:00:00Z'})
  });
  const result=await buildBet365CloneReadiness({LIVE_KV:kv});
  assert.equal(result.evidence.rest.ready,true);
  assert.equal(result.cloneReady,false);
  assert.equal(result.blockers.includes('BET365_WEBSOCKET_UNPROVEN_OR_DISABLED'),true);
});

test('clone is ready only with real REST markets, proven websocket and opening ledger evidence',async()=>{
  const kv=new MemoryKV({
    [MIRROR_INDEX_KEY]:j({updatedAt:'2026-09-07T00:00:00Z',events:[{eventId:'e1',marketCount:12},{eventId:'e2',marketCount:8}]}),
    [MIRROR_STATUS_KEY]:j({ok:true,finishedAt:'2026-09-07T00:00:00Z'}),
    [WS_STATUS_KEY]:j({ok:true,enabled:true,checkedAt:'2026-09-07T00:00:01Z',latencyMs:80,marketsRequested:['ML','Totals']}),
    [OPENING_INDEX_KEY]:j({updatedAt:'2026-09-07T00:00:02Z',events:[{eventId:'e1',marketCount:12}]})
  });
  const result=await buildBet365CloneReadiness({LIVE_KV:kv});
  assert.equal(result.cloneReady,true);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.evidence.rest.events,2);
  assert.equal(result.evidence.rest.totalMarkets,20);
  assert.equal(result.evidence.websocket.ready,true);
  assert.equal(result.evidence.openings.ready,true);
});
