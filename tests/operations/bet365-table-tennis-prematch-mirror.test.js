import test from 'node:test';
import assert from 'node:assert/strict';
import {runBet365TableTennisPrematchMirror} from '../../src/operations/bet365-table-tennis-prematch-mirror.js';

class MemoryKV{constructor(){this.map=new Map();}async get(k){return this.map.get(k)??null;}async put(k,v){this.map.set(k,v);}}

test('table tennis prematch mirror persists Bet365 event and participant ids',async()=>{
  const kv=new MemoryKV(),nowMs=Date.parse('2026-09-12T10:00:00.000Z'),calls=[];
  const fetchImpl=async url=>{calls.push(String(url));if(String(url).includes('/events?'))return new Response(JSON.stringify([{id:'tt1',date:'2026-09-12T11:00:00.000Z',status:'pending',home:'A',away:'B',homeId:'ha',awayId:'hb',league:{name:'Liga Pro'}}]),{status:200,headers:{'content-type':'application/json'}});return new Response(JSON.stringify([{id:'tt1',bookmakers:{Bet365:[{name:'Totals',odds:[{label:'Over 74.5',value:1.8}]}]}}]),{status:200,headers:{'content-type':'application/json'}});};
  const result=await runBet365TableTennisPrematchMirror({LIVE_KV:kv,BETPRO_ODDS_API_IO_KEY:'k'},{fetchImpl,nowMs,limit:20,horizonHours:24});
  assert.equal(result.ok,true);assert.equal(result.eventsPersisted,1);assert.equal(result.participantIdsObserved,2);assert.equal(calls.length,2);
  const raw=JSON.parse(await kv.get('operations:bet365-multisport-raw-mirror:v1:table-tennis:event:tt1'));
  assert.equal(raw.homeId,'ha');assert.equal(raw.awayId,'hb');
});
