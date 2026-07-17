import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createFootballEntity,
  createRegistrySnapshot,
  canUseForPickEvidence
} from '../../src/knowledge/football-entity-registry.js';

test('creates a canonical football entity with provenance', () => {
  const entity = createFootballEntity({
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

  assert.deepEqual(entity.aliases, ['Betis', 'Real Betis']);
  assert.equal(canUseForPickEvidence(entity), true);
});

test('does not allow unverified records as pick evidence', () => {
  const entity = createFootballEntity({
    id: 'player:test',
    type: 'PLAYER',
    name: 'Test Player',
    provenance: {
      sourceUrl: 'https://example.com/player',
      retrievedAt: '2026-07-17T12:00:00Z',
      licence: 'OPEN_DATA'
    }
  });

  assert.equal(canUseForPickEvidence(entity), false);
});

test('rejects duplicate ids in a registry snapshot', () => {
  const entity = createFootballEntity({
    id: 'competition:test',
    type: 'COMPETITION',
    name: 'Test Competition',
    provenance: {
      sourceUrl: 'https://example.com/competition',
      retrievedAt: '2026-07-17T12:00:00Z',
      licence: 'OPEN_DATA'
    }
  });

  assert.throws(() => createRegistrySnapshot([entity, entity]), /duplicate football entity id/);
});
