import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('wrangler keeps historical ingestion disabled and preserves provider activation from Cloudflare', async () => {
  const text = await readFile(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /BETPRO_FEED_PROVIDER_ENABLED\s*=/);
  assert.match(text, /BETPRO_HISTORY_DAILY_REQUEST_BUDGET\s*=\s*"0"/);
  assert.doesNotMatch(text, /BETPRO_API_FOOTBALL_URL\s*=/);
  assert.match(text, /^keep_vars\s*=\s*true\s*$/m);
});
