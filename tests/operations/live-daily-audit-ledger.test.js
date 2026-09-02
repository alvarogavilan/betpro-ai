import test from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizeFastLiveAudit,
  summarizeGovernedLiveAudit,
  writeLiveAuditRecord,
  readLiveAuditRecords,
  aggregateLiveAudit
} from '../../src/operations/live-daily-audit-ledger.js';

function memoryStore(){
  const values=new Map();
  return{values,async put(key,value){values.set(key,value);},async get(key){return values.get(key)||null;},async list({prefix}){return{keys:[...values.keys()].filter(key=>key.startsWith(prefix)).map(name=>({name})),list_complete:true};}};
}

test('daily LIVE ledger keeps every cycle instead of overwriting latest state',async()=>{
  const LIVE_KV=memoryStore(),env={LIVE_KV};
  const first=summarizeFastLiveAudit({completedAt:'2026-09-02T02:00:01Z',ok:true,universe:{fixtureIds:[101],competitions:['Liga A']},scan:{liveFixturesReceived:1,eventsAnalyzed:1,actionableEvents:1,picksReady:0,bet365Matched:1,blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED'}});
  const second=summarizeFastLiveAudit({completedAt:'2026-09-02T02:01:01Z',ok:true,universe:{fixtureIds:[202],competitions:['Liga B']},scan:{liveFixturesReceived:1,eventsAnalyzed:1,actionableEvents:0,picksReady:0,bet365Matched:0,blocker:'BET365_VERIFICATION_REQUIRED'}});
  await writeLiveAuditRecord(env,first);
  await writeLiveAuditRecord(env,second);
  const rows=await readLiveAuditRecords(env,'2026-09-02');
  assert.equal(rows.length,2);
  const audit=aggregateLiveAudit(rows,'2026-09-02');
  assert.deepEqual(audit.uniqueFixtures,['101','202']);
  assert.equal(audit.blockers.POSITIVE_EXPECTED_VALUE_REQUIRED,1);
  assert.equal(audit.blockers.BET365_VERIFICATION_REQUIRED,1);
});

test('governed summary preserves the deepest persisted blocker and funnel',()=>{
  const row=summarizeGovernedLiveAudit({ok:true,pickLanes:{at:'2026-09-02T02:25:00Z',live:{fixturesReceived:1,eventsAnalyzed:1,picksReady:0,bet365MatchedFixtures:1,lastRealRunAt:'2026-09-02T02:25:00Z'}},observability:{funnel:{live:{exactMarketsMatched:1,valuePassed:0}},nearestBlocker:{live:{blockerCode:'POSITIVE_EXPECTED_VALUE_REQUIRED'}}}});
  assert.equal(row.blocker,'POSITIVE_EXPECTED_VALUE_REQUIRED');
  assert.equal(row.funnel.exactMarketsMatched,1);
});
