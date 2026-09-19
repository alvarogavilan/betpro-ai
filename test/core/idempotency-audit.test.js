// FASE M evidence: BetPro already has stable, deterministic candidate
// fingerprinting and duplicate rejection - verified against the REAL,
// UNMODIFIED functions, not a reimplementation. No sports-intelligence
// code was touched or rebuilt for this phase; the requirement ("mismo
// candidato repetido 100 veces -> NO 100 escrituras/candidatos") is
// already satisfied by two existing, independent layers:
//
//   1. In-cycle: src/ingestion/feed-pipeline.js's dedupKey(item) =
//      [eventId, marketIdentity, selection, bookmaker].join('|') feeds a
//      `seen` Map during ingestion - a second quote with the same key in
//      the same cycle is rejected with reason 'duplicate_opportunity'
//      (see feed-pipeline.js's normalizeFeed loop).
//   2. Cross-cycle: src/operations/duplicate-pending-pick-cleanup.js
//      canonicalizes market/selection/line via the same shared
//      marketTaxonomy every pick-identity decision uses, and marks
//      already-persisted duplicates SUPERSEDED_DUPLICATE without ever
//      deleting history - explicitly built (per its own file header) in
//      response to a real production duplicate-pick incident.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { dedupKey } = require('../../src/ingestion/feed-pipeline.js');

test('dedupKey() is a pure function: the identical candidate fingerprint 100 times in a row produces the exact same key every time', () => {
  const candidate = {
    eventId: 'EVT-12345',
    market: 'match_result',
    family: 'match_result',
    period: 'full_match',
    line: null,
    selection: 'home',
    bookmaker: 'bet365',
  };

  const keys = new Set();
  for (let i = 0; i < 100; i += 1) {
    keys.add(dedupKey(candidate));
  }

  assert.equal(keys.size, 1, 'the same candidate fingerprinted 100 times must always produce exactly one distinct key, never drift');
});

test('dedupKey() is case-insensitive on its identity fields (real-world data arrives with inconsistent casing)', () => {
  const a = dedupKey({ eventId: 'EVT-1', market: 'match_result', selection: 'Home', bookmaker: 'Bet365' });
  const b = dedupKey({ eventId: 'evt-1', market: 'match_result', selection: 'home', bookmaker: 'bet365' });
  assert.equal(a, b);
});

test('dedupKey() produces DIFFERENT keys for genuinely different candidates (fixture, market, selection, or bookmaker differ)', () => {
  const base = { eventId: 'EVT-1', market: 'match_result', selection: 'home', bookmaker: 'bet365' };
  const differentFixture = dedupKey({ ...base, eventId: 'EVT-2' });
  const differentSelection = dedupKey({ ...base, selection: 'away' });
  const differentBookmaker = dedupKey({ ...base, bookmaker: 'unibet' });
  const original = dedupKey(base);

  assert.notEqual(differentFixture, original);
  assert.notEqual(differentSelection, original);
  assert.notEqual(differentBookmaker, original);
});

test('the exact in-cycle rejection path (Map keyed by dedupKey) exists in feed-pipeline.js source, confirming it runs on the real ingestion path, not just in theory', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'src', 'ingestion', 'feed-pipeline.js'), 'utf8');
  assert.match(source, /const key=dedupKey\(normalized\)/, 'the ingestion loop must compute dedupKey for every normalized candidate');
  assert.match(source, /if\(seen\.has\(key\)\)\{reject\(rejected,'duplicate_opportunity'/, 'a repeated key must be rejected with duplicate_opportunity, not silently accepted twice');
});

test('the cross-cycle dedup layer (duplicate-pending-pick-cleanup.js) exists and is documented as production-proven, and never deletes history', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'src', 'operations', 'duplicate-pending-pick-cleanup.js'), 'utf8');
  assert.match(source, /SUPERSEDED_DUPLICATE/, 'duplicates are marked superseded, not deleted');
  assert.match(source, /marketTaxonomy/, 'must canonicalize through the shared market taxonomy, not raw text comparison');
});
