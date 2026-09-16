import test from 'node:test';
import assert from 'node:assert/strict';
import { updateXProfileBio, pinApprovedXPost } from '../../src/marketing/x-controlled-publisher.js';

// 2026-09-16 (real CEO report: "Twitter no hay manera que mejore?... necesitamos seguidores ya").
// Confirmed by a full-repo search this session: no file anywhere touched the X profile bio or
// pinned tweet -- a classic near-zero-conversion cause for a brand-new, low-engagement account.
// Both actions are real and public-facing on the live account, so both follow the exact same
// fail-closed shape as deleteApprovedXPost: they never invent/select the bio text or the post to
// pin -- they only ever execute the exact value the caller (the CEO, having approved it once)
// explicitly supplies.

const credentials = { BETPRO_X_CONSUMER_KEY: 'ck', BETPRO_X_CONSUMER_SECRET: 'cs', BETPRO_X_ACCESS_TOKEN: 'at', BETPRO_X_ACCESS_TOKEN_SECRET: 'ats' };

test('updateXProfileBio requires a real, non-empty bio -- never invents or leaves it blank', async () => {
  const result = await updateXProfileBio('', credentials);
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_PROFILE_BIO_REQUIRED'));
});

test('updateXProfileBio fails closed on a bio longer than X\'s real 160-character bio limit', async () => {
  const result = await updateXProfileBio('a'.repeat(161), credentials);
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_PROFILE_BIO_TOO_LONG'));
});

test('updateXProfileBio fails closed when OAuth credentials are incomplete, never attempting the real API call', async () => {
  let called = false;
  const result = await updateXProfileBio('Picks con evidencia real.', { BETPRO_X_CONSUMER_KEY: 'ck' }, { fetchImpl: async () => { called = true; } });
  assert.equal(result.ok, false);
  assert.equal(called, false);
});

test('a real successful bio update signs the exact v1.1 endpoint, sends the bio as form-urlencoded, and confirms the real response', async () => {
  let capturedUrl = null, capturedBody = null, capturedContentType = null, capturedAuth = null;
  const fetchImpl = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = init.body;
    capturedContentType = init.headers['content-type'];
    capturedAuth = init.headers.authorization;
    return new Response(JSON.stringify({ id_str: '123456' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await updateXProfileBio('Picks reales, resultados públicos, sin humo.', credentials, { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.description, 'Picks reales, resultados públicos, sin humo.');
  assert.equal(capturedUrl, 'https://api.x.com/1.1/account/update_profile.json');
  assert.equal(capturedContentType, 'application/x-www-form-urlencoded');
  assert.match(capturedBody, /description=Picks/);
  assert.match(capturedAuth, /^OAuth /);
});

test('updateXProfileBio fails closed on a real API rejection instead of assuming success', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ errors: [{ message: 'Client not permitted to perform this action.', code: 220 }] }), { status: 403, headers: { 'content-type': 'application/json' } });
  const result = await updateXProfileBio('Picks con evidencia real.', credentials, { fetchImpl });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_API_REJECTED_PROFILE_UPDATE'));
  assert.equal(result.httpStatus, 403);
});

test('pinApprovedXPost requires a real postId and the account user id -- never guesses which post to pin', async () => {
  const result = await pinApprovedXPost('', credentials);
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_POST_ID_REQUIRED'));
  assert.ok(result.blockers.includes('X_ACCOUNT_USER_ID_REQUIRED'));
});

test('a real successful pin calls the exact v2 pinned_tweets endpoint for this account and confirms pinned:true', async () => {
  let capturedUrl = null, capturedBody = null;
  const fetchImpl = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ data: { pinned: true } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await pinApprovedXPost('999888777', { ...credentials, BETPRO_X_ACCOUNT_USER_ID: 'me-1' }, { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.pinned, true);
  assert.equal(capturedUrl, 'https://api.x.com/2/users/me-1/pinned_tweets');
  assert.deepEqual(capturedBody, { tweet_id: '999888777' });
});

test('pinApprovedXPost fails closed on a real API rejection instead of assuming success', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ title: 'Forbidden', detail: 'cannot pin' }), { status: 403, headers: { 'content-type': 'application/json' } });
  const result = await pinApprovedXPost('999', { ...credentials, BETPRO_X_ACCOUNT_USER_ID: 'me-1' }, { fetchImpl });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_API_REJECTED_PIN'));
});
