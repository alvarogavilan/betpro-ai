const test = require('node:test');
const assert = require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-admin.js?test=${sequence}`); }

function request({ method='POST', token='', body={} }={}){
  return new Request('https://example.test/api/admin/live/radar/verified-scan',{
    method,
    headers:{ 'content-type':'application/json', ...(token?{ 'x-admin-token':token }:{}) },
    body:method==='POST'?JSON.stringify(body):undefined
  });
}

test('verified live radar admin rejects unauthorized requests',async()=>{
  const { handleVerifiedLiveRadarAdmin }=await loadModule();
  const response=await handleVerifiedLiveRadarAdmin(request(),{ BETPRO_ADMIN_TOKEN:'secret' });
  const body=await response.json();
  assert.equal(response.status,401);
  assert.equal(body.error,'unauthorized');
  assert.equal(body.safety.externalEffectsExecuted,false);
});

test('verified live radar admin rejects invalid payload maps',async()=>{
  const { handleVerifiedLiveRadarAdmin }=await loadModule();
  const response=await handleVerifiedLiveRadarAdmin(request({ token:'secret',body:{ bet365Payloads:[] } }),{ BETPRO_ADMIN_TOKEN:'secret' });
  const body=await response.json();
  assert.equal(response.status,400);
  assert.equal(body.error,'invalid_bet365_payloads');
  assert.equal(body.safety.humanReviewRequired,true);
});

test('verified live watcher preserves two calls across two Bet365 statistics targets',async()=>{
  const { verifiedLiveScanOptions }=await loadModule();
  const options=verifiedLiveScanOptions({ limit:20,nowMs:123 });
  assert.equal(options.limit,20);
  assert.equal(options.nowMs,123);
  assert.equal(options.statisticsRecoveryLimit,2);
  assert.equal(options.emptyStatisticsAttempts,1);
  assert.equal(options.matchedStatisticsRetryDelayMs,95000);
});