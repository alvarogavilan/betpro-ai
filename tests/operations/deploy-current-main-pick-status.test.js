const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const path='.github/workflows/deploy-current-main-trigger.yml';
const workflow=()=>fs.readFileSync(path,'utf8');

test('exact-main deployment validation reads bounded persisted pick status without executing providers',()=>{
  const source=workflow();

  assert.match(source,/--request GET "\$base\/api\/operations\/pick-status"/);
  // A separate, explicitly named post-deploy Bet365 mirror prime is allowed. The pick-status
  // observation itself must remain GET/read-only and must never invoke the governed scan/provider
  // endpoints it is supposed to observe.
  assert.doesNotMatch(source,/--request\s+POST\s+"\$base\/api\/operations\/pick-status"/);
  assert.match(source,/--request POST "\$base\/api\/admin\/bet365-mirror\/run\?limit=20"/);
  assert.doesNotMatch(source,/\/api\/admin\/live\/radar\/verified-scan/);
  assert.doesNotMatch(source,/fixtures\?live=all/);
  assert.match(source,/providerPipelineExecuted: `false`/);
  assert.match(source,/candidateCacheWritten: `false`/);
});

test('deployment validation refuses to attribute pre-deploy lane snapshots to the new main independently',()=>{
  const source=workflow();

  assert.match(source,/Record post-deploy boundary/);
  assert.match(source,/id: deploy_boundary/);
  assert.match(source,/deploymentBoundaryAt/);
  // PREMATCH and LIVE are deliberately validated independently. There is no longer a single
  // persistedLastRunMs aggregate because one fresh lane must never make the other lane look fresh.
  assert.match(source,/prematchLastRealRunAt/);
  assert.match(source,/liveLastRealRunAt/);
  assert.match(source,/prematchLastRealRunMs/);
  assert.match(source,/liveLastRealRunMs/);
  assert.match(source,/prematchLastRealRunMs>=deploymentBoundaryMs/);
  assert.match(source,/liveLastRealRunMs>=deploymentBoundaryMs/);
  assert.match(source,/prematchStatusFromDeployedMain/);
  assert.match(source,/liveStatusFromDeployedMain/);
  assert.match(source,/pickStatusFromDeployedMain=prematchStatusFromDeployedMain&&liveStatusFromDeployedMain/);
  assert.match(source,/effectivePrematch/);
  assert.match(source,/effectiveLive/);
  assert.match(source,/SNAPSHOT_PREDATES_DEPLOYMENT/);
  assert.match(source,/persistedPrematchLastRealRunAt/);
  assert.match(source,/persistedLiveLastRealRunAt/);
  assert.match(source,/prematchNearestBlockerObserved/);
  assert.match(source,/liveNearestBlockerObserved/);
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
  // Bet365 mirror health aggregates intentionally include a totalMarkets count. Keep the privacy
  // assertion scoped to user-facing betting price fields rather than the substring "odds".
  assert.doesNotMatch(source,/\b(?:price|prices|selectionOdd|referenceBookmakerOdd)\b/i);
});