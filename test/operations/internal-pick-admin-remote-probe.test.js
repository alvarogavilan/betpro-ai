import test from 'node:test';
import assert from 'node:assert/strict';
import { handleInternalPickAdmin } from '../../src/operations/internal-pick-admin.js';

function request(token = 'TEST_ADMIN_PLACEHOLDER', body = { confirmRemote: false }) {
  return new Request('https://example.com/api/admin/picks/remote-probe', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-token': token },
    body: JSON.stringify(body)
  });
}

const env = {
  BETPRO_ADMIN_TOKEN: 'TEST_ADMIN_PLACEHOLDER',
  BETPRO_FEED_PROVIDER: 'api-football',
  BETPRO_FEED_PROVIDER_ENABLED: 'true',
  BETPRO_API_FOOTBALL_KEY: 'EXAMPLE_ONLY_NON_SECRET'
};

test('remote probe route requires admin token', async () => {
  const response = await handleInternalPickAdmin(request('WRONG_TEST_PLACEHOLDER'), env);
  const result = await response.json();
  assert.equal(response.status, 401);
  assert.equal(result.error, 'unauthorized');
});

test('remote probe route refuses missing explicit confirmation without calling provider', async () => {
  const response = await handleInternalPickAdmin(request('TEST_ADMIN_PLACEHOLDER', { confirmRemote: false }), env);
  const result = await response.json();
  assert.equal(response.status, 424);
  assert.equal(result.ok, false);
  assert.ok(result.probe.blockers.includes('REMOTE_CONFIRMATION_REQUIRED'));
  assert.equal(result.probe.remote.called, false);
  assert.equal(result.probe.externalEffectsExecuted, false);
});
