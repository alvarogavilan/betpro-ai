const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const wrangler=fs.readFileSync('wrangler.toml','utf8');

test('current governed campaign preserves Bet365 consensus and dry-run safety',()=>{
  // These deployment/campaign markers bump (including their descriptive suffix, not just a
  // trailing number) on every forced Cloudflare redeploy to bust Workers Builds' cache -- match
  // the shape instead of an exact string, which would otherwise break this test on every bump.
  // 2026-09-02: markers have never consistently carried a "-v<digits>-" segment before the
  // date (many real bumps use a free-text description or a trailing "-r<n>" suffix instead,
  // e.g. "live-three-bookmaker-consensus-2026-09-02-r2") -- match just the required date shape.
  assert.match(wrangler,/# Deployment marker: .+-\d{4}-\d{2}-\d{2}(-.+)?/);
  assert.match(wrangler,/BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION = "\d{4}-\d{2}-\d{2}-.+"/);
  assert.match(wrangler,/BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED = "false"/);
  // 2026-09-02: the "* * * * *" fast LIVE lane cron (BETPRO_LIVE_FAST_SCAN_LIMIT) replaced the
  // old standalone "7 * * * *" cron -- confirmed current by tests/api-football-quota-routing-v51.test.js
  // and tests/runtime/live-cron-cloudflare-alignment.test.js, both currently passing against this
  // exact array.
  assert.match(wrangler,/crons = \["\* \* \* \* \*", "10,25,40,55 \* \* \* \*", "3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]/);
  assert.match(wrangler,/BETPRO_CRON_DRY_RUN = "true"/);
  assert.match(wrangler,/BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED = "true"/);
  // 2026-08-28 (f1dbfd3d, "Restore governed LIVE-only mode and keep approved X publishing"):
  // an explicit CEO recovery decision re-enabled the repo's existing LIVE-only isolation so
  // PREMATCH acquisition stops consuming provider capacity while LIVE, private human review,
  // Shadow Ledger and approved X publishing stay intact -- deliberately "true".
  assert.match(wrangler,/BETPRO_LIVE_SKIP_PREMATCH_FEED = "true"/);
  // 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed
  // this odds-api.io plan only has Bet365 and Winamax FR selected -- requesting names the plan
  // doesn't cover made the whole multi-bookmaker request capability-blocked (real HTTP 403).
  assert.match(wrangler,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS = "Bet365,Winamax FR"/);
});
