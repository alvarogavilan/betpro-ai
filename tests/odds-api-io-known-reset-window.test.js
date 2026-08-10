const test=require('node:test');
const assert=require('node:assert/strict');
const resilient=require('../src/ingestion/odds-api-io-bet365-resilient-adapter');

function envWithAudit(entry){
  return {LIVE_KV:{async get(key){return key===resilient.PROVIDER_AUDIT_LAST_KEY?JSON.stringify(entry):null;}}};
}
function rateLimitedAudit(at,delayMs){
  return {type:'provider_attempt_completed',providerId:'the-odds-api',at,runtimeDiagnostics:{discovery:{consensus:{rateLimited:true,rateLimitRetry:{attempted:false,delayMs,reason:'RESET_OUTSIDE_BOUNDED_WAIT'}}}}};
}

test('known upstream 429 remains active until the observed provider reset instead of expiring after two minutes',async()=>{
  const atMs=Date.parse('2026-08-10T19:29:00.000Z');
  const delayMs=56*60*1000;
  const env=envWithAudit(rateLimitedAudit(new Date(atMs).toISOString(),delayMs));
  const result=await resilient.knownUpstreamOddsApiIoRateLimit(env,atMs+10*60*1000);
  assert.equal(result.observedResetDelayMs,delayMs);
  assert.equal(result.remainingMs,46*60*1000);
  assert.equal(result.resetAt,new Date(atMs+delayMs).toISOString());
});

test('known upstream 429 expires immediately after its observed reset window',async()=>{
  const atMs=Date.parse('2026-08-10T19:29:00.000Z');
  const delayMs=56*60*1000;
  const env=envWithAudit(rateLimitedAudit(new Date(atMs).toISOString(),delayMs));
  const result=await resilient.knownUpstreamOddsApiIoRateLimit(env,atMs+delayMs+1);
  assert.equal(result,null);
});

test('rate-limit audit without a captured reset keeps the previous bounded two-minute fallback',async()=>{
  const atMs=Date.parse('2026-08-10T19:29:00.000Z');
  const entry=rateLimitedAudit(new Date(atMs).toISOString(),undefined);
  delete entry.runtimeDiagnostics.discovery.consensus.rateLimitRetry.delayMs;
  const env=envWithAudit(entry);
  assert.ok(await resilient.knownUpstreamOddsApiIoRateLimit(env,atMs+60*1000));
  assert.equal(await resilient.knownUpstreamOddsApiIoRateLimit(env,atMs+3*60*1000),null);
});
