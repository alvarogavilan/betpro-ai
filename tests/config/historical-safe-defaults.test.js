import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('wrangler enables a conservative historical budget and preserves provider activation from Cloudflare', async () => {
  const text = await readFile(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /BETPRO_FEED_PROVIDER_ENABLED\s*=/);
  assert.match(text, /BETPRO_HISTORY_DAILY_REQUEST_BUDGET\s*=\s*"25"/);
  assert.doesNotMatch(text, /BETPRO_API_FOOTBALL_URL\s*=/);
  assert.match(text, /^keep_vars\s*=\s*true\s*$/m);
});
