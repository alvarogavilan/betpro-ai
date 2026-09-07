import assert from 'node:assert/strict';
import test from 'node:test';

class MemoryKV{constructor(){this.map=new Map();}async get(k){return this.map.get(k)??null;}async put(k,v){this.map.set(k,v);}}
function response(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});}

test('esports prematch mirror keeps only future non-live Bet365 events inside horizon and persists raw markets',async()=>{
  const {runBet365EsportsPrematchMirror}=await import('../../src/operations/bet365-esports-prematch-mirror.js');
  const kv=new MemoryKV(),calls=[];
  const nowMs=Date.parse('2026-09-07T10:00:00.000Z');
  const fetchImpl=async input=>{
    const url=new URL(input);calls.push(url);
    if(url.pathname==='/v3/events')return response([
      {id:'p-1',sport:'esports',status:'prematch',home:'Belgium (DiamondeX)',away:'Germany (Vitinha)',date:'2026-09-07T10:30:00.000Z',league:{name:'Battle football - 8 min'}},
      {id:'live-1',sport:'esports',status:'live',home:'Live A',away:'Live B',date:'2026-09-07T10:05:00.000Z'},
      {id:'far-1',sport:'esports',status:'prematch',home:'Far A',away:'Far B',date:'2026-09-09T20:00:00.000Z'}
    ]);
    if(url.pathname==='/v3/odds/multi')return response([{id:'p-1',bookmakers:{Bet365:[{name:'Total Goals',odds:[{selection:'Over 5.5',line:5.5,odd:1.74},{selection:'Under 5.5',line:5.5,odd:1.95}]}]}}]);
    return response({},404);
  };
  const result=await runBet365EsportsPrematchMirror({LIVE_KV:kv,BETPRO_ODDS_API_IO_KEY:'k'},{fetchImpl,nowMs,limit:20,horizonHours:24});
  assert.equal(result.ok,true);
  assert.equal(result.eventsDiscovered,3);
  assert.equal(result.eventsEligible,1);
  assert.equal(result.eventsPersisted,1);
  assert.equal(result.eventSummaries[0].homeTeam,'Belgium (DiamondeX)');
  assert.equal(result.eventSummaries[0].awayTeam,'Germany (Vitinha)');
  assert.equal(result.pickGenerationEnabled,false);
  assert.ok(calls.some(url=>url.pathname==='/v3/events'&&url.searchParams.get('bookmaker')==='Bet365'));
  assert.ok(calls.some(url=>url.pathname==='/v3/odds/multi'&&url.searchParams.get('eventIds')==='p-1'));
});

test('esports prematch mirror fails closed without provider key',async()=>{
  const {runBet365EsportsPrematchMirror}=await import('../../src/operations/bet365-esports-prematch-mirror.js');
  const result=await runBet365EsportsPrematchMirror({LIVE_KV:new MemoryKV()},{nowMs:Date.parse('2026-09-07T10:00:00.000Z')});
  assert.equal(result.ok,false);
  assert.equal(result.reason,'BETPRO_ODDS_API_IO_KEY_MISSING');
  assert.equal(result.eventsPersisted,0);
});
