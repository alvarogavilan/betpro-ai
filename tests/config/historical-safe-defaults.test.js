import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('wrangler enables bounded historical usage and explicit governed provider activation', async () => {
  const text = await readFile(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  assert.match(text, /BETPRO_FEED_PROVIDER\s*=\s*"the-odds-api"/);
  assert.match(text, /BETPRO_FEED_PROVIDER_ENABLED\s*=\s*"true"/);
  assert.match(text, /BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.match(text, /BETPRO_HISTORY_DAILY_REQUEST_BUDGET\s*=\s*"25"/);
  assert.match(text, /BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET\s*=\s*"50"/);
  assert.match(text, /BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET\s*=\s*"7500"/);
  assert.doesNotMatch(text, /BETPRO_API_FOOTBALL_URL\s*=/);
  assert.doesNotMatch(text, /BETPRO_ADMIN_TOKEN\s*=/);
  assert.match(text, /^keep_vars\s*=\s*true\s*$/m);
});
