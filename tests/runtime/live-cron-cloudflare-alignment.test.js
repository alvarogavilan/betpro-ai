import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIVE_CRON, prematchRuntimeEnv } from '../../src/runtime/live-prematch-schedule-v50.js';

test('LIVE_CRON exactly matches the Cloudflare trigger that must enter the Bet365 freshness sentinel path',()=>{
  const wrangler=readFileSync(new URL('../../wrangler.toml',import.meta.url),'utf8');
  assert.equal(LIVE_CRON,'10,25,40,55 * * * *');
  assert.match(wrangler,/crons\s*=\s*\["10,25,40,55 \* \* \* \*",\s*"7 \* \* \* \*",\s*"3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]/);
});

test('PREMATCH runtime bounds The Odds API heavy odds workset to five sports per cycle',()=>{
  const runtime=prematchRuntimeEnv({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'});
  assert.equal(runtime.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT,'5');
  assert.equal(runtime.BETPRO_PREMATCH_CRON_AUTHORITATIVE,'true');
});
