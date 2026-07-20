import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('wrangler enables conservative stable defaults and preserves provider activation from Cloudflare', async () => {
  const text = await readFile(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /BETPRO_FEED_PROVIDER_ENABLED\s*=/);
  assert.match(text, /BETPRO_HISTORY_DAILY_REQUEST_BUDGET\s*=\s*"25"/);
  assert.match(text, /BETPRO_API_FOOTBALL_URL\s*=\s*"https:\/\/v3\.football\.api-sports\.io\/odds\?page=1"/);
  assert.doesNotMatch(text, /BETPRO_API_FOOTBALL_URL\s*=.*(?:date|fixture|league|season)=/i, 'runtime config must not commit an ephemeral fixture/date-specific provider URL');
  assert.match(text, /^keep_vars\s*=\s*true\s*$/m);
});