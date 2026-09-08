const test=require('node:test');
const assert=require('node:assert/strict');
const ledger=require('../../src/operations/prematch-forensic-ledger');

class MemoryKV{constructor(){this.map=new Map();}async get(k){return this.map.get(k)||null;}async put(k,v){this.map.set(k,v);}}

test('persists exact blocked PREMATCH identity and value diagnostics per run',async()=>{
  const kv=new MemoryKV();
  const pipeline={
    source:'remote',completedAt:'2026-09-08T14:55:00.000Z',eventsReceived:26,opportunitiesAccepted:7,opportunitiesRejected:19,
    blocked:[{eventId:'evt-1',competition:'LaLiga',homeTeam:'A',awayTeam:'B',market:'total_goals',family:'total_goals',selection:'under',line:2.5,period:'full_match',bookmaker:'Bet365',odd:1.91,modelProbabilityPct:51.4,fairOdd:1.9455,expectedEdge:-0.9565,expectedValue:-1.826,blockedReasons:['NON_POSITIVE_EXPECTED_VALUE'],historicalSampleSize:12,metricsSource:{mode:'sporting-model'},availableOdds:[{bookmaker:'Bet365',decimalOdd:1.91}],consensusTrace:{valueLane:'BET365_INDEPENDENT'}}],
    expectedValueDecomposition:{byMarketSelection:[]},metrics:{processed:1}
  };
  const result=await ledger.persistPrematchForensicLedger({LIVE_KV:kv},pipeline,{runId:'cron-1'});
  assert.equal(result.persisted,true);
  assert.equal(result.blockedCount,1);
  const saved=JSON.parse(await kv.get(result.runKey));
  assert.equal(saved.blocked[0].eventId,'evt-1');
  assert.equal(saved.blocked[0].homeTeam,'A');
  assert.equal(saved.blocked[0].bet365Odd,1.91);
  assert.equal(saved.blocked[0].modelProbabilityPct,51.4);
  assert.equal(saved.blocked[0].blockedReasons[0],'NON_POSITIVE_EXPECTED_VALUE');
  assert.ok(saved.blocked[0].bet365BreakEvenProbabilityPct>52.35&&saved.blocked[0].bet365BreakEvenProbabilityPct<52.36);
  assert.ok(await kv.get(ledger.LAST_KEY));
  assert.ok(await kv.get(ledger.INDEX_KEY));
});

test('never throws into the governed scheduler when KV persistence fails',async()=>{
  const bad={async put(){throw new Error('kv down');}};
  const result=await ledger.persistPrematchForensicLedger({LIVE_KV:bad},{completedAt:'2026-09-08T15:00:00.000Z',blocked:[]},{runId:'cron-2'});
  assert.equal(result.persisted,false);
  assert.match(result.error,/kv down/);
});
