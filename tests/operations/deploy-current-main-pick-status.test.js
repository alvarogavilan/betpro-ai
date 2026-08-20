const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const path='.github/workflows/deploy-current-main-trigger.yml';
const workflow=()=>fs.readFileSync(path,'utf8');

test('exact-main deployment validation reads bounded persisted pick status without executing providers',()=>{
  const source=workflow();

  assert.match(source,/--request GET "\$base\/api\/operations\/pick-status"/);
  assert.doesNotMatch(source,/--request\s+POST/);
  assert.doesNotMatch(source,/\/api\/admin\/live\/radar\/verified-scan/);
  assert.doesNotMatch(source,/fixtures\?live=all/);
  assert.match(source,/providerPipelineExecuted: `false`/);
  assert.match(source,/candidateCacheWritten: `false`/);
});

test('deployment validation persists only bounded aggregate pick diagnostics',()=>{
  const source=workflow();

  for(const field of [
    'picksReadyForReview',
    'prematchEventsReceived',
    'prematchOpportunitiesAccepted',
    'prematchNearestBlocker',
    'liveFixturesReceived',
    'liveBet365CatalogEvents',
    'liveBet365MatchedFixtures',
    'liveBet365PayloadFixtures',
    'liveStatisticsRecovered',
    'liveMarketSignals',
    'liveNearestBlocker'
  ]) assert.match(source,new RegExp(field));

  assert.doesNotMatch(source,/teamNames/i);
  assert.doesNotMatch(source,/candidateDetails/i);
  assert.doesNotMatch(source,/telegramIds/i);
  assert.doesNotMatch(source,/rawProvider/i);
  assert.doesNotMatch(source,/bestPick/i);
  assert.doesNotMatch(source,/\bodd(s)?\b/i);
});
