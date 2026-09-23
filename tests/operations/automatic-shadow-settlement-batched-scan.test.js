import test from 'node:test';
import assert from 'node:assert/strict';
import { recordsToSettle, blockedResolution, STARVATION_QUARANTINE_THRESHOLD } from '../../src/operations/automatic-shadow-settlement.js';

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

// 2026-09-15 (real CEO report: "insisto en los veredictos... que no han llegado algunos de tenis
// de mesa"). After PR #1567 made the scan deterministically oldest-first, real production evidence
// showed recordId 74684338 (a real, resolvable table-tennis pick) had NEVER been attempted even
// once, because three far-older legacy asian_handicap records (2026-09-13, hash-style fixtureId,
// no numeric api-football id) kept re-qualifying on OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND -- a
// blocker that is deliberately NOT permanent, so a genuinely pending result can be retried later --
// and, being drastically older than anything else, always won the front of the age-sorted queue on
// every retry forever. blockedResolution() closes this by escalating a blocker to permanent once it
// has recurred identically STARVATION_QUARANTINE_THRESHOLD times in a row, since a same-day
// exact-team-name lookup against an already-finished fixture list cannot change on retry.
test('blockedResolution escalates a blocker to permanent after it recurs identically, closing the real starvation bug',()=>{
  let record={recordId:'legacy'};
  for(let attempt=1;attempt<STARVATION_QUARANTINE_THRESHOLD;attempt+=1){
    const resolution=blockedResolution(record,'OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND',`2026-09-15T${10+attempt}:00:00.000Z`,false);
    assert.equal(resolution.permanent,false,`attempt ${attempt} should not yet be permanent`);
    assert.equal(resolution.consecutiveBlockCount,attempt);
    assert.ok(resolution.nextRetryAt);
    record={...record,settlementResolution:resolution};
  }
  const finalResolution=blockedResolution(record,'OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND','2026-09-16T00:00:00.000Z',false);
  assert.equal(finalResolution.consecutiveBlockCount,STARVATION_QUARANTINE_THRESHOLD);
  assert.equal(finalResolution.permanent,true);
  assert.equal(finalResolution.nextRetryAt,null);
});

test('blockedResolution resets the streak when the blocker changes, never wrongly quarantining a record for a different, possibly-transient failure',()=>{
  const record={recordId:'r',settlementResolution:{blocker:'OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND',consecutiveBlockCount:STARVATION_QUARANTINE_THRESHOLD-1}};
  const resolution=blockedResolution(record,'EVENT_NOT_FINISHED','2026-09-15T10:00:00.000Z',false);
  assert.equal(resolution.consecutiveBlockCount,1);
  assert.equal(resolution.permanent,false);
});

test('blockedResolution still honors an immediately-permanent blocker regardless of streak',()=>{
  const resolution=blockedResolution({},'FIXTURE_ID_REQUIRED','2026-09-15T10:00:00.000Z',true);
  assert.equal(resolution.consecutiveBlockCount,1);
  assert.equal(resolution.permanent,true);
  assert.equal(resolution.nextRetryAt,null);
});

// 2026-09-17 (real CEO report: "sigo sin recibir a Telegram los resultados de todos los picks"):
// EVENT_NOT_FINISHED is genuinely time-dependent -- a postponed match or a slow official-status
// update WILL eventually resolve with more waiting. The old 3-strike rule quarantined it exactly
// like an unrecoverable identity mismatch, permanently losing the result for a pick that was still
// perfectly resolvable. A record whose match kicked off recently must not be abandoned just
// because 3 hourly retries haven't yet seen a final score.
test('blockedResolution does not permanently abandon a recent record still blocked on a genuinely time-dependent reason',()=>{
  let record={recordId:'recent',publication:{kickoff:'2026-09-15T09:00:00.000Z'}};
  for(let attempt=1;attempt<=STARVATION_QUARANTINE_THRESHOLD+2;attempt+=1){
    const resolution=blockedResolution(record,'EVENT_NOT_FINISHED',`2026-09-15T${10+attempt}:00:00.000Z`,false);
    assert.equal(resolution.permanent,false,`attempt ${attempt} must still be retryable -- the match may simply not have finished yet`);
    record={...record,settlementResolution:resolution};
  }
});

// Same blocker, but the record is genuinely ancient (kickoff far in the past) -- continuing to
// wait really is hopeless here, so the original anti-starvation behavior must still apply
// unchanged: quarantine at the same 3rd strike as before this fix.
test('blockedResolution still quarantines a genuinely time-dependent blocker once the record is old enough that waiting is hopeless',()=>{
  let record={recordId:'stale',publication:{kickoff:'2026-08-01T09:00:00.000Z'}};
  for(let attempt=1;attempt<STARVATION_QUARANTINE_THRESHOLD;attempt+=1){
    const resolution=blockedResolution(record,'EVENT_NOT_FINISHED',`2026-09-15T${10+attempt}:00:00.000Z`,false);
    assert.equal(resolution.permanent,false);
    record={...record,settlementResolution:resolution};
  }
  const finalResolution=blockedResolution(record,'EVENT_NOT_FINISHED','2026-09-16T00:00:00.000Z',false);
  assert.equal(finalResolution.permanent,true);
});
