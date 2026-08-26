const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-admin.js?empty-stats-env=${sequence}`); }

test('verified LIVE admin honors the production empty-statistics retry configuration',async()=>{
  const { verifiedLiveScanOptions }=await loadModule();
  const options=verifiedLiveScanOptions({}, { BETPRO_LIVE_EMPTY_STATS_ATTEMPTS:'2' });
  assert.equal(options.emptyStatisticsAttempts,2);
  assert.equal(options.statisticsRecoveryLimit,2);
});

test('verified LIVE admin keeps one attempt when config is absent, invalid, or below the safe minimum',async()=>{
  const { verifiedLiveScanOptions }=await loadModule();
  assert.equal(verifiedLiveScanOptions({},{}).emptyStatisticsAttempts,1);
  assert.equal(verifiedLiveScanOptions({}, { BETPRO_LIVE_EMPTY_STATS_ATTEMPTS:'invalid' }).emptyStatisticsAttempts,1);
  assert.equal(verifiedLiveScanOptions({}, { BETPRO_LIVE_EMPTY_STATS_ATTEMPTS:'0' }).emptyStatisticsAttempts,1);
});

test('verified LIVE admin caps empty-statistics retries at the scanner hard maximum',async()=>{
  const { verifiedLiveScanOptions }=await loadModule();
  const options=verifiedLiveScanOptions({}, { BETPRO_LIVE_EMPTY_STATS_ATTEMPTS:'99' });
  assert.equal(options.emptyStatisticsAttempts,2);
});
