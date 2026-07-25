const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const wrangler=fs.readFileSync('wrangler.toml','utf8');

test('Saturday campaign forces the independent Bet365 value scan without relaxing safety',()=>{
  assert.match(wrangler,/bet365-independent-value-lane-v47-2026-07-25/);
  assert.match(wrangler,/BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION = "2026-07-25-bet365-independent-value-lane-v47"/);
  assert.match(wrangler,/BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED = "true"/);
  assert.match(wrangler,/crons = \["\*\/15 \* \* \* \*", "\* \* \* \* \*"\]/);
  assert.match(wrangler,/BETPRO_CRON_DRY_RUN = "true"/);
  assert.match(wrangler,/BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED = "true"/);
  assert.match(wrangler,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS = "Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway"/);
});
