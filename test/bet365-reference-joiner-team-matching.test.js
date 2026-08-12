const assert = require('node:assert/strict');
const test = require('node:test');
const matcher = require('../src/ingestion/bet365-reference-joiner.js');

test('normalizes harmless club suffixes', () => {
  assert.equal(matcher.compatibleTeam('Abha Club', 'Abha'), true);
  assert.equal(matcher.compatibleTeam('Abha', 'Abha Club'), true);
});

test('accepts one-character transliteration variants', () => {
  assert.equal(matcher.compatibleTeam('Al-Hazem', 'Al-Hazm'), true);
  assert.equal(matcher.compatibleTeam('Al-Hazm', 'Al-Hazem'), true);
});

test('requires both teams and kickoff window before fixture join', () => {
  const opportunity = {
    homeTeam: 'Abha Club',
    awayTeam: 'Al-Hazem',
    kickoff: '2026-08-12T20:00:00Z'
  };
  assert.equal(matcher.sameFixture(opportunity, {
    homeTeam: 'Abha',
    awayTeam: 'Al-Hazm',
    startsAt: '2026-08-12T20:06:00Z'
  }), true);
  assert.equal(matcher.sameFixture(opportunity, {
    homeTeam: 'Abha',
    awayTeam: 'Al-Hilal',
    startsAt: '2026-08-12T20:06:00Z'
  }), false);
  assert.equal(matcher.sameFixture(opportunity, {
    homeTeam: 'Abha',
    awayTeam: 'Al-Hazm',
    startsAt: '2026-08-12T20:11:00Z'
  }), false);
});

test('fails closed on unrelated one-edit clubs', () => {
  assert.equal(matcher.compatibleTeam('Real Madrid', 'Real Madriz'), true);
  assert.equal(matcher.sameTeams(
    { homeTeam: 'Real Madrid', awayTeam: 'Real Betis' },
    { homeTeam: 'Real Madriz', awayTeam: 'Real Madrid' }
  ), false);
});

test('does not allow more than one fuzzy token difference', () => {
  assert.equal(matcher.compatibleTeam('Alpha United', 'Alphi Unitea'), false);
});
