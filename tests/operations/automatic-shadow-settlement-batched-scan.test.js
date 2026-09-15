import test from 'node:test';
import assert from 'node:assert/strict';
import { recordsToSettle, rotatedScanOrder } from '../../src/operations/automatic-shadow-settlement.js';

// nowMs=0 falls in rotation bucket 0, which rotatedScanOrder() always maps to a zero offset --
// i.e. the original, unrotated key order -- keeping this test's index-based expectations exact.
test('settlement scans Shadow records concurrently and stops after its bounded limit', async () => {
  const keys=Array.from({length:120},(_,index)=>({name:`betpro:shadow:picks:${String(index).padStart(3,'0')}`}));
  let active=0,maxActive=0,reads=0;
  const env={LIVE_KV:{
    async list(){return{keys,list_complete:true};},
    async get(name){
      reads+=1;active+=1;maxActive=Math.max(maxActive,active);
      await new Promise(resolve=>setTimeout(resolve,1));
      active-=1;
      const index=Number(name.split(':').at(-1));
      return JSON.stringify({recordId:String(index),state:index<3?'SHADOW_APPROVED':'REJECTED'});
    }
  }};
  const records=await recordsToSettle(env,2,0);
  assert.equal(records.length,2);
  assert.ok(maxActive>1);
  assert.equal(reads,50);
});

// 2026-09-15 (real CEO report: real table-tennis picks approved hours earlier still had zero
// settlement attempts after 15+ real cron ticks). Reproduces the starvation this fixes: a backlog
// of early-sorting APPROVED records that never resolve (always re-qualify for retry) would
// otherwise consume the whole per-run limit forever, so a perfectly settleable record sorting
// later in the key list would never get scanned. Rotating the scan's start position by time
// guarantees it eventually gets its turn.
test('rotatedScanOrder shifts the scan window over time so a persistent early backlog cannot starve later keys forever', () => {
  const keys=Array.from({length:120},(_,index)=>({name:`betpro:shadow:picks:${String(index).padStart(3,'0')}`}));
  const atBucketZero=rotatedScanOrder(keys,0);
  assert.equal(atBucketZero[0].name,'betpro:shadow:picks:000');
  // One rotation window later (5 minutes), the scan should start 50 keys further in -- past the
  // "stuck" early backlog -- instead of restarting from 000 again.
  const oneWindowLater=rotatedScanOrder(keys,5*60*1000);
  assert.equal(oneWindowLater[0].name,'betpro:shadow:picks:050');
});

test('without rotation the same early records would be selected on every single run, starving later ones indefinitely', async () => {
  // This is the exact real symptom: with more concurrently-eligible APPROVED records than the
  // per-run limit, an unrotated scan deterministically returns the identical earliest-sorting
  // subset every time it is called at the same point in time -- indices 5, 6 and 7 here would
  // never once be selected no matter how many ticks pass, which is precisely what happened to the
  // real table-tennis records (settlementResolution stayed null through 15+ real ticks).
  const keys=Array.from({length:8},(_,index)=>({name:`betpro:shadow:picks:${String(index).padStart(3,'0')}`}));
  const env={LIVE_KV:{
    async list(){return{keys,list_complete:true};},
    async get(name){const index=Number(name.split(':').at(-1));return JSON.stringify({recordId:String(index),state:'SHADOW_APPROVED_FOR_BOTH'});}
  }};
  const first=await recordsToSettle(env,5,0);
  const second=await recordsToSettle(env,5,0);
  assert.deepEqual(first.map(r=>r.recordId),second.map(r=>r.recordId));
  assert.deepEqual(first.map(r=>r.recordId),['0','1','2','3','4']);
  // A later rotation window shifts the scan's start position, reaching the records an unrotated
  // scan would never select.
  const later=await recordsToSettle(env,5,5*60*1000);
  assert.ok(later.some(r=>['5','6','7'].includes(r.recordId)),'a later rotation window must reach records that an unrotated scan would never select');
});

test('settlement selector quarantines permanently irrecoverable legacy approvals',async()=>{
  const record={recordId:'legacy',state:'SHADOW_APPROVED',settlementResolution:{status:'BLOCKED',blocker:'OFFICIAL_FIXTURE_RECOVERY_METADATA_REQUIRED',permanent:true,nextRetryAt:null}};
  const env={LIVE_KV:{async list(){return{keys:[{name:'betpro:shadow:picks:legacy'}],list_complete:true};},async get(){return JSON.stringify(record);}}};
  assert.deepEqual(await recordsToSettle(env,5),[]);
});
