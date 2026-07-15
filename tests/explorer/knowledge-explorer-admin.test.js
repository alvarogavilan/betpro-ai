import assert from 'node:assert/strict';
import test from 'node:test';

import {
  handleKnowledgeExplorerAdmin,
  searchKnowledgeSources
} from '../../src/explorer/knowledge-explorer-admin.js';

const ADMIN_FIXTURE_VALUE = ['unit', 'test', 'admin', 'value'].join('-');

const registry = [
  {
    id: 'paper-poisson-001',
    title: 'Poisson football goals',
    authors: ['A. Analyst'],
    year: 2024,
    type: 'paper',
    language: 'en',
    licenseStatus: 'OPEN_ACCESS',
    state: 'VALIDATED',
    discoveredAt: '2026-07-15T00:00:00.000Z',
    reviewedAt: '2026-07-15T00:00:00.000Z',
    reviewDueAt: '2027-01-15T00:00:00.000Z',
    domains: ['football-modeling', 'probability'],
    references: ['https://example.test/poisson'],
    originalSummary: 'Validated Poisson goal-modeling reference.',
    hypotheses: ['Improves baseline goal expectation.'],
    validationEvidence: ['experiment:poisson-001'],
    targetDepartments: ['Historical Knowledge Engine'],
    integrationRefs: []
  },
  {
    id: 'book-risk-001',
    title: 'Sports risk management',
    authors: ['B. Researcher'],
    year: 2022,
    type: 'book',
    language: 'es',
    licenseStatus: 'CATALOGUE_ONLY',
    state: 'CATALOGUED',
    discoveredAt: '2026-07-15T00:00:00.000Z',
    domains: ['risk'],
    references: ['isbn:0000000000']
  }
];

function memoryKv(value = registry) {
  return {
    async get(key, options) {
      assert.equal(key, 'betpro:knowledge:registry');
      assert.deepEqual(options, { type: 'json' });
      return value;
    }
  };
}

test('searchKnowledgeSources filters by query, state and domain', () => {
  const result = searchKnowledgeSources(registry, {
    query: 'Poisson',
    state: 'validated',
    domain: 'probability',
    limit: 10
  });
  assert.equal(result.total, 1);
  assert.equal(result.results[0].id, 'paper-poisson-001');
});

test('knowledge explorer requires admin authentication', async () => {
  const response = await handleKnowledgeExplorerAdmin(
    new Request('https://example.test/api/admin/explorer/knowledge'),
    { BETPRO_ADMIN_TOKEN: ADMIN_FIXTURE_VALUE, LIVE_KV: memoryKv() }
  );
  assert.equal(response.status, 401);
});

test('knowledge explorer is read-only and returns filtered validated sources', async () => {
  const response = await handleKnowledgeExplorerAdmin(
    new Request('https://example.test/api/admin/explorer/knowledge?q=poisson&state=VALIDATED', {
      headers: { 'x-admin-token': ADMIN_FIXTURE_VALUE }
    }),
    { BETPRO_ADMIN_TOKEN: ADMIN_FIXTURE_VALUE, LIVE_KV: memoryKv() }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.readOnly, true);
  assert.equal(body.total, 1);
  assert.equal(body.results[0].id, 'paper-poisson-001');
  assert.equal('licenseStatus' in body.results[0], false);
  assert.equal('references' in body.results[0], false);
});

test('knowledge explorer fails closed when storage is unavailable', async () => {
  const response = await handleKnowledgeExplorerAdmin(
    new Request('https://example.test/api/admin/explorer/knowledge', {
      headers: { authorization: `Bearer ${ADMIN_FIXTURE_VALUE}` }
    }),
    { BETPRO_ADMIN_TOKEN: ADMIN_FIXTURE_VALUE }
  );
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, 'knowledge_registry_storage_unavailable');
});

test('knowledge explorer rejects writes', async () => {
  const response = await handleKnowledgeExplorerAdmin(
    new Request('https://example.test/api/admin/explorer/knowledge', {
      method: 'POST',
      headers: { 'x-admin-token': ADMIN_FIXTURE_VALUE }
    }),
    { BETPRO_ADMIN_TOKEN: ADMIN_FIXTURE_VALUE, LIVE_KV: memoryKv() }
  );
  assert.equal(response.status, 405);
});
