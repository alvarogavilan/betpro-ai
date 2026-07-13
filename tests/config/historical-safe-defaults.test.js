import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('wrangler keeps operational feed available while historical budget is disabled by default', async () => {
  const text = await readFile(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  assert.match(text, /BETPRO_FEED_PROVIDER_ENABLED\s*=\s*"true"/);
  assert.match(text, /BETPRO_HISTORY_DAILY_REQUEST_BUDGET\s*=\s*"0"/);
  assert.doesNotMatch(text, /BETPRO_API_FOOTBALL_URL\s*=/);
  assert.match(text, /BETPRO_API_FOOTBALL_BASE_URL\s*=\s*"https:\/\/v3\.football\.api-sports\.io"/);
});
