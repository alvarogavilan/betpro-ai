const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const wrangler=fs.readFileSync('wrangler.toml','utf8');

test('current governed campaign preserves Bet365 consensus and dry-run safety',()=>{
  assert.match(wrangler,/ordered-prematch-handoff-v94-2026-07-27/);
  assert.match(wrangler,/BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION = "2026-07-27-ordered-prematch-handoff-v94"/);
  assert.match(wrangler,/BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED = "false"/);
  assert.match(wrangler,/crons = \["\*\/15 \* \* \* \*", "7 \* \* \* \*"\]/);
  assert.match(wrangler,/BETPRO_CRON_DRY_RUN = "true"/);
  assert.match(wrangler,/BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED = "true"/);
  assert.match(wrangler,/BETPRO_LIVE_SKIP_PREMATCH_FEED = "false"/);
  assert.match(wrangler,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS = "Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway"/);
});
