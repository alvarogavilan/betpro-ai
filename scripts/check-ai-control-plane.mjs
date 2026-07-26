import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const statePath = path.resolve('docs/ai-hq/control-plane-state.json');
const requiredRules = new Set([
  'BET365_REQUIRED',
  'PREMATCH_WITHIN_24H',
  'LIVE_STATISTICS_REQUIRED',
  'EXACT_MARKET_IDENTITY_REQUIRED',
  'HISTORICAL_SPORTING_MARKET_EVIDENCE_REQUIRED',
  'COMMITTEE_VETOES_REAL',
  'SHADOW_LEDGER_BEFORE_PRIVATE_REVIEW',
  'HUMAN_REVIEW_REQUIRED',
  'AUTOMATIC_BETTING_DISABLED',
  'PAYMENTS_DISABLED'
]);

function fail(message) {
  console.error(`AI control-plane validation failed: ${message}`);
  process.exitCode = 1;
}

if (!fs.existsSync(statePath)) {
  fail(`missing ${statePath}`);
} else {
  let state;
  try {
    state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  } catch (error) {
    fail(`invalid JSON: ${error.message}`);
  }

  if (state) {
    for (const key of ['schemaVersion', 'updatedAt', 'updatedBy', 'objective', 'mainSha', 'status', 'nearestVerifiedBlocker', 'claims', 'immutableRules']) {
      if (state[key] === undefined || state[key] === null || state[key] === '') fail(`missing required field ${key}`);
    }

    if (!/^[0-9a-f]{40}$/.test(state.mainSha || '')) fail('mainSha must be a full 40-character Git SHA');
    if (!Array.isArray(state.claims)) fail('claims must be an array');
    if (!Array.isArray(state.immutableRules)) fail('immutableRules must be an array');

    const taskIds = new Set();
    for (const claim of state.claims || []) {
      for (const key of ['taskId', 'owner', 'status', 'scope', 'startedAt', 'expiresAt']) {
        if (!claim[key]) fail(`claim is missing ${key}`);
      }
      if (taskIds.has(claim.taskId)) fail(`duplicate taskId ${claim.taskId}`);
      taskIds.add(claim.taskId);
      if (Date.parse(claim.expiresAt) <= Date.parse(claim.startedAt)) fail(`claim ${claim.taskId} expires before it starts`);
    }

    const actualRules = new Set(state.immutableRules || []);
    for (const rule of requiredRules) {
      if (!actualRules.has(rule)) fail(`immutable rule removed: ${rule}`);
    }

    if (!process.exitCode) console.log(`AI control-plane state valid: ${state.claims.length} claims, ${state.immutableRules.length} immutable rules.`);
  }
}
