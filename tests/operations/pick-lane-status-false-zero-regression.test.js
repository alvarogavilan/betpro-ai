const test=require('node:test');
const assert=require('node:assert/strict');

// 2026-08-13 CEO directive ("INCIDENTE PREMATCH PRIORIDAD MAXIMA"): a real governed cycle
// (run 31677740826, issue #616) showed the top-level scheduler reporting
// skipped=true/reason=lock_active/eventsReceived=0 for the SAME response that also carried a
// separately preserved pickLanes.prematch section with the real last run's eventsReceived=5 and
// lastRealRunAt=2026-08-13T07:13:16Z. The CEO asked for an explicit regression test proving a
// lock_active-skipped cycle can never overwrite the last REAL PREMATCH lane result with a false
// zero -- persistPickLaneOperationalStatus's mergedLaneSection already implements this (see its
// own comment in pick-lane-operational-status-base.js), this test locks in the exact scenario.
let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?false-zero=${sequence}`);}
function memoryStore(){const map=new Map();return{async get(key){return map.get(key)||null;},async put(key,value){map.set(key,value);},map};}

function realPrematchCycle(){return{
  schedulerResult:{ok:true,skipped:false,metrics:{eventsReceived:5,opportunitiesAccepted:0,opportunitiesRejected:50}},
  feedResult:{eventsReceived:5,opportunitiesAccepted:0,opportunitiesRejected:50,rejectionReasons:{insufficient_bookmakers:50}},
  governedCycle:{live:{enabled:false,attempted:false,scan:{},results:[],blocked:[]},prematch:[],combination:{enabled:false,attempted:false,blockers:[]},metrics:{}}
};}
function lockActiveSkippedCycle(){return{
  schedulerResult:{ok:true,skipped:true,reason:'lock_active',metrics:{eventsReceived:0}},
  feedResult:{},
  governedCycle:{live:{enabled:false,attempted:false,scan:{},results:[],blocked:[]},prematch:[],combination:{enabled:false,attempted:false,blockers:[]},metrics:{}}
};}

test('a lock_active-skipped cycle never overwrites the last real PREMATCH lane result with a false zero',async()=>{
  const mod=await loadModule(),kv=memoryStore();
  const env={LIVE_KV:kv};

  const real=await mod.reportPickLaneOperationalCycle(env,realPrematchCycle());
  assert.equal(real.status.prematch.attempted,true);
  assert.equal(real.status.prematch.eventsReceived,5);
  assert.ok(real.status.prematch.lastRealRunAt,'the real cycle must stamp its own lastRealRunAt');
  const realRunAt=real.status.prematch.lastRealRunAt;

  const skipped=await mod.reportPickLaneOperationalCycle(env,lockActiveSkippedCycle());

  // The CURRENT cycle's own scheduler section is allowed to show the skip -- that is real,
  // current information about THIS attempt, not a false zero.
  assert.equal(skipped.status.scheduler.skipped,true);
  assert.equal(skipped.status.scheduler.reason,'lock_active');

  // But the PREMATCH lane itself -- the last REAL result -- must still show 5, not 0, and must
  // still carry the original run's timestamp, never a fabricated or reset one. `attempted`
  // stays true here because it describes the SAME last-real-cycle bundle as eventsReceived and
  // the blockers below, not "was PREMATCH touched this exact tick" -- that current-tick fact is
  // what scheduler.skipped/reason (asserted above) already conveys separately.
  assert.equal(skipped.status.prematch.eventsReceived,5);
  assert.equal(skipped.status.prematch.opportunitiesRejected,50);
  assert.equal(skipped.status.prematch.nearestBlocker,'insufficient_bookmakers');
  assert.equal(skipped.status.prematch.lastRealRunAt,realRunAt);

  // readPickLaneOperationalStatus (the actual read path behind /api/operations/pick-status)
  // must return the same preserved view, not a freshly-recomputed false zero.
  const read=await mod.readPickLaneOperationalStatus(env);
  assert.equal(read.prematch.eventsReceived,5);
  assert.equal(read.prematch.lastRealRunAt,realRunAt);
});
