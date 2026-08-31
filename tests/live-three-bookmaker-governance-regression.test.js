import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const governedPath = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);
const wranglerPath = new URL('../wrangler.toml', import.meta.url);

test('governed LIVE review requires Bet365 plus at least three exact bookmakers', async () => {
  const source = await readFile(governedPath, 'utf8');
  assert.match(source, /bookmakerCount<3\)blockers\.push\('THREE_BOOKMAKER_CONSENSUS_REQUIRED'\)/);
  assert.match(source, /minimumBookmakersRequired:3/);
  assert.match(source, /peerDepthOptional:false/);
  assert.doesNotMatch(source, /pricingPolicy:'BET365_ONLY'/);
});

test('LIVE provider configuration requests enough bookmakers to satisfy the governed gate', async () => {
  const source = await readFile(wranglerPath, 'utf8');
  const match = source.match(/BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS\s*=\s*"([^"]+)"/);
  assert.ok(match, 'LIVE consensus bookmaker configuration is required');
  const books = [...new Set(match[1].split(',').map(value => value.trim().toLowerCase()).filter(Boolean))];
  assert.ok(books.includes('bet365'), 'Bet365 must be configured');
  assert.ok(books.length >= 3, 'At least three LIVE bookmakers must be configured');
});
