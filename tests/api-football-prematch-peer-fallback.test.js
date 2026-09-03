const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../src/operations/manual-prematch-market-audit.js?bet365Only=${sequence}`);}
function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};}

test('manual peer-bookmaker audit is retired without network calls',async()=>{
  const {initializeState}=await loadAudit();
  let calls=0;
  const state=await initializeState(
    {LIVE_KV:memoryStore(),BETPRO_ODDS_API_IO_KEY:'io-key',BETPRO_THE_ODDS_API_KEY:'peer-key',BETPRO_API_FOOTBALL_KEY:'football-key'},
    async()=>{calls++;throw new Error('network forbidden');},
    Date.parse('2026-09-03T09:00:00Z')
  );
  assert.equal(calls,0);
  assert.equal(state.status,'completed');
  assert.equal(state.preflightBlocker,'BET365_ONLY_MANUAL_PEER_AUDIT_RETIRED');
  assert.deepEqual(state.catalog,[]);
  assert.deepEqual(state.peerDiscovery,{disabled:true,reason:'BET365_ONLY_NO_PEER_BOOKMAKERS'});
});

test('manual audit step remains dry and explicitly skipped under Bet365-only policy',async()=>{
  const {runManualPrematchAuditStep}=await loadAudit();
  let calls=0;
  const result=await runManualPrematchAuditStep({
    env:{LIVE_KV:memoryStore()},
    fetchImpl:async()=>{calls++;throw new Error('network forbidden');},
    nowMs:Date.parse('2026-09-03T09:00:00Z')
  });
  assert.equal(calls,0);
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'BET365_ONLY_MANUAL_PEER_AUDIT_RETIRED');
  assert.equal(result.publicStatus.safety.dryRun,true);
  assert.equal(result.publicStatus.safety.humanReviewRequired,true);
});
