import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { historicalQuotaPolicy } from '../../src/operations/api-football-quota-guard.js';

// Diagnosis (2026-09-12, explicit CEO request: "asegúrate que se compara todo con nuestra base
// de datos, si no está completa sigue hasta hacerlo"): real production evidence showed the
// historical database completely empty -- coverage.baseline.observedSeasons: 0, seasons: [],
// competitions: [] -- because historicalQuotaPolicy() requires BOTH
// BETPRO_API_FOOTBALL_DAILY_LIMIT>0 AND BETPRO_API_FOOTBALL_RESERVED_FOR_OPERATIONS strictly
// below it before historical backfill is ever enabled, and neither var existed in wrangler.toml
// at all. This test reads the REAL configured file (not a fixture) so a future edit that
// silently drops these vars again fails loudly here instead of only surfacing as an empty
// database days later.

function parseVars(config) {
  const lines = config.split('\n');
  const start = lines.findIndex((line) => line.trim() === '[vars]');
  if (start === -1) return null;
  const vars = {};
  for (const line of lines.slice(start + 1)) {
    if (/^\s*\[/.test(line)) break;
    const entry = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"([^"]*)"\s*$/);
    if (entry) vars[entry[1]] = entry[2];
  }
  return vars;
}

test('wrangler.toml enables real historical backfill with genuine headroom above the operational reserve', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const vars = parseVars(config);
  assert.ok(Number(vars.BETPRO_API_FOOTBALL_DAILY_LIMIT) > 0, 'BETPRO_API_FOOTBALL_DAILY_LIMIT must be a real positive daily limit');
  assert.ok(Number(vars.BETPRO_API_FOOTBALL_RESERVED_FOR_OPERATIONS) < Number(vars.BETPRO_API_FOOTBALL_DAILY_LIMIT), 'the operational reserve must leave real headroom below the daily limit for history to ever run');
  const policy = historicalQuotaPolicy(vars);
  assert.equal(policy.enabled, true, 'the exact vars committed in wrangler.toml must produce an enabled historical quota policy');
  assert.ok(policy.historyDailyBudget > 0);
});
