import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIVE_CRON, PREMATCH_CRON, prematchRuntimeEnv } from '../../src/runtime/live-prematch-schedule-v50.js';

// 2026-09-02: wrangler.toml added a per-minute "fast LIVE lane" ("* * * * *") alongside the deep
// LIVE_CRON cycle, and dropped PREMATCH's dedicated "7 * * * *" cron while PREMATCH acquisition was
// isolated (BETPRO_LIVE_SKIP_PREMATCH_FEED).
// 2026-09-05 (owner directive): that isolation flag was reactivated in #1334, but the dedicated
// PREMATCH cron was never restored -- so Cloudflare could never actually invoke
// controller.cron===PREMATCH_CRON, leaving PREMATCH's own hourly acquisition tick permanently dead
// and PREMATCH dependent solely on the rarer sentinel-triggered promotion inside LIVE_CRON. Restored
// here; LIVE_CRON itself is unchanged.
test('LIVE_CRON exactly matches the Cloudflare trigger that must enter the Bet365 freshness sentinel path, and the dedicated PREMATCH tick is registered',()=>{
  const wrangler=readFileSync(new URL('../../wrangler.toml',import.meta.url),'utf8');
  assert.equal(LIVE_CRON,'10,25,40,55 * * * *');
  assert.equal(PREMATCH_CRON,'7 * * * *');
  assert.match(wrangler,/crons\s*=\s*\["\* \* \* \* \*",\s*"10,25,40,55 \* \* \* \*",\s*"7 \* \* \* \*",\s*"3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]/);
});

test('PREMATCH runtime bounds The Odds API heavy odds workset to five sports per cycle',()=>{
  const runtime=prematchRuntimeEnv({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'});
  assert.equal(runtime.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT,'5');
  assert.equal(runtime.BETPRO_PREMATCH_CRON_AUTHORITATIVE,'true');
});
