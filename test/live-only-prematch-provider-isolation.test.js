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
// unreachable this whole time by an oversight in that same reactivation -- was restored.
//
// 2026-09-17 (emergency cost-incident hotfix, commits ac7e11e/7965a08/15abf60 -- see wrangler.toml's
// own "EMERGENCY COST-SAFE PRODUCTION CONFIG" header comment): the [triggers] block, including BOTH
// crons this test used to require, was deliberately removed while Cloudflare billing incident
// #02331941 (~$27,229, "Durable Objects Storage Rows Written") is under investigation. That hotfix
// commit is a protected, must-remain-intact part of the ongoing cost-containment response and is not
// reverted here. This assertion is updated to match that now-intentional state instead: production
// crons stay absent from wrangler.toml until a bounded cost model and write circuit breaker are
// proven (wrangler.toml's own comment says the same). The static wrangler.toml trigger registration
// is independent of the runtime isolation flag either way (the flag is only read inside JS code,
// never rendered into this file); the real safety net for LIVE-only isolation is tests 2-4 below,
// which verify the runtime code path refuses to do PREMATCH work whenever the flag is true,
// regardless of which crons are registered.
test('production triggers stay absent from wrangler.toml while the Cloudflare cost incident is open (no cron reactivation)', () => {
  const triggers = wrangler.match(/\[triggers\][\s\S]*?crons\s*=\s*\[([^\]]*)\]/);
  assert.equal(triggers, null, 'wrangler.toml must not define production cron triggers while billing incident #02331941 is under investigation');
  assert.match(wrangler, /no \[triggers\] block while billing incident #02331941 is under investigation/i, 'the deliberate no-cron hotfix comment must still be present');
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
