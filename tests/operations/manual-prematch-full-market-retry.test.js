const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../../src/operations/manual-prematch-market-audit.js?retry=${sequence}`);}
function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};}

test('expired provider cooldown reopens the same exact-market batch before the base step consumes it',async()=>{
  const audit=await loadAudit(),nowMs=Date.parse('2026-07-25T10:00:00.000Z'),kv=memoryStore(),runtime=audit.runtimeEnv({LIVE_KV:kv},nowMs,true),state={version:audit.VERSION,initialized:true,status:'rate_limited',dateMadrid:'2026-07-25',windowStartsAt:new Date(nowMs-3600000).toISOString(),windowEndsAt:new Date(nowMs+3600000).toISOString(),startedAt:new Date(nowMs-3600000).toISOString(),updatedAt:new Date(nowMs-60000).toISOString(),catalog:[{id:'e1'}],cursor:0,rateLimited:true,retryAt:new Date(nowMs-1000).toISOString(),result:{ready:false}};
  const reopened=await audit.reopenRetryableState(runtime,state,nowMs);
  assert.equal(reopened.status,'pending');
  assert.equal(reopened.rateLimited,false);
  assert.equal(reopened.retryAt,null);
  assert.equal(reopened.result,null);
});

test('active provider cooldown stays closed and cannot spend another request early',async()=>{
  const audit=await loadAudit(),nowMs=Date.parse('2026-07-25T10:00:00.000Z'),state={status:'rate_limited',retryAt:new Date(nowMs+60000).toISOString(),catalog:[{id:'e1'}],cursor:0,rateLimited:true};
  const unchanged=await audit.reopenRetryableState({},state,nowMs);
  assert.equal(unchanged.status,'rate_limited');
  assert.equal(unchanged.rateLimited,true);
});
