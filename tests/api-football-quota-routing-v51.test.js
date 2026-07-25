import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const wrangler = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');

function value(name) {
  const match = wrangler.match(new RegExp(`^${name}\\s*=\\s*"([^"]*)"$`, 'm'));
  return match?.[1] ?? null;
}

test('routes The Odds API fallback through the paid API-Football plan', () => {
  assert.equal(value('BETPRO_PROVIDER_API_FOOTBALL_DISABLED'), 'false');
  assert.equal(value('BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS'), 'api-football,generic');
});

test('assigns the verified 7500 daily allowance only to API-Football', () => {
  assert.equal(value('BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET'), '7500');
  assert.equal(value('BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET'), '50');
  assert.equal(value('BETPRO_PROVIDER_DAILY_BUDGET'), '50');
});

test('preserves the separated LIVE and PREMATCH schedules', () => {
  assert.match(wrangler, /crons = \["\* \* \* \* \*", "0 6,12,19 \* \* \*"\]/);
  assert.equal(value('BETPRO_CRON_DRY_RUN'), 'true');
});
