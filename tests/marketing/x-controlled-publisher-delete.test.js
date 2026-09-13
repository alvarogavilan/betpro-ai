import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApprovedXPost } from '../../src/marketing/x-controlled-publisher.js';

// 2026-09-13 (explicit CEO order, real production incident: the cross-path X-publish idempotency
// bug -- fixed alongside this -- let the same pick reach the real X API four times before it was
// caught). deleteApprovedXPost is the CEO's real, targeted cleanup tool for an already-published
// duplicate: it never searches or infers which post to remove, only ever acts on an id the CEO
// already supplied, and fails closed on anything else.
const credentials = { BETPRO_X_CONSUMER_KEY: 'ck', BETPRO_X_CONSUMER_SECRET: 'cs', BETPRO_X_ACCESS_TOKEN: 'at', BETPRO_X_ACCESS_TOKEN_SECRET: 'ats' };

test('requires a real postId -- never guesses which post to delete', async () => {
  const result = await deleteApprovedXPost('', credentials);
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_POST_ID_REQUIRED'));
});

test('fails closed when OAuth credentials are incomplete, never attempting the real API call', async () => {
  let called = false;
  const result = await deleteApprovedXPost('123', { BETPRO_X_CONSUMER_KEY: 'ck' }, { fetchImpl: async () => { called = true; } });
  assert.equal(result.ok, false);
  assert.equal(called, false);
  assert.ok(result.blockers.some((b) => b.includes('CONSUMER_SECRET')));
});

test('a real successful deletion calls the exact X API endpoint with DELETE and returns deleted:true', async () => {
  let capturedUrl = null, capturedMethod = null, capturedAuth = null;
  const fetchImpl = async (url, init) => {
    capturedUrl = String(url);
    capturedMethod = init.method;
    capturedAuth = init.headers.authorization;
    return new Response(JSON.stringify({ data: { deleted: true } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await deleteApprovedXPost('2099192417786474911', credentials, { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.deleted, true);
  assert.equal(result.postId, '2099192417786474911');
  assert.equal(capturedUrl, 'https://api.x.com/2/tweets/2099192417786474911');
  assert.equal(capturedMethod, 'DELETE');
  assert.match(capturedAuth, /^OAuth /);
});

test('a real API rejection (already deleted, not found, wrong owner) fails closed with the safe error detail, never throws', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ title: 'Not Found Error', detail: 'Could not find tweet with ids: [123].' }), { status: 404, headers: { 'content-type': 'application/json' } });
  const result = await deleteApprovedXPost('123', credentials, { fetchImpl });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_API_REJECTED_DELETION'));
  assert.equal(result.httpStatus, 404);
  assert.match(result.apiError.detail, /Could not find tweet/);
});
