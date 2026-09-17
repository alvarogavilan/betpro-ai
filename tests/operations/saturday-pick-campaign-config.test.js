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
  // Stable "true" since cb16789c (2026-08-11), well before and unaffected by the 2026-09-03
  // Bet365-only retirement and its 2026-09-10 owner-authorized reactivation (c3444388) --
  // exclusivity is enforced inside the audit's own code (bookmaker=Bet365 forced, peer discovery
  // permanently disabled), not by this cron flag. See tests/manual-prematch-next-24h-fallback.test.js.
  assert.match(wrangler,/BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED = "true"/);
  // 2026-09-05 (owner directive): the dedicated "7 * * * *" PREMATCH cron, dropped on 2026-08-30
  // alongside the (since-reversed) LIVE-only hard-stop, is restored here -- PREMATCH's own hourly
  // acquisition tick was otherwise permanently unreachable even after BETPRO_LIVE_SKIP_PREMATCH_FEED
  // was flipped back to "false" in #1334, leaving it dependent solely on the rarer sentinel-triggered
  // promotion inside the "10,25,40,55 * * * *" LIVE cron. Confirmed current by
  // tests/api-football-quota-routing-v51.test.js and tests/runtime/live-cron-cloudflare-alignment.test.js.
  assert.match(wrangler,/crons = \["\* \* \* \* \*", "10,25,40,55 \* \* \* \*", "7 \* \* \* \*", "3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]/);
  assert.match(wrangler,/BETPRO_CRON_DRY_RUN = "true"/);
  assert.match(wrangler,/BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED = "true"/);
  // 2026-09-05 (owner directive): PREMATCH re-enabled now that Bet365-only is globally live
  // (#1333) and the centralized API-Football daily-quota reservation (#1330) protects
  // LIVE/PREMATCH's combined 95% share from backfill consumption.
  assert.match(wrangler,/BETPRO_LIVE_SKIP_PREMATCH_FEED = "false"/);
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the consensus basket is now
  // Bet365 alone, globally -- there is no peer bookmaker left to request.
  assert.match(wrangler,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS = "Bet365"/);
});
