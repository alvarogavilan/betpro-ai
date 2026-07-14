const test = require('node:test');
const assert = require('node:assert/strict');
const { canonicalTeam, compatibleTeam, matchingFixture } = require('../../src/intelligence/intelligence-evidence-join');

const kickoff = '2026-07-14T11:35:00.000Z';

function fixtureRow(id, home, away) {
  return {
    fixture: { id, date: kickoff },
    teams: { home: { id: 1, name: home }, away: { id: 2, name: away } }
  };
}

test('normalizes verified Zhejiang and Qingdao historical names', () => {
  assert.equal(canonicalTeam('Zhejiang'), 'zhejiang professional');
  assert.equal(canonicalTeam('Hangzhou Greentown'), 'zhejiang professional');
  assert.equal(canonicalTeam('Qingdao Hainiu FC'), 'qingdao hainiu');
  assert.equal(canonicalTeam('Qingdao Jonoon'), 'qingdao hainiu');
  assert.equal(compatibleTeam('Zhejiang', 'Hangzhou Greentown'), true);
  assert.equal(compatibleTeam('Qingdao Hainiu FC', 'Qingdao Jonoon'), true);
});

test('matches the real fixture only with exact orientation and kickoff tolerance', () => {
  const rows = [fixtureRow(1523197, 'Hangzhou Greentown', 'Qingdao Jonoon')];
  const match = matchingFixture(rows, {
    homeTeam: 'Zhejiang',
    awayTeam: 'Qingdao Hainiu FC',
    kickoff
  });
  assert.equal(match.fixture.id, 1523197);
  assert.equal(matchingFixture(rows, {
    homeTeam: 'Qingdao Hainiu FC',
    awayTeam: 'Zhejiang',
    kickoff
  }), null);
});