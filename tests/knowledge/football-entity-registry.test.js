import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createFootballEntity,
  createRegistrySnapshot,
  mergeRegistrySnapshots,
  canUseForPickEvidence
} from '../../src/knowledge/football-entity-registry.js';

function entity(input = {}) {
  return createFootballEntity({
    id:input.id,
    type:input.type || 'TEAM',
    name:input.name || input.id,
    aliases:input.aliases || [],
    provenance:{
      sourceUrl:`https://example.com/${input.id}`,
      retrievedAt:input.retrievedAt || '2026-07-17T12:00:00Z',
      licence:'OPEN_DATA'
    },
    verification:input.verified === false ? undefined : {
      status:'VERIFIED',
      checkedAt:input.retrievedAt || '2026-07-17T12:00:00Z',
      checkedBy:'football-research'
    }
  });
}

test('creates a canonical football entity with provenance', () => {
  const record = createFootballEntity({
    id: 'club:real-betis',
    type: 'CLUB',
    name: 'Real Betis',
    aliases: ['Betis', 'Real Betis', 'Betis'],
    country: 'ES',
    provenance: {
      sourceUrl: 'https://example.com/club',
      retrievedAt: '2026-07-17T12:00:00Z',
      licence: 'OPEN_DATA'
    },
    verification: {
      status: 'VERIFIED',
      checkedAt: '2026-07-17T12:01:00Z',
      checkedBy: 'football-research'
    }
  });

  assert.deepEqual(record.aliases, ['Betis', 'Real Betis']);
  assert.equal(canUseForPickEvidence(record), true);
});

test('does not allow unverified records as pick evidence', () => {
  const record = createFootballEntity({
    id: 'player:test',
    type: 'PLAYER',
    name: 'Test Player',
    provenance: {
      sourceUrl: 'https://example.com/player',
      retrievedAt: '2026-07-17T12:00:00Z',
      licence: 'OPEN_DATA'
    }
  });

  assert.equal(canUseForPickEvidence(record), false);
});

test('rejects duplicate ids in a registry snapshot', () => {
  const record = entity({ id:'competition:test',type:'COMPETITION',name:'Test Competition' });
  assert.throws(() => createRegistrySnapshot([record, record]), /duplicate football entity id/);
});

test('merges new entities without deleting accumulated knowledge', () => {
  const current=createRegistrySnapshot([entity({ id:'team:alpha' })]);
  const incoming=createRegistrySnapshot([entity({ id:'team:beta' })]);
  const result=mergeRegistrySnapshots(current,incoming,'2026-07-17T13:00:00Z');
  assert.equal(result.snapshot.entityCount,2);
  assert.deepEqual(result.snapshot.entities.map(item=>item.id),['team:alpha','team:beta']);
  assert.equal(result.metrics.inserted,1);
  assert.equal(result.metrics.destructiveDeletes,0);
  assert.equal(result.metrics.cumulative,true);
});

test('never replaces verified knowledge with an unverified duplicate', () => {
  const verified=entity({ id:'team:alpha',retrievedAt:'2026-07-17T12:00:00Z' });
  const unverified=entity({ id:'team:alpha',retrievedAt:'2026-07-17T13:00:00Z',verified:false });
  const result=mergeRegistrySnapshots(createRegistrySnapshot([verified]),createRegistrySnapshot([unverified]));
  assert.equal(result.snapshot.entities[0].verification.status,'VERIFIED');
  assert.equal(result.metrics.retained,1);
});

test('updates an entity when an equally verified record is newer', () => {
  const older=entity({ id:'team:alpha',name:'Alpha',retrievedAt:'2026-07-17T12:00:00Z' });
  const newer=entity({ id:'team:alpha',name:'Alpha FC',retrievedAt:'2026-07-17T13:00:00Z' });
  const result=mergeRegistrySnapshots(createRegistrySnapshot([older]),createRegistrySnapshot([newer]));
  assert.equal(result.snapshot.entities[0].name,'Alpha FC');
  assert.equal(result.metrics.updated,1);
});