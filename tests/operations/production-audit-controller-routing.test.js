import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = fs.readFileSync('.github/workflows/production-public-audit-observer.yml', 'utf8');

const eventEligibility = /EVENT_NOT_ALLOWED_OR_STARTED|EVENT_ALREADY_STARTED|PREMATCH_EVENT_ALREADY_STARTED|EVENT_INELIGIBLE|STARTED_EVENT/;
const probabilityOrValue = /VALUE|PROBABILITY|EDGE|(?:^|_)EV(?:_|$)/;

test('started/ineligible event blockers route to event eligibility, not probability/value', () => {
  for (const blocker of [
    'EVENT_NOT_ALLOWED_OR_STARTED',
    'EVENT_ALREADY_STARTED',
    'PREMATCH_EVENT_ALREADY_STARTED',
  ]) {
    assert.equal(eventEligibility.test(blocker), true, blocker);
    assert.equal(probabilityOrValue.test(blocker), false, `${blocker} must not match EV`);
  }
});

test('real EV/value blockers still route to probability/value', () => {
  for (const blocker of [
    'EV',
    'NEGATIVE_EV',
    'EV_BELOW_THRESHOLD',
    'VALUE_NOT_POSITIVE',
    'PROBABILITY_MISSING',
    'EDGE_TOO_LOW',
  ]) {
    assert.equal(probabilityOrValue.test(blocker), true, blocker);
  }
});

test('workflow contains the guarded event route before the probability/value route', () => {
  const eventRoute = "category:'EVENT_ELIGIBILITY'";
  const valueRoute = "category:'PROBABILITY_OR_VALUE'";
  const eventIndex = workflow.indexOf(eventRoute);
  const valueIndex = workflow.indexOf(valueRoute);

  assert.notEqual(eventIndex, -1, 'event eligibility route missing from workflow');
  assert.notEqual(valueIndex, -1, 'probability/value route missing from workflow');
  assert.ok(eventIndex < valueIndex, 'event eligibility must be classified before probability/value');
  assert.match(workflow, /\(\?:\^\|_\)EV\(\?:_\|\$\)/);
  assert.doesNotMatch(workflow, /\/VALUE\|PROBABILITY\|EDGE\|EV\//);
});

test('exploratory-only markets are classified as an intentional exclusion, never as an unclassified engine defect', () => {
  assert.match(workflow, /MARKET_EXPLORATORY_ONLY/);
  assert.match(workflow, /category:'EXPECTED_MARKET_EXCLUSION'/);
  assert.match(workflow, /intentional exclusion, not a pick-engine defect/);
  const exploratoryIndex = workflow.indexOf("category:'EXPECTED_MARKET_EXCLUSION'");
  const unclassifiedIndex = workflow.indexOf("category:'UNCLASSIFIED_CURRENT_BLOCKER'");
  assert.notEqual(exploratoryIndex, -1);
  assert.notEqual(unclassifiedIndex, -1);
  assert.ok(exploratoryIndex < unclassifiedIndex);
});

test('exploratory-only routing explicitly preserves automatic market eligibility boundaries', () => {
  const routeLine = workflow.split('\n').find(line => line.includes("category:'EXPECTED_MARKET_EXCLUSION'"));
  assert.ok(routeLine);
  assert.match(routeLine, /Preserve the exploratory-only market boundary/);
  assert.match(routeLine, /instead of widening automatic market eligibility/);
});

test('controller skips an expected exploratory exclusion and searches ranked rejection reasons for an actionable blocker', () => {
  assert.match(workflow, /reportedBlocker/);
  assert.match(workflow, /fallbackCandidates/);
  assert.match(workflow, /rejectionReasons/);
  assert.match(workflow, /sort\(\(a,b\)=>b\.count-a\.count\|\|a\.index-b\.index\)/);
  assert.match(workflow, /if\(route\.category==='EXPECTED_MARKET_EXCLUSION'\)/);
  assert.match(workflow, /if\(candidateRoute\.category==='EXPECTED_MARKET_EXCLUSION'\)continue/);
  assert.match(workflow, /blocker=candidate/);
  assert.match(workflow, /route=candidateRoute/);
});

test('controller evidence records both the reported and actionable blockers', () => {
  assert.match(workflow, /classification:\{reportedBlocker,blocker,category:route\.category/);
  assert.match(workflow, /\*\*Reported blocker:\*\*/);
  assert.match(workflow, /\*\*Current actionable blocker:\*\*/);
});

test('bookmaker-depth failure under provider rate limit routes to provider recovery instead of matching changes', () => {
  assert.match(workflow, /const prematchRecovery=/);
  assert.match(workflow, /const providerContext=/);
  assert.match(workflow, /const providerRateLimited=prematchRecovery\?\.rateLimited===true/);
  assert.match(workflow, /RATE_LIMIT\|QUOTA/);
  assert.match(workflow, /INSUFFICIENT_BOOKMAKERS\|BOOKMAKER_DEPTH\|MARKET_DEPTH/);
  assert.match(workflow, /if\(bookmakerDepthBlocked && providerRateLimited\)/);
  assert.match(workflow, /category:'PROVIDER_OR_LIVE_STATISTICS'/);
  assert.match(workflow, /before changing bookmaker-depth, Bet365, matching or freshness rules/);
});

test('provider-aware reroute preserves the original blocker and records context explicitly', () => {
  assert.match(workflow, /classification:\{reportedBlocker,blocker,category:route\.category,priority:route\.priority,recommendedAction:route\.action,providerRateLimited,bookmakerDepthBlocked\}/);
  assert.match(workflow, /\*\*Provider rate-limit context:\*\*/);
  assert.doesNotMatch(workflow, /blocker='PROVIDER_RATE_LIMIT_BLOCKING_MARKET_DEPTH'/);
});

test('failed mandatory Value revalidation suppresses stale current PICK READY semantics', () => {
  assert.match(workflow, /const rawPicksReady=/);
  assert.match(workflow, /latestReview\?\.attempted===true/);
  assert.match(workflow, /latestReview\?\.reviewRequested===false/);
  assert.match(workflow, /latestReviewBlockers\.some/);
  assert.match(workflow, /EXPECTED_VALUE/);
  assert.match(workflow, /EDGE_NOT_POSITIVE/);
  assert.match(workflow, /const picksReady=latestValueRevalidationFailed\?0:rawPicksReady/);
  assert.match(workflow, /LATEST_MANDATORY_VALUE_REVALIDATION_FAILED/);
});

test('historical verified receipt remains evidence but does not override suppressed current readiness', () => {
  assert.match(workflow, /const verifiedReceipt=audit\?\.verifiedPrivateReceiptEver===true/);
  assert.match(workflow, /rawPicksReadyForReview:rawPicksReady/);
  assert.match(workflow, /readinessSuppressedReason/);
  assert.match(workflow, /const status = picksReady>0/);
  assert.doesNotMatch(workflow, /const status = rawPicksReady>0/);
});
