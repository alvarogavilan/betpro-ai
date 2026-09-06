const test=require('node:test');
const assert=require('node:assert/strict');

test('persists current PREMATCH feed result without TTL and redacts secrets',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const writes=[];
  const env={LIVE_KV:{async put(...args){writes.push(args);}}};
  const run='2026-09-06T00:07:00.000Z';
  const input={feedResult:{startedAt:run,eventsReceived:1,blocked:[{eventId:'E1',market:'asian_handicap',selection:'home',odd:1.91,apiKey:'must-not-persist'}]}};
  const status={prematch:{lastRealRunAt:run}};
  const result=await mod.persistDurablePrematchForensic(env,input,status);
  assert.equal(result.ok,true);
  assert.equal(result.persisted,true);
  assert.equal(writes.length,2);
  assert.equal(writes[0].length,2);
  assert.equal(writes[1].length,2);
  assert.match(writes[0][0],/feed:ingestion:prematch-forensic:v1:/);
  assert.equal(writes[1][0],mod.DURABLE_PREMATCH_FORENSIC_LATEST_KEY);
  assert.equal(JSON.parse(writes[0][1]).feedResult.blocked[0].apiKey,'[REDACTED]');
});

test('refuses to persist stale feed result as a newer PREMATCH run',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  let writes=0;
  const env={LIVE_KV:{async put(){writes+=1;}}};
  const result=await mod.persistDurablePrematchForensic(env,{feedResult:{startedAt:'2026-09-06T00:00:00.000Z'}},{prematch:{lastRealRunAt:'2026-09-06T01:00:00.000Z'}});
  assert.equal(result.persisted,false);
  assert.equal(result.skipped,'NO_CURRENT_PREMATCH_FORENSIC_RESULT');
  assert.equal(writes,0);
});
