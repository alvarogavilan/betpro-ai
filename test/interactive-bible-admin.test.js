import test from 'node:test';
import assert from 'node:assert/strict';
import { handleInteractiveBibleAdmin } from '../src/intelligence/interactive-bible-admin.js';

function envWithSections(sections = []) {
  return {
    BETPRO_ADMIN_TOKEN: 'secret',
    LIVE_KV: {
      async get(key, options) {
        assert.equal(key, 'betpro:bible:sections');
        assert.deepEqual(options, { type: 'json' });
        return sections;
      }
    }
  };
}

test('rejects Bible queries without admin authentication', async () => {
  const response = await handleInteractiveBibleAdmin(
    new Request('https://betpro.test/api/admin/bible/query?q=picks'),
    envWithSections([])
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'unauthorized');
});

test('answers only from indexed Bible sections and returns citations', async () => {
  const response = await handleInteractiveBibleAdmin(
    new Request('https://betpro.test/api/admin/bible/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': 'secret' },
      body: JSON.stringify({ query: 'orden obligatorio de picks' })
    }),
    envWithSections([
      {
        id: 'pick-flow',
        title: 'Orden obligatorio de picks',
        body: 'Bet365, evidencia histórica, deportiva y de mercado, comité, PENDING_HUMAN_REVIEW y Shadow Ledger.',
        tags: ['picks', 'Bet365'],
        references: ['docs/PROJECT_CONTINUATION_HANDOFF.md']
      }
    ])
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.state, 'BIBLE_ANSWER_READY');
  assert.equal(body.citations[0].id, 'pick-flow');
  assert.equal(body.externalEffectsExecuted, false);
  assert.equal(body.readOnly, true);
});

test('returns a grounded no-match response instead of inventing', async () => {
  const response = await handleInteractiveBibleAdmin(
    new Request('https://betpro.test/api/admin/bible/query?q=astronomia', {
      headers: { 'x-admin-token': 'secret' }
    }),
    envWithSections([{ id: 'pick-flow', title: 'Picks', body: 'Bet365 es obligatoria.' }])
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.state, 'BIBLE_NO_MATCH');
  assert.deepEqual(body.citations, []);
});
