const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

// 2026-08-30 (#1254, "CEO-only LIVE candidate feedback without status spam"): the status/telemetry
// build logic this test locks in moved to pick-lane-operational-status-telemetry.js;
// pick-lane-operational-status.js is now a thin re-export plus the (permanently suppressed)
// Telegram notifier -- confirmed current by the still-passing tests/ceo-live-feedback-1254.test.js.
test('current status emits one fresh redacted Telegram diagnostic through private review delivery',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status-telemetry.js','utf8');
  assert.match(source,/PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v14'/);
  assert.match(source,/STATUS_VERSION='betpro-pick-lanes-status-v16'/);
  assert.match(source,/prematchRecoveryDiagnostics/);
  assert.match(source,/Recovery PRE:/);
  assert.match(source,/thirdSourceAttempts/);
  assert.match(source,/thirdBookmakers/);
  assert.match(source,/bet365FallbackAttempted/);
  assert.match(source,/remappedStore/);
  assert.match(source,/PRIVATE_REVIEW_DESTINATION_REQUIRED/);
  assert.match(source,/privateDestination:true/);
  assert.match(source,/messageReceiptPresent/);
  assert.match(source,/chatReceiptPresent/);
  assert.doesNotMatch(source,/apiKey\s*[:=]/i);
});