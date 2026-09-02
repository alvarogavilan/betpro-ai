const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

let sequence=0;
async function loadModule(){
  sequence+=1;
  const url=pathToFileURL(path.resolve('src/operations/pick-lane-operational-status.js'));
  url.searchParams.set('specific-prematch-blocker',String(sequence));
  return import(url.href);
}

test('specific evidence and veto reasons outrank generic committee rejection',async()=>{
  const module=await loadModule();
  const ordered=module.prioritizeCommitteeBlockers([
    'COMMITTEE_REJECTED',
    'COMMITTEE_VETO_HISTORICAL',
    'MISSING_HISTORICAL_EVIDENCE',
    'COMMITTEE_VETO_SPORTING'
  ]);
  assert.equal(ordered[0],'MISSING_HISTORICAL_EVIDENCE');
  assert.equal(module.specificNearestBlocker('COMMITTEE_REJECTED',ordered),'MISSING_HISTORICAL_EVIDENCE');
  assert.equal(module.specificNearestBlocker('API_FOOTBALL_RATE_LIMITED',ordered),'API_FOOTBALL_RATE_LIMITED');
});

test('unsupported market rejection noise cannot hide a governed blocker',async()=>{
  const module=await loadModule();
  assert.equal(module.specificNearestBlocker('unknown_market',['NON_POSITIVE_EXPECTED_VALUE']),'NON_POSITIVE_EXPECTED_VALUE');
  assert.equal(module.specificNearestBlocker('unknown_market',[]),'unknown_market');
});

test('status v14 exposes the specific governed cause without candidate details',async()=>{
  const module=await loadModule();
  const status=module.refreshed({
    version:'betpro-pick-lanes-status-v13',
    scheduler:{source:'the-odds-api',status:'completed',eventsReceived:1,opportunitiesAccepted:0,opportunitiesRejected:65},
    prematch:{candidates:0,reviewsRequested:0,verifiedReceipts:0,nearestBlocker:'unknown_market',blockers:['NON_POSITIVE_EXPECTED_VALUE']},
    live:{attempted:true,fixturesReceived:17,eventsAnalyzed:17,verifiedCandidates:0,reviewsRequested:0,verifiedReceipts:0,nearestBlocker:'NO_VERIFIED_LIVE_CANDIDATES'},
    combination:{attempted:false,legCount:0,reviewRequested:false,verifiedReceipt:false,nearestBlocker:'TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED'},
    overall:{verifiedReceipts:0}
  });
  assert.equal(status.version,'betpro-pick-lanes-status-v16');
  assert.equal(status.prematch.nearestBlocker,'NON_POSITIVE_EXPECTED_VALUE');
  const message=module.buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/betpro-pick-lanes-status-v16/);
  assert.match(message,/bloqueo NON_POSITIVE_EXPECTED_VALUE/);
  assert.doesNotMatch(message,/fixtureId|selection|decimalOdd|messageId|chatId/i);
});

// 2026-08-30 (#1254, "CEO-only LIVE candidate feedback without status spam"): this logic moved to
// pick-lane-operational-status-telemetry.js; pick-lane-operational-status.js is now a thin
// re-export plus the (permanently suppressed) Telegram notifier.
test('production wrapper rotates the Telegram idempotency key for one fresh diagnosis',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status-telemetry.js','utf8');
  assert.match(source,/scheduler:pick-lanes:telegram-status:v14/);
  assert.match(source,/betpro-pick-lanes-status-v16/);
  assert.match(source,/unknown_market/);
  assert.match(source,/MISSING_\[A-Z0-9_\]\+_EVIDENCE/);
  assert.match(source,/COMMITTEE_VETO_\[A-Z0-9_\]\+/);
});
