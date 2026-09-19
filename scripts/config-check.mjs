#!/usr/bin/env node
// FASE E: npm run config:check
// Strict configuration validation - classifies every relevant variable
// as REQUIRED/OPTIONAL/DISABLED and whether it's CONFIGURED or MISSING.
// NEVER prints a value.
'use strict';

import { classifyConfig, readinessLevels, formatConfigReport } from '../src/standalone/config-check.js';

function main() {
  console.log('=== BetPro AI standalone - configuration check ===\n');
  console.log(formatConfigReport(process.env));

  const levels = readinessLevels(process.env);
  console.log('\n=== Readiness ===');
  console.log(`serviceReady:     ${levels.serviceReady}`);
  console.log(`scanReady:        ${levels.scanReady}${levels.reasons.scanReady.length ? ` (${levels.reasons.scanReady.join('; ')})` : ''}`);
  console.log(`publicationReady: ${levels.publicationReady}${levels.reasons.publicationReady.length ? ` (${levels.reasons.publicationReady.join('; ')})` : ''}`);

  const entries = classifyConfig(process.env);
  const missingRequired = entries.filter((e) => e.class === 'REQUIRED' && !e.configured);
  if (missingRequired.length) {
    console.error(`\nFAIL: missing required configuration: ${missingRequired.map((e) => e.key).join(', ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('\nOK: all required configuration present.');
  if (!levels.scanReady) console.log('NOTE: scanReady is false - a real scan cannot run yet (see reasons above). This is expected until real provider credentials are supplied.');
  if (!levels.publicationReady) console.log('NOTE: publicationReady is false - Telegram is not configured. This is fine; BetPro Core does not require it.');
}

main();
