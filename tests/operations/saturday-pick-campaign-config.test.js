const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const wrangler=fs.readFileSync('wrangler.toml','utf8');

test('current governed campaign preserves Bet365 consensus and dry-run safety',()=>{
  // 2026-08-04: these deployment/campaign markers bump on every forced Cloudflare redeploy
  // (v94, v95, v96, ... latest via #834) to bust Workers Builds' cache -- match the shape
  // instead of an exact version, which would otherwise break this test on every future bump.
  assert.match(wrangler,/august-4-prematch-scan-v\d+-2026-08-04/);
  assert.match(wrangler,/BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION = "2026-08-04-prematch-all-markets-v\d+"/);
  assert.match(wrangler,/BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED = "false"/);
  assert.match(wrangler,/crons = \["10,25,40,55 \* \* \* \*", "7 \* \* \* \*"\]/);
  assert.match(wrangler,/BETPRO_CRON_DRY_RUN = "true"/);
  assert.match(wrangler,/BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED = "true"/);
  assert.match(wrangler,/BETPRO_LIVE_SKIP_PREMATCH_FEED = "false"/);
  // 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed
  // this odds-api.io plan only has Bet365 and Winamax FR selected -- requesting names the plan
  // doesn't cover made the whole multi-bookmaker request capability-blocked (real HTTP 403).
  assert.match(wrangler,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS = "Bet365,Winamax FR"/);
});
