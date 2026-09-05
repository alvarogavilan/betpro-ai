import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOAuth1Authorization } from '../../src/marketing/x-controlled-publisher.js';

const credentials = { consumerKey: 'ck', consumerSecret: 'cs', accessToken: 'at', accessTokenSecret: 'ats' };

test('buildOAuth1Authorization without queryParams matches the existing POST /2/tweets shape', () => {
  const header = buildOAuth1Authorization('POST', 'https://api.x.com/2/tweets', credentials, { nonce: 'n', timestamp: '1700000000' });
  assert.match(header, /^OAuth oauth_consumer_key="ck", oauth_nonce="n", oauth_signature="[^"]+", oauth_signature_method="HMAC-SHA1", oauth_timestamp="1700000000", oauth_token="at", oauth_version="1\.0"$/);
});

test('buildOAuth1Authorization includes query params in the signature but not in the header itself', () => {
  const withoutQuery = buildOAuth1Authorization('GET', 'https://api.x.com/2/tweets/search/recent', credentials, { nonce: 'n', timestamp: '1700000000' });
  const withQuery = buildOAuth1Authorization('GET', 'https://api.x.com/2/tweets/search/recent', credentials, { nonce: 'n', timestamp: '1700000000', queryParams: { query: '#Test lang:es' } });
  // Same oauth_* keys present in both (query params are signature-only, never added to the header).
  assert.doesNotMatch(withQuery, /query=/);
  // But the signature itself must differ once real query params are folded into the signature base.
  const signatureOf = (header) => header.match(/oauth_signature="([^"]+)"/)[1];
  assert.notEqual(signatureOf(withoutQuery), signatureOf(withQuery));
});
