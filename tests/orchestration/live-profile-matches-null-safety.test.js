const test = require('node:test');
const assert = require('node:assert/strict');
const { profileMatches, findProfile, buildLiveCanonicalPick } = require('../../src/orchestration/governed-pick-review-cycle');

// Production-shaped regression: findProfile() returns null (not undefined) when no historical
// profile matches a team name. profileMatches(profile={}) only applies its default for undefined,
// so profileMatches(null) threw "Cannot read properties of null (reading 'matches')" instead of
// reporting zero matches. This crashed buildLiveCanonicalPick()/profilesForLiveEvent() -- and
// therefore the whole liveLane() cycle, since neither call site is wrapped in try/catch --
// for any real LIVE event whose teams have no historical profile, instead of failing closed with
// HOME_HISTORICAL_PROFILE_REQUIRED/AWAY_HISTORICAL_PROFILE_REQUIRED as intended.

test('profileMatches treats a missing (null) profile as zero matches instead of throwing', () => {
  assert.equal(profileMatches(null), 0);
  assert.equal(profileMatches(undefined), 0);
  assert.equal(profileMatches(findProfile([], 'Any Team')), 0);
});

test('buildLiveCanonicalPick fails closed instead of crashing when no historical profile exists for either team', () => {
  const result = buildLiveCanonicalPick({
    event: { fixtureId: '1', homeTeam: 'No Profile Home', awayTeam: 'No Profile Away', minute: 60, radar: { values: { shots: 4 }, bestVerifiedMarket: { selection: 'home', market: 'match_winner' } } },
    scan: { generatedAt: '2026-07-27T10:00:00.000Z' },
    profiles: [],
    consensus: { ok: true, selectedCandidate: { selection: 'home', market: 'match_winner', modelProbability: 0.6, edge: 0.1 }, bet365: { decimalOdd: 2, timestamp: '2026-07-27T10:00:00.000Z' }, quotes: [], bookmakerCount: 3 }
  });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('HOME_HISTORICAL_PROFILE_REQUIRED'));
  assert.ok(result.blockers.includes('AWAY_HISTORICAL_PROFILE_REQUIRED'));
});
