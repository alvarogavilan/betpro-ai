const test = require('node:test');
const assert = require('node:assert/strict');
const {
  canonicalFixtureTeam,
  sameProviderFixture,
  mergeProviderEvents
} = require('../src/ingestion/provider-orchestrator');

test('canonicalFixtureTeam removes accents and club noise', () => {
  assert.equal(canonicalFixtureTeam('PFC Levski Sófia'), 'levski sofia');
  assert.equal(canonicalFixtureTeam('The New Saints FC'), 'the new saints');
});

test('sameProviderFixture keeps orientation and ten-minute boundary', () => {
  const left = { homeTeam:'The New Saints FC', awayTeam:'Sabah FK', kickoff:'2026-07-14T17:30:00.000Z' };
  assert.equal(sameProviderFixture(left, { homeTeam:'The New Saints', awayTeam:'Sabah', kickoff:'2026-07-14T17:39:59.000Z' }), true);
  assert.equal(sameProviderFixture(left, { homeTeam:'Sabah FK', awayTeam:'The New Saints FC', kickoff:'2026-07-14T17:30:00.000Z' }), false);
  assert.equal(sameProviderFixture(left, { homeTeam:'The New Saints', awayTeam:'Sabah', kickoff:'2026-07-14T17:40:01.000Z' }), false);
});

test('mergeProviderEvents preserves active events and adds only uncovered consensus fixtures', () => {
  const active = [
    { id:'active-1', homeTeam:'The New Saints FC', awayTeam:'Sabah FK', kickoff:'2026-07-14T17:30:00.000Z' }
  ];
  const consensus = [
    { id:'duplicate', homeTeam:'The New Saints', awayTeam:'Sabah', kickoff:'2026-07-14T17:30:00.000Z' },
    { id:'new-1', homeTeam:'Shamrock Rovers', awayTeam:'Floriana F.C.', kickoff:'2026-07-14T19:00:00.000Z' }
  ];
  const merged = mergeProviderEvents(active, consensus);
  assert.deepEqual(merged.map(event => event.id), ['active-1', 'new-1']);
});
