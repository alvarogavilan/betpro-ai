'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../src/ingestion/bet365-raw-market-mirror.js');

function kv(){const map=new Map();return{map,async get(k){return map.get(k)??null;},async put(k,v){map.set(k,v);}};}

const payload={id:'bot-pal',sport:{slug:'football'},league:{name:'Brazil - Serie A'},home:'Botafogo',away:'Palmeiras',updatedAt:'2026-09-06T21:37:00Z',bookmakers:{Bet365:[
  {name:'Equipo - Remates a puerta',updatedAt:'2026-09-06T21:37:00Z',odds:[{team:'Botafogo',hdp:5.5,over:'2.10',under:'1.66'}]},
  {name:'Jugador - Remates a puerta',updatedAt:'2026-09-06T21:37:00Z',odds:[{player:'Alvaro Montoro',selection:'2+',odds:'2.10'}]},
  {name:'Próximos 10 minutos (10:00 - 19:59)',group:'Goles',odds:[{hdp:0.5,over:'3.75',under:'1.25'}]},
  {name:'Método del 1º gol',odds:[{selection:'Tiro',odds:'1.53'},{selection:'De cabeza',odds:'6.00'}]}
]}};

test('persists every Bet365 market without taxonomy loss',async()=>{
  const store=kv();
  const out=await m.persistRawBet365Payload({LIVE_KV:store},payload,{nowMs:Date.parse('2026-09-06T21:37:01Z')});
  assert.equal(out.marketCount,4);
  assert.deepEqual(out.rawMarketNames,['Equipo - Remates a puerta','Jugador - Remates a puerta','Próximos 10 minutos (10:00 - 19:59)','Método del 1º gol']);
  const saved=JSON.parse(store.map.get(out.key));
  assert.equal(saved.markets.length,4);
  assert.equal(saved.markets[2].group,'Goles');
  assert.equal(saved.markets[3].odds[1].selection,'De cabeza');
});

test('detects exact raw market changes but keeps full snapshot',async()=>{
  const store=kv();
  const first=await m.persistRawBet365Payload({LIVE_KV:store},payload);
  const same=await m.persistRawBet365Payload({LIVE_KV:store},payload);
  assert.equal(first.changed,true);
  assert.equal(same.changed,false);
  const changed=structuredClone(payload);
  changed.bookmakers.Bet365[0].odds[0].over='2.20';
  const third=await m.persistRawBet365Payload({LIVE_KV:store},changed);
  assert.equal(third.changed,true);
  assert.equal(third.snapshot.marketCount,4);
});

test('maintains a bounded cross-sport event index',async()=>{
  const store=kv();
  await m.persistRawBet365Payload({LIVE_KV:store},payload);
  const tennis={id:'tennis-1',sport:{slug:'tennis'},home:'Player A',away:'Player B',bookmakers:{Bet365:[{name:'Game 5 Winner',odds:[{selection:'Player A',odds:'1.80'}]}]}};
  await m.persistRawBet365Payload({LIVE_KV:store},tennis);
  const index=await m.readRawBet365Index({LIVE_KV:store});
  assert.equal(index.events.length,2);
  assert.equal(index.events[0].sport,'tennis');
});
