const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const wrangler = readFileSync(join(root, 'wrangler.toml'), 'utf8');
const schedule = readFileSync(join(root, 'src/runtime/live-prematch-schedule-v50.js'), 'utf8');
const entrypoint = readFileSync(join(root, 'src/runtime/live-prematch-entrypoint-v50.js'), 'utf8');

// 2026-09-05 (owner directive): this test originally required the "7 * * * *" PREMATCH cron to be
// ABSENT from production, back when BETPRO_LIVE_SKIP_PREMATCH_FEED was forced true by a LIVE-only
// hard-stop (#1242). That isolation was reversed in #1334, and the dedicated PREMATCH cron -- left
// unreachable this whole time by an oversight in that same reactivation -- is now restored. The
// static wrangler.toml trigger registration is independent of the runtime isolation flag (the flag
// is only read inside JS code, never rendered into this file), so its presence here says nothing
// about whether LIVE-only isolation is active; the real safety net for that case is tests 2-4 below,
// which verify the runtime code path refuses to do PREMATCH work whenever the flag is true,
// regardless of which crons are registered.
test('production triggers include the dedicated hourly PREMATCH acquisition cron alongside the LIVE cron', () => {
  const triggers = wrangler.match(/\[triggers\][\s\S]*?crons\s*=\s*\[([^\]]*)\]/);
  assert.ok(triggers, 'wrangler.toml must define production cron triggers');
  assert.match(triggers[1], /7 \* \* \* \*/, 'PREMATCH cron must be deployed now that PREMATCH acquisition is reactivated');
  assert.match(triggers[1], /10,25,40,55 \* \* \* \*/, 'LIVE cron must remain deployed');
});

test('prematch runtime cannot overwrite explicit LIVE-only isolation', () => {
  assert.match(schedule, /const liveOnly = liveOnlyIsolationEnabled\(env\);/);
  assert.match(schedule, /BETPRO_LIVE_SKIP_PREMATCH_FEED:\s*liveOnly \? 'true' : 'false'/);
  assert.doesNotMatch(schedule, /BETPRO_LIVE_SKIP_PREMATCH_FEED:\s*'false'/);
});

test('LIVE-only cycle skips freshness sentinel and cannot promote itself to PREMATCH', () => {
  const liveStart = entrypoint.indexOf('export async function runLiveScheduledCycle');
  const prematchStart = entrypoint.indexOf('export async function runPrematchScheduledCycle');
  assert.ok(liveStart >= 0 && prematchStart > liveStart);
  const liveSection = entrypoint.slice(liveStart, prematchStart);
  assert.match(liveSection, /if\(!liveOnly\)\{\s*try\{sentinelResult=await sentinelRunner/);
  assert.match(liveSection, /const promoteToPrematch=!liveOnly&&sentinelResult\?\.shouldTriggerPrematch===true/);
});

test('residual PREMATCH invocation exits before worker/provider execution', () => {
  const prematchStart = entrypoint.indexOf('export async function runPrematchScheduledCycle');
  const defaultStart = entrypoint.indexOf('async function runDefaultScheduledCycle');
  assert.ok(prematchStart >= 0 && defaultStart > prematchStart);
  const prematchSection = entrypoint.slice(prematchStart, defaultStart);
  const guard = prematchSection.indexOf('if(liveOnlyIsolationEnabled(env))');
  const workerRunner = prematchSection.indexOf('const workerRunner=');
  assert.ok(guard >= 0, 'LIVE-only PREMATCH guard must exist');
  assert.ok(workerRunner > guard, 'PREMATCH guard must run before any worker/provider runner is prepared');
  assert.match(prematchSection, /reason:'PREMATCH_DISABLED_LIVE_ONLY'/);
});
