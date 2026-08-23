import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStanding, buildLeagueContext } from '../src/fantasy/laliga-fantasy-league-context.js';

const raw = {
  elements: [
    { position: 1, points: 100, team: { id: 'a', manager: { managerName: 'Líder' }, teamPoints: 100 } },
    { position: 2, points: 90, team: { id: 'mine', manager: { managerName: 'Yo' }, teamPoints: 90 } },
    { position: 3, points: 80, team: { id: 'c', manager: { managerName: 'Tercero' }, teamPoints: 80 } }
  ]
};

test('parses current private league standing conservatively', () => {
  const standing = parseStanding(raw);
  assert.equal(standing.length, 3);
  assert.equal(standing[0].teamId, 'a');
  assert.equal(standing[1].position, 2);
  assert.equal(standing[1].points, 90);
});

test('reports exact chase position and gaps without inventing strategy thresholds', () => {
  const context = buildLeagueContext(raw, 'mine');
  assert.equal(context.available, true);
  assert.equal(context.state, 'CHASING');
  assert.equal(context.position, 2);
  assert.equal(context.points, 90);
  assert.equal(context.managers, 3);
  assert.equal(context.gapToLeader, 10);
  assert.equal(context.nextTarget.managerName, 'Líder');
  assert.equal(context.nextTarget.gap, 10);
  assert.equal(context.nearestChaser.managerName, 'Tercero');
  assert.equal(context.nearestChaser.lead, 10);
});

test('reports a lead without fabricating a challenger when none exists', () => {
  const context = buildLeagueContext(raw, 'a');
  assert.equal(context.state, 'LEADING');
  assert.equal(context.position, 1);
  assert.equal(context.gapToLeader, 0);
  assert.equal(context.leadOverSecond, 10);
  assert.equal(context.nextTarget, null);
  assert.equal(context.nearestChaser.managerName, 'Yo');
});

test('does not pretend the own team exists when standing identity does not match', () => {
  const context = buildLeagueContext(raw, 'missing');
  assert.equal(context.available, false);
  assert.equal(context.reason, 'OWN_TEAM_NOT_IN_STANDING');
  assert.equal(context.managers, 3);
});

test('explicit adjacent-position lookup handles non-consecutive standings safely', () => {
  const ranking = [
    { teamId: 'a', position: 1, points: 100, managerName: 'A' },
    { teamId: 'mine', position: 3, points: 80, managerName: 'Yo' },
    { teamId: 'd', position: 5, points: 60, managerName: 'D' }
  ];
  const context = buildLeagueContext(ranking, 'mine');
  assert.equal(context.position, 3);
  assert.equal(context.nextTarget, null);
  assert.equal(context.nearestChaser, null);
  assert.equal(context.gapToLeader, 20);
});

test('malformed entries are skipped instead of being coerced into valid ranks', () => {
  const standing = parseStanding({ elements: [
    { position: null, points: 50, team: { id: 'x' } },
    { position: 1, points: null, team: { id: 'y' } },
    { position: 1, points: 70, team: null }
  ] });
  assert.deepEqual(standing, []);
});
