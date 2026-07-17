import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildShadowLedgerRequest } from '../scripts/first-pick-watch-normalize.mjs';

const require = createRequire(import.meta.url);
const { boundedBlockedCandidates, MAX_BLOCKED_CANDIDATE_DIAGNOSTICS } = require('../src/operations/readiness-service.js');

test('readiness preserves only bounded safe fields from blocked candidates', () => {
  const blocked = Array.from({ length: 7 }, (_, index) => ({
    eventId: `event-${index + 1}`,
    homeTeam: `Home ${index + 1}`,
    awayTeam: `Away ${index + 1}`,
    kickoff: '2026-07-17T20:00:00.000Z',
    market: 'match_winner',
    selection: 'home',
    bookmaker: 'Bet365',
    reasonCodes: ['MISSING_HISTORICAL_EVIDENCE'],
    intelligenceEvidence: {
      joined: false,
      error: 'api_football_fixture_match_not_found',
      diagnostics: { rowsReceived: 12 }
    },
    ignoredSensitiveField: 'must-not-leak'
  }));

  const result = boundedBlockedCandidates(blocked);

  assert.equal(result.length, MAX_BLOCKED_CANDIDATE_DIAGNOSTICS);
  assert.equal(result[0].eventId, 'event-1');
  assert.equal(result[0].intelligenceEvidence.error, 'api_football_fixture_match_not_found');
  assert.equal(result[0].ignoredSensitiveField, undefined);
});

test('watcher diagnostic carries bounded candidate-level intelligence evidence', () => {
  const readiness = {
    ready: false,
    blockers: ['ALL_PICKS_BLOCKED', 'NO_BEST_PICK'],
    normalization: {
      consensus: {
        intelligenceEvidence: { requested: true, joined: 0, failed: 1, uniqueFixtures: 1 }
      }
    },
    blockedCandidates: [
      {
        eventId: 'event-1',
        homeTeam: 'Home',
        awayTeam: 'Away',
        reasonCodes: ['MISSING_HISTORICAL_EVIDENCE'],
        intelligenceEvidence: {
          joined: false,
          error: 'api_football_fixture_match_not_found',
          diagnostics: { rowsReceived: 12 }
        }
      }
    ]
  };

  const result = buildShadowLedgerRequest(readiness);

  assert.equal(result.ready, false);
  assert.equal(result.diagnostic.stage, 'CONTEXTUAL_PROPOSAL');
  assert.equal(result.diagnostic.blockedCandidates.length, 1);
  assert.equal(result.diagnostic.blockedCandidates[0].eventId, 'event-1');
  assert.equal(result.diagnostic.blockedCandidates[0].intelligenceEvidence.diagnostics.rowsReceived, 12);
});
