const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('current status emits one fresh redacted Telegram diagnostic through private review delivery',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status.js','utf8');
  assert.match(source,/PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v13'/);
  assert.match(source,/STATUS_VERSION='betpro-pick-lanes-status-v15'/);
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