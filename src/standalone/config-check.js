// FASE E: strict, secret-free configuration classification.
//
// Shared by `npm run config:check` (scripts/config-check.mjs) and the
// standalone server's /ready endpoint, so both report the exact same
// classification - never printing a value, only CONFIGURED/MISSING/
// DISABLED status. This is the one place that decides what "ready to
// scan" and "ready to publish" actually require.
'use strict';

// Automation flags server.js hard-overrides to 'false' unconditionally
// (see server.js's HARD_DISABLED_AUTOMATION_FLAGS) - always reported as
// DISABLED regardless of what is set in the environment, since setting
// them has no effect on the standalone lane.
const FORCE_DISABLED_KEYS = Object.freeze([
  'BETPRO_CRON_ENABLED',
  'BETPRO_LEGACY_CRON_ENABLED',
  'BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED',
  'BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED',
  'BETPRO_AUTO_SETTLEMENT_ENABLED',
  'BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED',
  'BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED',
]);

// At least one of these being configured means the scan cycle has a real
// odds/data source to call - without any of them, a scan can only ever
// report PROVIDER_UNAVAILABLE, never a real candidate.
const PROVIDER_KEY_GROUPS = Object.freeze([
  ['BETPRO_THE_ODDS_API_KEY'],
  ['ODDS_API_KEY', 'ODDS_API_IO_KEY'],
]);

// Notification credentials are OPTIONAL - BetPro's core function (produce
// PENDING_HUMAN_REVIEW, store it) never depends on these.
const NOTIFICATION_KEYS = Object.freeze(['BETPRO_TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_TOKEN']);
const NOTIFICATION_DESTINATION_KEYS = Object.freeze(['TELEGRAM_CHANNEL_ID', 'TELEGRAM_CHAT_ID', 'TELEGRAM_FREE_CHANNEL_ID']);

const REQUIRED_KEYS = Object.freeze(['BETPRO_ADMIN_TOKEN']);

function present(env, key) {
  return Boolean(String(env[key] || '').trim());
}

function anyPresent(env, keys) {
  return keys.some((key) => present(env, key));
}

/**
 * Classifies every relevant env var WITHOUT ever including its value.
 * @param {Record<string,string>} env
 */
export function classifyConfig(env = {}) {
  const entries = [];

  for (const key of REQUIRED_KEYS) {
    // `class` is the DECLARED classification (always 'REQUIRED' for these
    // keys) - whether it is actually present is tracked separately in
    // `configured`. Conflating the two here previously meant a missing
    // required key silently reclassified itself out of the "REQUIRED and
    // missing" check below, so config:check could never actually fail.
    entries.push({ key, class: 'REQUIRED', configured: present(env, key) });
  }

  for (const group of PROVIDER_KEY_GROUPS) {
    for (const key of group) {
      entries.push({ key, class: 'OPTIONAL', configured: present(env, key) });
    }
  }

  for (const key of [...NOTIFICATION_KEYS, ...NOTIFICATION_DESTINATION_KEYS]) {
    entries.push({ key, class: 'OPTIONAL', configured: present(env, key) });
  }

  for (const key of FORCE_DISABLED_KEYS) {
    entries.push({ key, class: 'DISABLED', configured: present(env, key), note: 'hard-overridden to false by the standalone server regardless of this value' });
  }

  return entries;
}

/**
 * @param {Record<string,string>} env
 * @returns {{serviceReady: boolean, scanReady: boolean, publicationReady: boolean, reasons: {scanReady: string[], publicationReady: string[]}}}
 */
export function readinessLevels(env = {}) {
  const reasons = { scanReady: [], publicationReady: [] };

  const adminTokenPresent = present(env, 'BETPRO_ADMIN_TOKEN');
  if (!adminTokenPresent) reasons.scanReady.push('BETPRO_ADMIN_TOKEN missing');

  const providerConfigured = PROVIDER_KEY_GROUPS.some((group) => anyPresent(env, group));
  if (!providerConfigured) reasons.scanReady.push('no odds/data provider key configured (BETPRO_THE_ODDS_API_KEY or ODDS_API_KEY)');

  const scanReady = adminTokenPresent && providerConfigured;

  const notificationConfigured = anyPresent(env, NOTIFICATION_KEYS) && anyPresent(env, NOTIFICATION_DESTINATION_KEYS);
  if (!notificationConfigured) reasons.publicationReady.push('no Telegram bot token + destination configured - optional, BetPro Core still functions');
  const publicationReady = notificationConfigured;

  return { serviceReady: true, scanReady, publicationReady, reasons };
}

/**
 * Human-oriented summary matching the exact CONFIGURED/MISSING/DISABLED
 * format the phase spec asks for - never a value.
 * @param {Record<string,string>} env
 */
export function formatConfigReport(env = {}) {
  const entries = classifyConfig(env);
  const lines = entries.map((e) => {
    const status = e.class === 'DISABLED' ? 'DISABLED (forced)' : e.configured ? 'CONFIGURED' : e.class === 'REQUIRED' ? 'MISSING' : 'NOT SET (optional)';
    return `${e.key}: ${status}`;
  });
  return lines.join('\n');
}
