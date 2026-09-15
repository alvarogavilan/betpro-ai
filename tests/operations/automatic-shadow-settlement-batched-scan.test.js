import test from 'node:test';
import assert from 'node:assert/strict';
import { recordsToSettle } from '../../src/operations/automatic-shadow-settlement.js';

test('settlement scans every Shadow record concurrently in one pass', async () => {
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
  // Every key must be read -- there is no early stop once `limit` candidates are found, because
  // stopping early is exactly what let a persistent backlog crowd out later-sorting records
  // forever (see below).
  assert.equal(reads,120);
});

// 2026-09-15 (real CEO report, confirmed by direct production evidence: recordIds
// 74684338:totals:under-79-5:79-5 and 74686330:totals:under-92-5:92-5, approved and published at
// 09:07/09:17 UTC, still had settlementResolution===null after 30+ real minutes and multiple
// confirmed real cron ticks past an earlier fix that rotated the scan's start position by time --
// a time-based rotation only probabilistically visits a different slice of the key space each
// tick, it never guarantees the specific oldest, most-overdue records get picked, so a backlog of
// other approved records that keep re-qualifying every tick can still crowd them out indefinitely.
// This locks in the real fix: the scan always prioritizes the longest-waiting unsettled approvals,
// deterministically, regardless of where they happen to sort in the KV key list.
test('the oldest-waiting approved records always win the next available slot, regardless of key order', async () => {
  const keys=Array.from({length:8},(_,index)=>({name:`betpro:shadow:picks:${String(index).padStart(3,'0')}`}));
  const nowMs=Date.parse('2026-09-15T12:00:00.000Z');
  const env={LIVE_KV:{
    async list(){return{keys,list_complete:true};},
    async get(name){
      const index=Number(name.split(':').at(-1));
      // Higher index sorts LAST in the KV key list, but is assigned the EARLIEST observedAt --
      // i.e. it has been waiting the longest, exactly like the real table-tennis records that
      // were created hours before others yet never once got selected under the old scan.
      const observedAt=new Date(nowMs-(index+1)*60000).toISOString();
      return JSON.stringify({recordId:String(index),state:'SHADOW_APPROVED_FOR_BOTH',observedAt});
    }
  }};
  const rows=await recordsToSettle(env,5,nowMs);
  assert.deepEqual(rows.map(r=>r.recordId),['7','6','5','4','3']);
});

test('settlement selector quarantines permanently irrecoverable legacy approvals',async()=>{
  const record={recordId:'legacy',state:'SHADOW_APPROVED',settlementResolution:{status:'BLOCKED',blocker:'OFFICIAL_FIXTURE_RECOVERY_METADATA_REQUIRED',permanent:true,nextRetryAt:null}};
  const env={LIVE_KV:{async list(){return{keys:[{name:'betpro:shadow:picks:legacy'}],list_complete:true};},async get(){return JSON.stringify(record);}}};
  assert.deepEqual(await recordsToSettle(env,5),[]);
});
