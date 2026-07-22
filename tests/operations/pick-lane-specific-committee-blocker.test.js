const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

let sequence=0;
async function loadModule(){
  sequence+=1;
  const url=pathToFileURL(path.resolve('src/operations/pick-lane-operational-status.js'));
  url.searchParams.set('specific-committee-blocker',String(sequence));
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

test('status v7 exposes the specific committee cause without candidate details',async()=>{
  const module=await loadModule();
  const status=module.refreshed({
    version:'betpro-pick-lanes-status-v6',
    scheduler:{source:'the-odds-api',status:'completed',eventsReceived:1,opportunitiesAccepted:3,opportunitiesRejected:29},
    prematch:{candidates:0,reviewsRequested:0,verifiedReceipts:0,nearestBlocker:'COMMITTEE_REJECTED',blockers:['COMMITTEE_REJECTED','COMMITTEE_VETO_HISTORICAL','MISSING_HISTORICAL_EVIDENCE']},
    live:{attempted:true,fixturesReceived:0,eventsAnalyzed:0,verifiedCandidates:0,reviewsRequested:0,verifiedReceipts:0,nearestBlocker:'API_FOOTBALL_RATE_LIMITED'},
    combination:{attempted:false,legCount:0,reviewRequested:false,verifiedReceipt:false,nearestBlocker:'TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED'},
    overall:{verifiedReceipts:0}
  });
  assert.equal(status.version,'betpro-pick-lanes-status-v7');
  assert.equal(status.prematch.nearestBlocker,'MISSING_HISTORICAL_EVIDENCE');
  const message=module.buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/betpro-pick-lanes-status-v7/);
  assert.match(message,/bloqueo MISSING_HISTORICAL_EVIDENCE/);
  assert.doesNotMatch(message,/fixtureId|selection|decimalOdd|messageId|chatId/i);
});

test('production wrapper rotates the Telegram idempotency key for one fresh diagnosis',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status.js','utf8');
  assert.match(source,/scheduler:pick-lanes:telegram-status:v6/);
  assert.match(source,/betpro-pick-lanes-status-v7/);
  assert.match(source,/MISSING_\[A-Z0-9_\]\+_EVIDENCE/);
  assert.match(source,/COMMITTEE_VETO_\[A-Z0-9_\]\+/);
});
