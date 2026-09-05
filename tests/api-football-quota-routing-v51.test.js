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

// 2026-08-04: raised from 7500 to 75000 after real production evidence confirmed the account
// upgraded from Pro to Ultra (dailyLimit:75000, verified via /status headers, keyFingerprint
// 810974923d97, plan.name:"Ultra"). The old 7500 exactly matched the real Pro-plan entitlement at
// the time it was set, but left unchanged it would now artificially under-cap the real, already-
// paid-for Ultra entitlement by 10x as daily usage accumulates.
//
// 2026-08-09 (issue #837, CEO architectural directive): The Odds API's internal budget raised
// from 50 to 300 after a live account diagnostic confirmed 18,978 of a real ~20,000 request
// allowance still remaining (1,022 used across the whole billing period so far) -- a real
// governed production validation cycle this session showed the-odds-api provider entirely
// skipped (quota.remaining:0) for the rest of the day after only a handful of real calls, even
// though the real account had ample capacity. 300/day stays comfortably conservative against the
// real ~20,000 monthly allowance.
test('assigns the verified real allowances to each real paid provider', () => {
  assert.equal(value('BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET'), '75000');
  assert.equal(value('BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET'), '300');
  assert.equal(value('BETPRO_PROVIDER_DAILY_BUDGET'), '50');
});

// 2026-09-02: PREMATCH's dedicated minute-7 cron was removed while
// BETPRO_LIVE_SKIP_PREMATCH_FEED keeps PREMATCH acquisition isolated during
// the LIVE acceleration ("modo Live a tope"). A per-minute fast LIVE lane
// (BETPRO_LIVE_FAST_SCAN_LIMIT) was added alongside the existing deep 4x/hour
// LIVE cycle -- it rotates a bounded fixture slice every minute and never
// owns minutes 10/25/40/55, which stay reserved for the deep governed cycle.
// 2026-09-05 (owner directive): the dedicated "7 * * * *" PREMATCH cron is restored now that
// PREMATCH acquisition itself is reactivated (#1334) -- it had been left unreachable by Cloudflare
// even after that reactivation, since only the isolation flag was flipped back, not this trigger.
test('preserves the per-minute fast LIVE lane, four deep LIVE cycles per hour, the dedicated hourly PREMATCH tick, and isolated settlement checks every five minutes', () => {
  assert.match(wrangler, /crons = \["\* \* \* \* \*", "10,25,40,55 \* \* \* \*", "7 \* \* \* \*", "3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]/);
  // 2026-09-05 (owner directive): PREMATCH re-enabled now that Bet365-only is globally live
  // (#1333) and the centralized API-Football daily-quota reservation (#1330) protects
  // LIVE/PREMATCH's combined 95% share from backfill consumption.
  assert.equal(value('BETPRO_LIVE_SKIP_PREMATCH_FEED'), 'false');
  assert.equal(value('BETPRO_CRON_DRY_RUN'), 'true');
  assert.equal(value('BETPRO_AUTO_SETTLEMENT_ENABLED'), 'true');
});
