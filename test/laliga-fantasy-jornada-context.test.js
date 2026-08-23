import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CONCURRENT_REQUESTS,
  CACHE_TTL_SECONDS,
  parseCurrentWeek,
  parseTeamsMaster,
  parseCalendar,
  parseRecentForm,
  fixtureForTeam
} from '../src/fantasy/laliga-fantasy-jornada-context.js';
import { deriveExpectedPoints } from '../src/fantasy/fantasy-manager-engine.js';

test('keeps jornada enrichment bounded and cached', () => {
  assert.equal(MAX_CONCURRENT_REQUESTS, 6);
  assert.equal(CACHE_TTL_SECONDS, 21600);
});

test('normalizes the current Fantasy week without inventing dates', () => {
  const week = parseCurrentWeek({
    weekNumber: '3',
    nextWeek: 4,
    openingWeekDate: '2026-08-21T19:00:00Z',
    closingWeekDate: '2026-08-24T21:00:00Z',
    isLive: true
  });
  assert.equal(week.weekNumber, 3);
  assert.equal(week.nextWeek, 4);
  assert.equal(week.isLive, true);
  assert.equal(parseCurrentWeek({ nope: true }), null);
});

test('maps official calendar to the player opponent and home/away status', () => {
  const teams = parseTeamsMaster([
    { id: 10, name: 'Betis', shortName: 'BET' },
    { id: 20, name: 'Rival', shortName: 'RIV' }
  ]);
  const calendar = parseCalendar({ elements: [{
    id: 'm1',
    matchDate: '2026-08-23T19:00:00Z',
    localId: 10,
    visitorId: 20,
    matchState: 0
  }] }, teams);
  assert.equal(calendar.length, 1);
  assert.deepEqual(fixtureForTeam('10', calendar), {
    matchId: 'm1',
    date: '2026-08-23T19:00:00Z',
    home: true,
    opponentId: '20',
    opponent: 'Rival',
    matchState: 0
  });
  assert.equal(fixtureForTeam('999', calendar), null);
});

test('recent form uses only completed weeks before the current jornada', () => {
  const form = parseRecentForm({ playerMaster: {
    id: 'p1',
    teamId: '10',
    lastStats: [
      { weekNumber: 1, totalPoints: 4 },
      { weekNumber: 2, points: 8 },
      { weekNumber: 3, weekPoints: 20 }
    ]
  } }, 3);
  assert.equal(form.playerId, 'p1');
  assert.equal(form.last5Avg, 6);
  assert.equal(form.gamesObserved, 2);
  assert.deepEqual(form.recentWeeks.map(item => item.weekNumber), [1, 2]);
});

test('recent Fantasy form materially informs expected-points ranking', () => {
  const baseline = deriveExpectedPoints({ averagePoints: 5, startProbability: 1 });
  const inForm = deriveExpectedPoints({ averagePoints: 5, last5Avg: 9, startProbability: 1 });
  assert.ok(inForm > baseline);
});

test('malformed recent stats do not fabricate form', () => {
  const form = parseRecentForm({ id: 'p1', lastStats: [{ weekNumber: 'x', points: null }] }, 3);
  assert.equal(form.last5Avg, null);
  assert.equal(form.gamesObserved, 0);
});
