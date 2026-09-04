const test = require('node:test');
const assert = require('node:assert/strict');

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

function fixtureRow(id, date, homeId, awayId, { leagueId = 1, season = 2026, htHome, htAway, status = 'FT' } = {}) {
  return {
    fixture: { id, date, status: { short: status } },
    league: { id: leagueId, name: 'Test League', country: 'Testland', season },
    teams: { home: { id: homeId, name: 'Home' }, away: { id: awayId, name: 'Away' } },
    goals: { home: htHome, away: htAway },
    score: { halftime: { home: htHome, away: htAway }, fulltime: { home: htHome, away: htAway } }
  };
}

function tapeWith(snapshots) { return { model: 'live-first-half-stat-tape-v1', fixtureId: 901, snapshots }; }
function snap(minute, scoreline) { return { fixtureId: 901, homeTeamId: '10', awayTeamId: '20', minute, scoreline, home: { shotsOnTarget: 3, totalShots: 6, xg: 0.4, corners: 2, dangerousAttacks: 20, redCards: 0 }, away: { shotsOnTarget: 1, totalShots: 3, xg: 0.2, corners: 1, dangerousAttacks: 10, redCards: 0 } }; }

test('labelFirstHalfSnapshots resolves real per-snapshot outcomes off a real half-time score', async () => {
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const tape = tapeWith([snap(10, '0-0'), snap(25, '1-0'), snap(40, '1-0')]);
  const fixtureRowResolved = { status: 'FT', score: { halftime: { home: 2, away: 0 } } };

  const labeled = mod.labelFirstHalfSnapshots(tape, fixtureRowResolved);
  assert.equal(labeled.observationStatus, 'RESOLVED');
  assert.deepEqual(labeled.halfTimeScore, { home: 2, away: 0 });

  const [at10, at25, at40] = labeled.labeledSnapshots;
  assert.equal(at10.outcome.available, true);
  assert.equal(at10.outcome.homeScoredAfter, true);
  assert.equal(at10.outcome.awayScoredAfter, false);
  assert.equal(at10.outcome.anotherGoalAfter, true);
  assert.equal(at10.outcome.nextGoalMinute, 25, 'the next archived snapshot showing an increased score is minute 25');
  assert.equal(at10.outcome.nextGoalMinuteBasis, 'EARLIEST_LATER_ARCHIVED_SNAPSHOT_WITH_INCREASED_SCORE');

  // Real half-time is 2-0 but the tape itself never captured a snapshot showing that second goal --
  // this must be reported honestly as "confirmed but not observed", never guessed at a minute.
  assert.equal(at25.outcome.anotherGoalAfter, true);
  assert.equal(at25.outcome.nextGoalMinute, null);
  assert.equal(at25.outcome.nextGoalMinuteBasis, 'GOAL_CONFIRMED_BY_HALF_TIME_SCORE_BUT_NOT_OBSERVED_WITHIN_ARCHIVED_TAPE');

  assert.equal(at40.outcome.homeScoredAfter, true);
  assert.equal(at40.outcome.nextGoalMinute, null);
});

test('labelFirstHalfSnapshots never labels a snapshot whose first half genuinely never concluded', async () => {
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const tape = tapeWith([snap(10, '0-0')]);

  const notIngested = mod.labelFirstHalfSnapshots(tape, null);
  assert.equal(notIngested.observationStatus, 'PENDING_UNRESOLVED');
  assert.equal(notIngested.reason, 'FIXTURE_NOT_YET_INGESTED_INTO_WAREHOUSE');
  assert.equal(notIngested.labeledSnapshots[0].outcome.available, false);

  const stillLive = mod.labelFirstHalfSnapshots(tape, { status: '1H', score: {} });
  assert.equal(stillLive.observationStatus, 'PENDING_UNRESOLVED');
  assert.equal(stillLive.reason, 'FIXTURE_STATUS_1H_NOT_YET_TERMINAL');

  const missingHalfTime = mod.labelFirstHalfSnapshots(tape, { status: 'FT', score: { halftime: {} } });
  assert.equal(missingHalfTime.observationStatus, 'PENDING_UNRESOLVED');
  assert.equal(missingHalfTime.reason, 'HALF_TIME_SCORE_NOT_YET_INGESTED');

  const postponed = mod.labelFirstHalfSnapshots(tape, { status: 'PST', score: {} });
  assert.equal(postponed.observationStatus, 'TERMINATED_BEFORE_RESOLUTION');
  assert.equal(postponed.reason, 'FIXTURE_STATUS_PST');
  assert.equal(postponed.labeledSnapshots[0].outcome.available, false);

  const abandoned = mod.labelFirstHalfSnapshots(tape, { status: 'ABD', score: {} });
  assert.equal(abandoned.observationStatus, 'TERMINATED_BEFORE_RESOLUTION');

  // A real, transient in-play status (suspended/interrupted) is honestly PENDING, never terminated.
  const suspended = mod.labelFirstHalfSnapshots(tape, { status: 'SUSP', score: {} });
  assert.equal(suspended.observationStatus, 'PENDING_UNRESOLVED');
});

test('labelFirstHalfSnapshots never fabricates a baseline for a snapshot with no captured scoreline', async () => {
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const tape = tapeWith([{ ...snap(10, null) }]);
  const labeled = mod.labelFirstHalfSnapshots(tape, { status: 'FT', score: { halftime: { home: 1, away: 0 } } });
  assert.equal(labeled.observationStatus, 'RESOLVED');
  assert.equal(labeled.labeledSnapshots[0].outcome.available, false);
  assert.equal(labeled.labeledSnapshots[0].outcome.reason, 'SNAPSHOT_SCORELINE_NOT_CAPTURED');
});

test('sideOutcome projects home/away labels onto a team\'s own perspective', async () => {
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const outcome = { available: true, homeScoredAfter: true, awayScoredAfter: false };
  assert.deepEqual(mod.sideOutcome(outcome, 'home'), { ...outcome, side: 'home', ownScoredAfter: true, opponentScoredAfter: false });
  assert.deepEqual(mod.sideOutcome(outcome, 'away'), { ...outcome, side: 'away', ownScoredAfter: false, opponentScoredAfter: true });
});

test('resolveFixtureRow finds the real fixture row via either team\'s own ingested history', async () => {
  const { ingestSeasonFixtures } = await import('../../src/intelligence/private-football-warehouse.js');
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [fixtureRow(901, '2026-08-30T20:00:00Z', 10, 20, { htHome: 2, htAway: 0 })], { leagueId: 1, season: 2026 });

  const viaHome = await mod.resolveFixtureRow(env, { fixtureId: 901, homeTeamId: '10', awayTeamId: '999999' });
  assert.equal(viaHome.canonicalId, 'api-football:fixture:901');

  const viaAway = await mod.resolveFixtureRow(env, { fixtureId: 901, homeTeamId: '999999', awayTeamId: '20' });
  assert.equal(viaAway.canonicalId, 'api-football:fixture:901');

  const notFound = await mod.resolveFixtureRow(env, { fixtureId: 12345, homeTeamId: '10', awayTeamId: '20' });
  assert.equal(notFound, null);
});

test('labelPendingFirstHalfOutcomes resolves a genuinely concluded fixture end to end and persists per-team outcome records', async () => {
  const archive = await import('../../src/intelligence/live-first-half-stat-archive.js');
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const env = { LIVE_KV: kv() };

  function scanEvent(minute, scoreline) {
    return { fixtureId: 901, homeTeamId: '10', awayTeamId: '20', homeTeam: 'Home', awayTeam: 'Away', minute, status: '1H', scoreline, leagueId: 1, season: 2026, radar: { period: '1H', values: { home: { shotsOnTarget: 3, totalShots: 6, xg: 0.4, corners: 2, dangerousAttacks: 20 }, away: { shotsOnTarget: 1, totalShots: 3, xg: 0.2, corners: 1, dangerousAttacks: 10 } } } };
  }
  async function scan(minute, scoreline, at) { await env.LIVE_KV.put(archive.SNAPSHOT_KEY, JSON.stringify({ generatedAt: at, events: [scanEvent(minute, scoreline)] })); return archive.archiveFirstHalfLiveStats(env); }

  await scan(10, '0-0', '2026-08-30T20:10:00Z');
  await scan(25, '1-0', '2026-08-30T20:25:00Z');
  await scan(40, '1-0', '2026-08-30T20:40:00Z');

  // Not yet ingested into the warehouse -- must stay pending, no label yet.
  const firstRun = await mod.labelPendingFirstHalfOutcomes(env, { nowMs: Date.parse('2026-08-30T20:45:00Z') });
  assert.equal(firstRun.stillPending, 1);
  assert.equal(firstRun.remainingPending, 1);

  // The normal warehouse backfill lane later ingests this exact fixture with its real half-time score.
  await warehouse.ingestSeasonFixtures(env, [fixtureRow(901, '2026-08-30T18:00:00Z', 10, 20, { leagueId: 1, season: 2026, htHome: 2, htAway: 0 })], { leagueId: 1, season: 2026 });

  const secondRun = await mod.labelPendingFirstHalfOutcomes(env, { nowMs: Date.parse('2026-08-30T21:00:00Z') });
  assert.equal(secondRun.resolved, 1);
  assert.equal(secondRun.remainingPending, 0);

  const homeHistory = await mod.loadTeamFirstHalfOutcomeHistory(env, '10');
  assert.equal(homeHistory.records.length, 3);
  const homeAt10 = homeHistory.records.find(row => row.minute === 10);
  assert.equal(homeAt10.ownScoredAfter, true);
  assert.equal(homeAt10.opponentScoredAfter, false);
  assert.equal(homeAt10.leagueId, '1');
  assert.equal(homeAt10.season, '2026');
  assert.equal(homeAt10.minuteBracket, '0-10');

  const awayHistory = await mod.loadTeamFirstHalfOutcomeHistory(env, '20');
  const awayAt10 = awayHistory.records.find(row => row.minute === 10);
  assert.equal(awayAt10.ownScoredAfter, false);
  assert.equal(awayAt10.opponentScoredAfter, true);
});

test('labelPendingFirstHalfOutcomes never persists outcome records for a terminated fixture', async () => {
  const archive = await import('../../src/intelligence/live-first-half-stat-archive.js');
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const env = { LIVE_KV: kv() };

  await env.LIVE_KV.put(archive.SNAPSHOT_KEY, JSON.stringify({ generatedAt: '2026-08-30T20:10:00Z', events: [{ fixtureId: 902, homeTeamId: '11', awayTeamId: '21', minute: 15, status: '1H', scoreline: '0-0', radar: { period: '1H', values: { home: { shotsOnTarget: 2 }, away: { shotsOnTarget: 1 } } } }] }));
  await archive.archiveFirstHalfLiveStats(env);

  await warehouse.ingestSeasonFixtures(env, [fixtureRow(902, '2026-08-30T18:00:00Z', 11, 21, { status: 'PST', htHome: null, htAway: null })], { leagueId: 1, season: 2026 });

  const result = await mod.labelPendingFirstHalfOutcomes(env, { nowMs: Date.parse('2026-08-30T21:00:00Z') });
  assert.equal(result.terminated, 1);
  assert.equal(result.remainingPending, 0);

  const homeHistory = await mod.loadTeamFirstHalfOutcomeHistory(env, '11');
  assert.equal(homeHistory, null, 'a terminated fixture must never contribute a fabricated outcome record');
});

test('labelPendingFirstHalfOutcomes gives up honestly on a fixture that never reaches a real terminal status', async () => {
  const archive = await import('../../src/intelligence/live-first-half-stat-archive.js');
  const mod = await import('../../src/intelligence/live-first-half-outcome-labeling.js');
  const env = { LIVE_KV: kv() };

  await env.LIVE_KV.put(archive.SNAPSHOT_KEY, JSON.stringify({ generatedAt: '2026-08-30T10:00:00Z', events: [{ fixtureId: 903, homeTeamId: '12', awayTeamId: '22', minute: 20, status: '1H', scoreline: '0-0', radar: { period: '1H', values: { home: { shotsOnTarget: 2 }, away: { shotsOnTarget: 1 } } } }] }));
  await archive.archiveFirstHalfLiveStats(env);

  const wayLater = Date.parse('2026-08-30T10:00:00Z') + (7 * 60 * 60 * 1000);
  const result = await mod.labelPendingFirstHalfOutcomes(env, { nowMs: wayLater });
  assert.equal(result.unresolvedStale, 1);
  assert.equal(result.remainingPending, 0);

  const tape = JSON.parse(await env.LIVE_KV.get(`${archive.FIXTURE_PREFIX}903`));
  assert.equal(tape.firstHalfOutcome.observationStatus, 'UNRESOLVED_STALE');
});
