const test=require('node:test');
const assert=require('node:assert/strict');

class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
function response(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});}

test('esports live mirror discovers Bet365 live events and persists score clock and raw markets',async()=>{
  const {runBet365EsportsLiveMirror}=await import('../../src/operations/bet365-esports-live-mirror.js');
  const {readBet365MultisportMirrorEvent}=await import('../../src/ingestion/bet365-multisport-raw-mirror.js');
  const kv=new MemoryKV(),calls=[];
  const scores={home:1,away:0,periods:{map1:{home:13,away:8}}},clock={period:2,running:true,statusDetail:'Map 2'};
  const fetchImpl=async input=>{const url=new URL(String(input));calls.push(url);if(url.pathname==='/v3/events/live')return response([{id:'e-1',sport:'esports',status:'live',home:'Alpha',away:'Bravo',league:{name:'Esports League'},scores,clock}]);if(url.pathname==='/v3/odds/multi')return response([{id:'e-1',bookmakers:{Bet365:[{name:'Match Winner',odds:[{selection:'Alpha',odd:1.8},{selection:'Bravo',odd:2.0}]},{name:'Map Handicap',odds:[{selection:'Alpha -1.5',odd:2.1},{selection:'Bravo +1.5',odd:1.7}]}]}}]);throw new Error(`unexpected:${url}`);};
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const result=await runBet365EsportsLiveMirror(env,{fetchImpl,nowMs:Date.parse('2026-09-07T12:00:00Z')});
  assert.equal(result.ok,true);assert.equal(result.eventDiscoverySource,'events/live');assert.equal(result.eventsDiscovered,1);assert.equal(result.eventsWithScore,1);assert.equal(result.eventsWithClock,1);assert.equal(result.eventsPersisted,1);assert.equal(result.totalMarketsPersisted,2);
  assert.equal(calls[0].pathname,'/v3/events/live');assert.equal(calls[0].searchParams.get('sport'),'esports');assert.equal(calls[0].searchParams.get('bookmaker'),'Bet365');
  const saved=await readBet365MultisportMirrorEvent(env,'esports','e-1');assert.deepEqual(saved.rawMarketNames,['Match Winner','Map Handicap']);assert.deepEqual(saved.scores,scores);assert.deepEqual(saved.clock,clock);
});
