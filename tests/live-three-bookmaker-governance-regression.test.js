import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const governedPath = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);
const policyPath = new URL('../src/policy/live-policy.js', import.meta.url);
const wranglerPath = new URL('../wrangler.toml', import.meta.url);

test('governed LIVE uses the Bet365-only policy and no three-bookmaker blocker', async () => {
  const governedSource = await readFile(governedPath, 'utf8');
  const policySource = await readFile(policyPath, 'utf8');

  assert.match(governedSource, /evaluateLiveBookmakerPolicy/);
  assert.match(policySource, /LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*1/);
  assert.match(policySource, /LIVE_PEER_DEPTH_OPTIONAL\s*=\s*true/);
  assert.match(policySource, /pricingPolicy:'BET365_ONLY'/);
  assert.doesNotMatch(policySource, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
});

test('LIVE provider configuration requests Bet365 and no peer bookmaker', async () => {
  const source = await readFile(wranglerPath, 'utf8');
  const match = source.match(/BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS\s*=\s*"([^"]+)"/);
  assert.ok(match);
  const books = [...new Set(match[1].split(',').map(value => value.trim().toLowerCase()).filter(Boolean))];

  assert.deepEqual(books, ['bet365']);
  assert.match(source, /BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.match(source, /BETPRO_CEO_LIVE_MIN_ODDS\s*=\s*"1\.40"/);
  assert.match(source, /BETPRO_ODDS_API_IO_LIVE_PAYLOAD_CACHE_MAX_AGE_MS\s*=\s*"45000"/);
});
