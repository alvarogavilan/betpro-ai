import test from 'node:test';
import assert from 'node:assert/strict';
import { createBet365StreamTicket, consumeTicket, persistStreamMessage } from '../../src/operations/bet365-websocket-proxy.js';
import { readBet365FootballMirrorEvent } from '../../src/ingestion/bet365-football-raw-mirror.js';
import { readBet365OpeningEvent } from '../../src/ingestion/bet365-opening-market-ledger.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('stream ticket requires admin auth and is one-time',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv,BETPRO_ADMIN_TOKEN:'secret'};
  const denied=await createBet365StreamTicket(new Request('https://x/api/admin/bet365-websocket/ticket',{method:'POST'}),env);
  assert.equal(denied.status,401);
  const response=await createBet365StreamTicket(new Request('https://x/api/admin/bet365-websocket/ticket',{method:'POST',headers:{'x-admin-token':'secret'}}),env);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(typeof body.ticket,'string');
  assert.equal(await consumeTicket(env,body.ticket),true);
  assert.equal(await consumeTicket(env,body.ticket),false);
});

test('Bet365 websocket market message replaces raw mirror and feeds opening ledger',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv};
  const first=await persistStreamMessage(env,{type:'created',seq:10,id:'evt-stream',bookie:'Bet365',markets:[{name:'Totals',odds:[{hdp:2.5,over:'2.40',under:'1.57'}]}]},Date.parse('2026-09-07T00:00:00Z'));
  assert.equal(first.ok,true);
  const second=await persistStreamMessage(env,{type:'updated',seq:11,id:'evt-stream',bookie:'Bet365',markets:[{name:'Totals',odds:[{hdp:2.5,over:'2.05',under:'1.80'}]}]},Date.parse('2026-09-07T00:00:02Z'));
  assert.equal(second.ok,true);
  const mirror=await readBet365FootballMirrorEvent(env,'evt-stream');
  assert.equal(mirror.markets[0].odds[0].over,'2.05');
  const opening=await readBet365OpeningEvent(env,'evt-stream');
  assert.equal(opening.markets[0].opening.odds[0].over,'2.40');
  assert.equal(opening.markets[0].current.odds[0].over,'2.05');
  assert.equal(opening.markets[0].changeCount,1);
});

test('non-Bet365 websocket messages are ignored',async()=>{
  const result=await persistStreamMessage({LIVE_KV:new MemoryKV()},{type:'updated',id:'x',bookie:'Other',markets:[]},Date.now());
  assert.equal(result.ignored,true);
  assert.equal(result.reason,'NON_BET365_MESSAGE');
});
