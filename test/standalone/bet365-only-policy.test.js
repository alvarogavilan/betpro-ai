// P0-7 hardening evidence: confirms the BET365_ONLY policy actually
// enforced by the code /api/admin/picks/scan-now executes - not just what
// .env.example documents. Traced by reading the real import graph:
//   worker-router-base.js:298 handleManualGovernedPickScan(..., cycleRunner
//     = runFeedCronWithPrivateReview)
//   worker-router-base.js:29  imports * as governedPickReviewCycle from
//     '../orchestration/governed-pick-review-cycle.js'
//   governed-pick-review-cycle.js:17 imports evaluateLiveBookmakerPolicy,
//     LIVE_MINIMUM_DECIMAL_ODDS, LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
//     LIVE_PEER_DEPTH_OPTIONAL from '../policy/live-policy.js'
// i.e. src/policy/live-policy.js is the real, live policy source for the
// scan-now execution path, not a doc-only aspiration.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  evaluateLiveBookmakerPolicy,
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
} from '../../src/policy/live-policy.js';
import defaultLivePolicy from '../../src/policy/live-policy.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('live-policy.js declares BET365_ONLY with minimumBookmakersRequired=1 and peerDepthOptional=false', () => {
  assert.equal(defaultLivePolicy.pricingPolicy, 'BET365_ONLY');
  assert.equal(defaultLivePolicy.requiredBookmaker, 'Bet365');
  assert.equal(LIVE_REQUIRED_BOOKMAKER, 'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, false);
});

test('evaluateLiveBookmakerPolicy: a live quote WITH a Bet365 line is accepted (BET365_ONLY, no peer consensus required)', () => {
  const result = evaluateLiveBookmakerPolicy([
    { bookmaker: 'bet365', odd: 1.85, selection: 'home' },
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.pricingPolicy, 'BET365_ONLY');
  assert.equal(result.minimumBookmakersRequired, 1);
  assert.equal(result.peerDepthOptional, false);
  assert.deepEqual(result.blockers, []);
});

test('evaluateLiveBookmakerPolicy: no Bet365 quote present => BET365_VERIFICATION_REQUIRED (LIVE), never a peer-consensus requirement', () => {
  const result = evaluateLiveBookmakerPolicy([
    { bookmaker: 'unibet', odd: 1.90, selection: 'home' },
    { bookmaker: 'pinnacle', odd: 1.88, selection: 'home' },
  ]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, ['BET365_VERIFICATION_REQUIRED']);
  assert.equal(result.pricingPolicy, 'BET365_ONLY');
  // Never falls back to accepting on peer-bookmaker presence alone.
  assert.equal(result.bet365, null);
});

test('evaluateLiveBookmakerPolicy: extra non-Bet365 quotes present alongside a valid Bet365 quote do not change the outcome (no peer consensus is required or consulted)', () => {
  const withPeers = evaluateLiveBookmakerPolicy([
    { bookmaker: 'bet365', odd: 1.85, selection: 'home' },
    { bookmaker: 'unibet', odd: 1.90, selection: 'home' },
  ]);
  const withoutPeers = evaluateLiveBookmakerPolicy([
    { bookmaker: 'bet365', odd: 1.85, selection: 'home' },
  ]);
  assert.equal(withPeers.ok, true);
  assert.equal(withPeers.bookmakerCount, withoutPeers.bookmakerCount, 'peer bookmaker presence must not affect bookmakerCount under BET365_ONLY');
});

test('no THREE_BOOKMAKER_CONSENSUS_REQUIRED dependency exists in production code (src/ or worker.js)', () => {
  // NOTE: the string does appear elsewhere in the repo - in
  // docs/LIVE_POLICY_AUTHORITY.md ("must not be used as a promotion
  // blocker anywhere") and in regression tests that assert its ABSENCE
  // (e.g. tests/live-three-bookmaker-governance-regression.test.js:17 -
  // `assert.doesNotMatch(policySource, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/)`).
  // Those are guards *against* it, not uses of it - scoping this check to
  // production code (src/, worker.js) is what actually proves the app
  // doesn't require it; a repo-wide grep would false-positive on its own
  // regression tests and documentation.
  const rg = spawnGrep('THREE_BOOKMAKER_CONSENSUS_REQUIRED', ['src', 'worker.js']);
  assert.equal(rg.length, 0, `found unexpected THREE_BOOKMAKER_CONSENSUS_REQUIRED references in production code: ${JSON.stringify(rg)}`);
});

test('no Unibet-mandatory requirement exists in the live/prematch bookmaker policy modules', () => {
  const policySource = readFileSync(path.join(REPO_ROOT, 'src', 'policy', 'live-policy.js'), 'utf8');
  assert.doesNotMatch(policySource, /unibet/i, 'live-policy.js must not require Unibet');
});

test('feed-pipeline.js (PREMATCH consensus path) requires exactly MIN_VALID_BOOKMAKERS=1 and Bet365, and blocks with bet365_verification_required when Bet365 is missing', () => {
  const source = readFileSync(path.join(REPO_ROOT, 'src', 'ingestion', 'feed-pipeline.js'), 'utf8');
  assert.match(source, /const\s+MIN_VALID_BOOKMAKERS\s*=\s*1\s*;/, 'MIN_VALID_BOOKMAKERS must be 1, not a multi-bookmaker consensus requirement');
  assert.match(source, /reasonCode\s*=\s*bet365Book\s*\?\s*'insufficient_bookmakers'\s*:\s*'bet365_verification_required'/, 'missing Bet365 quote must produce the bet365_verification_required blocker');
  assert.match(source, /pricingPolicy\s*:\s*'BET365_ONLY'/, 'the consensus trace object must self-report pricingPolicy: BET365_ONLY');
});

test('governed-pick-review-cycle.js (the real scan-now cycle runner dependency) imports the BET365_ONLY policy, proving it is on the live execution path, not just documented', () => {
  const source = readFileSync(path.join(REPO_ROOT, 'src', 'orchestration', 'governed-pick-review-cycle.js'), 'utf8');
  assert.match(source, /from\s*['"]\.\.\/policy\/live-policy\.js['"]/, 'governed-pick-review-cycle.js must import from ../policy/live-policy.js');
  assert.match(source, /evaluateLiveBookmakerPolicy/, 'governed-pick-review-cycle.js must use evaluateLiveBookmakerPolicy');
});

test('worker-router-base.js wires governed-pick-review-cycle.js into the exact cycleRunner used by scan-now', () => {
  const source = readFileSync(path.join(REPO_ROOT, 'src', 'runtime', 'worker-router-base.js'), 'utf8');
  assert.match(source, /import \* as governedPickReviewCycle from '\.\.\/orchestration\/governed-pick-review-cycle\.js'/);
  assert.match(source, /cycleRunner\s*=\s*runFeedCronWithPrivateReview/, 'handleManualGovernedPickScan must default to runFeedCronWithPrivateReview');
  assert.match(source, /governedPickReviewCycle\.(liveLane|combinationLane)/, 'runFeedCronWithPrivateReview must actually call into governedPickReviewCycle');
});

function spawnGrep(pattern, scopePaths = []) {
  try {
    const out = execFileSync('git', ['grep', '-l', pattern, '--', ...scopePaths], { cwd: REPO_ROOT, encoding: 'utf8' });
    return out.split('\n').filter(Boolean);
  } catch (err) {
    // git grep exits 1 with no output when there are zero matches - that's
    // the expected/desired outcome here, not an error.
    if (err.status === 1) return [];
    throw err;
  }
}
