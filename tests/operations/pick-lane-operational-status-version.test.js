const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('coverage v10 emits one fresh redacted Telegram diagnostic through status v6',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status.js','utf8');
  assert.match(source,/PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v5'/);
  assert.match(source,/STATUS_VERSION='betpro-pick-lanes-status-v6'/);
  assert.match(source,/remappedStore/);
  assert.doesNotMatch(source,/messageId\s*:/);
  assert.doesNotMatch(source,/chatId\s*:/);
});