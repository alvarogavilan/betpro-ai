const test = require('node:test');
const assert = require('node:assert/strict');
const {
  repairMojibake,
  canonicalTeam,
  compatibleTeam,
  teamSearchTerms,
  matchingFixture
} = require('../src/intelligence/intelligence-evidence-join');

test('repairs mojibake and canonicalizes Kauno Zalgiris', () => {
  assert.equal(repairMojibake('FK Kauno Å½algiris'), 'FK Kauno Žalgiris');
  assert.equal(canonicalTeam('FK Kauno Å½algiris'), 'kauno zalgiris');
  assert.equal(compatibleTeam('FK Kauno Å½algiris', 'Kauno Žalgiris'), true);
});

test('provides verified European club search terms', () => {
  assert.ok(teamSearchTerms('FC Ararat-Armenia').some(term => canonicalTeam(term) === 'ararat armenia'));
  assert.ok(teamSearchTerms('PFC Levski Sofia').includes('Levski'));
  assert.ok(teamSearchTerms('FC Drita').includes('Drita Gjilan'));
  assert.ok(teamSearchTerms('FK Kauno Å½algiris').some(term => canonicalTeam(term) === 'kauno zalgiris'));
});

test('keeps orientation and ten-minute kickoff boundary', () => {
  const rows = [{ fixture:{ id:123, date:'2026-07-14T18:00:00.000Z' }, teams:{ home:{ id:1, name:'Drita' }, away:{ id:2, name:'Kauno Zalgiris' } } }];
  assert.equal(matchingFixture(rows, { homeTeam:'FC Drita', awayTeam:'FK Kauno Å½algiris', kickoff:'2026-07-14T18:09:59.000Z' })?.fixture?.id, 123);
  assert.equal(matchingFixture(rows, { homeTeam:'FK Kauno Å½algiris', awayTeam:'FC Drita', kickoff:'2026-07-14T18:00:00.000Z' }), null);
  assert.equal(matchingFixture(rows, { homeTeam:'FC Drita', awayTeam:'FK Kauno Å½algiris', kickoff:'2026-07-14T18:10:01.000Z' }), null);
});
