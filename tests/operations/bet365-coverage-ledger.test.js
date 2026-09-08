const test=require('node:test');
const assert=require('node:assert/strict');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('aggregates real per-sport coverage, requests, and gaps with zero new provider calls',async()=>{
  const {persistBet365FootballRawPayload,writeBet365FootballMirrorStatus}=await import('../../src/ingestion/bet365-football-raw-mirror.js');
  const {persistBet365MultisportRawPayload,writeBet365MultisportMirrorStatus}=await import('../../src/ingestion/bet365-multisport-raw-mirror.js');
  const {buildBet365CoverageLedger}=await import('../../src/operations/bet365-coverage-ledger.js');
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const nowMs=Date.parse('2026-09-08T12:00:00Z');
  const staleMs=nowMs-48*60*60*1000;

  await persistBet365FootballRawPayload(env,{id:'f1',status:'live',league:{name:'LaLiga'},bookmakers:{Bet365:[{name:'Match Winner',odds:[{home:2.1,draw:3.2,away:3.4}]}]}},{},nowMs);
  await persistBet365FootballRawPayload(env,{id:'f2',status:'pending',league:{name:'Bundesliga'},bookmakers:{}},{},staleMs);
  await writeBet365FootballMirrorStatus(env,{at:new Date(nowMs).toISOString(),catalogRequests:2,oddsBatchRequests:1,eventsDiscovered:2,eventsPersisted:2,totalMarketsPersisted:1,failures:0});

  await persistBet365MultisportRawPayload(env,{id:'e1',status:'pending',sport:{slug:'esports'},league:{name:'CS2 Major'},bookmakers:{Bet365:[{name:'Match Winner',odds:[{home:1.8,away:2.0}]}]}},{},nowMs);
  await writeBet365MultisportMirrorStatus(env,'esports',{at:new Date(nowMs).toISOString(),catalogRequests:1,oddsBatchRequests:1,eventsDiscovered:1,eventsPersisted:1,totalMarketsPersisted:1,failures:0});

  const ledger=await buildBet365CoverageLedger(env,{nowMs});

  assert.equal(ledger.sports.football.eventsTracked,2);
  assert.equal(ledger.sports.football.marketsIndexed,1);
  assert.equal(ledger.sports.football.distinctCompetitions,2);
  assert.equal(ledger.sports.football.gaps.eventsWithZeroMarkets,1);
  assert.equal(ledger.sports.football.gaps.eventsStaleOver24h,1);
  assert.equal(ledger.sports.football.latestCycle.catalogRequests,2);

  assert.equal(ledger.sports.esports.eventsTracked,1);
  assert.equal(ledger.sports.tableTennis.eventsTracked,0);

  assert.equal(ledger.totals.eventsTracked,3);
  assert.equal(ledger.totals.requestsLastCycle,3+2);
  assert.equal(ledger.safety.providerCalls,false);
});

test('handles empty KV without throwing',async()=>{
  const {buildBet365CoverageLedger}=await import('../../src/operations/bet365-coverage-ledger.js');
  const ledger=await buildBet365CoverageLedger({LIVE_KV:new MemoryKV()},{nowMs:Date.now()});
  assert.equal(ledger.totals.eventsTracked,0);
  assert.equal(ledger.totals.requestsLastCycle,0);
});
