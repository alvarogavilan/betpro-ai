const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const wrangler = readFileSync(join(root, 'wrangler.toml'), 'utf8');
const schedule = readFileSync(join(root, 'src/runtime/live-prematch-schedule-v50.js'), 'utf8');
const entrypoint = readFileSync(join(root, 'src/runtime/live-prematch-entrypoint-v50.js'), 'utf8');

test('production triggers do not schedule the PREMATCH acquisition cron in LIVE-only mode', () => {
  const triggers = wrangler.match(/\[triggers\]\s*crons\s*=\s*\[([^\]]*)\]/s);
  assert.ok(triggers, 'wrangler.toml must define production cron triggers');
  assert.doesNotMatch(triggers[1], /7 \* \* \* \*/, 'PREMATCH cron must not be deployed while LIVE-only is active');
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
