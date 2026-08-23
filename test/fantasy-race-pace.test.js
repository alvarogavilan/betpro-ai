import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL_LALIGA_WEEKS,
  actionableWeeksRemaining,
  buildRacePace,
  serializeRacePace,
  parseRacePaceCookie,
  addRacePaceToPlan
} from '../src/fantasy/fantasy-race-pace.js';

test('uses 38 LALIGA matchweeks', () => {
  assert.equal(TOTAL_LALIGA_WEEKS, 38);
});

test('counts current week when it has not started and excludes it when live', () => {
  assert.equal(actionableWeeksRemaining({ weekNumber: 2, isLive: false }), 37);
  assert.equal(actionableWeeksRemaining({ weekNumber: 2, isLive: true }), 36);
});

test('computes exact net catch-up pace while chasing', () => {
  const pace = buildRacePace({ available: true, state: 'CHASING', gapToLeader: 18 }, { weekNumber: 2, isLive: true });
  assert.equal(pace.available, true);
  assert.equal(pace.actionableWeeksRemaining, 36);
  assert.equal(pace.gapToLeader, 18);
  assert.equal(pace.requiredNetGainPerRemainingWeek, 0.5);
});

test('computes leader cushion pace without inventing risk thresholds', () => {
  const pace = buildRacePace({ available: true, state: 'LEADING', leadOverSecond: 9 }, { weekNumber: 2, isLive: false });
  assert.equal(pace.actionableWeeksRemaining, 37);
  assert.equal(pace.leadOverSecond, 9);
  assert.equal(pace.cushionPerRemainingWeek, Number((9 / 37).toFixed(3)));
});

test('fails closed when week or standings are unavailable', () => {
  assert.equal(buildRacePace({ available: false }, { weekNumber: 2 }).available, false);
  assert.equal(buildRacePace({ available: true, state: 'CHASING', gapToLeader: 5 }, {}).available, false);
});

test('fails closed on unknown league state or missing direct-rival gap', () => {
  assert.equal(buildRacePace({ available: true, state: 'UNKNOWN', gapToLeader: 5 }, { weekNumber: 2 }).reason, 'LEAGUE_STATE_UNAVAILABLE');
  assert.equal(buildRacePace({ available: true, state: 'CHASING', gapToLeader: null }, { weekNumber: 2 }).reason, 'LEADER_GAP_UNAVAILABLE');
  assert.equal(buildRacePace({ available: true, state: 'LEADING', leadOverSecond: null }, { weekNumber: 2 }).reason, 'SECOND_PLACE_GAP_UNAVAILABLE');
});

test('short-lived race cookie contains only compact numeric race facts', () => {
  const pace = buildRacePace({ available: true, state: 'CHASING', gapToLeader: 18 }, { weekNumber: 2, isLive: true });
  const serialized = serializeRacePace(pace);
  const decoded = JSON.parse(decodeURIComponent(serialized));
  assert.deepEqual(Object.keys(decoded).sort(), ['g', 'p', 'r', 's', 'w']);
  assert.equal(decoded.s, 'C');
  assert.equal(decoded.g, 18);
  const parsed = parseRacePaceCookie(serialized);
  assert.equal(parsed.requiredNetGainPerRemainingWeek, 0.5);
});

test('adds visible catch-up context without changing any sporting recommendation', () => {
  const plan = { priorities: [{ priority: 1, action: 'BUY', player: 'A' }, { priority: 2, action: 'SET_LINEUP' }] };
  const pace = { available: true, state: 'CHASING', gapToLeader: 18, actionableWeeksRemaining: 36, requiredNetGainPerRemainingWeek: 0.5 };
  const result = addRacePaceToPlan(plan, pace);
  assert.equal(result.priorities[0].action, 'RITMO DE REMONTADA');
  assert.match(result.priorities[0].reason, /0\.500/);
  assert.deepEqual(result.priorities.slice(1).map(item => item.action), ['BUY', 'SET_LINEUP']);
});
