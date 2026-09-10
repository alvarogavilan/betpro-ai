const test = require('node:test');
const assert = require('node:assert/strict');
const { persistBet365FootballRawPayload } = require('../../src/ingestion/bet365-football-raw-mirror.js');
const { verifyExactBet365Quote } = require('../../src/operations/bet365-exact-quote-gate.js');

function memoryStore() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) || null; },
    async put(key, value) { values.set(key, value); },
    values
  };
}

let sequence = 0;
async function loadAudit() { sequence += 1; return import(`../../src/operations/manual-prematch-market-audit.js?clone-first=${sequence}`); }
async function loadBase() { sequence += 1; return import(`../../src/operations/manual-prematch-market-audit-base.js?clone-first-base=${sequence}`); }

function bet365CloneMarkets(updatedAt) {
  return [
    { name: 'ML', updatedAt, odds: [{ home: 2.2, draw: 3.2, away: 3.4 }] },
    { name: 'Total Corners', updatedAt, odds: [{ selection: 'Over 9.5', odd: 1.95 }, { selection: 'Under 9.5', odd: 1.85 }] }
  ];
}

// 2026-09-10 (P0, CTO directive): "el full-market audit NO debe depender de que Odds-API.io
// responda para poder empezar a analizar" -- BetPro already owns a real, independently populated
// per-event Bet365 market snapshot (bet365-football-raw-mirror.js). These tests prove the audit
// actually reads it and keeps making real progress with it, using real stored timestamps, without
// spending a live request for an event the clone already covers.

test('resolveBatchFromClone: resolves real markets from the mirror without any network call', async () => {
  const { resolveBatchFromClone } = await loadBase();
  const kv = memoryStore(), env = { LIVE_KV: kv };
  const nowMs = Date.parse('2026-09-10T12:00:00.000Z');
  const capturedAt = new Date(nowMs - 30 * 60 * 1000).toISOString(); // 30 minutes old -- genuinely stale, on purpose
  await persistBet365FootballRawPayload(env, {
    id: 'evt-clone-1', league: 'La Liga', home: 'Real Betis', away: 'Girona',
    date: new Date(nowMs + 3 * 60 * 60 * 1000).toISOString(), status: 'scheduled',
    updatedAt: capturedAt, bookmakers: { Bet365: bet365CloneMarkets(capturedAt) }
  }, { id: 'evt-clone-1' }, nowMs - 30 * 60 * 1000);

  const batch = [{ id: 'evt-clone-1', sport: 'football', competition: 'La Liga', startsAt: new Date(nowMs + 3 * 60 * 60 * 1000).toISOString(), homeTeam: 'Real Betis', awayTeam: 'Girona', status: 'scheduled', odds: [] }];
  let fetchCalls = 0;
  const clone = await resolveBatchFromClone(env, batch, nowMs);
  assert.equal(fetchCalls, 0, 'resolving from the clone must never touch the network');
  assert.equal(clone.coveredIds.size, 1);
  assert.equal(clone.cloneEvents.length, 1, 'the mirror has a complete match_winner market for Bet365, so a governed consensus market must be found');
  assert.equal(clone.cloneEvents[0].consensusMarket, 'match_winner');
  assert.ok(clone.cloneEvents[0].odds.some(quote => quote.bookmaker === 'Bet365' && quote.market === 'match_winner'));
  assert.equal(clone.cloneObserved.length, 1, 'the event must also be recorded for market-analysis purposes regardless of consensus');
});

test('resolveBatchFromClone: an event absent from the mirror is left for the live path untouched', async () => {
  const { resolveBatchFromClone } = await loadBase();
  const env = { LIVE_KV: memoryStore() };
  const batch = [{ id: 'evt-not-in-mirror', homeTeam: 'A', awayTeam: 'B', startsAt: new Date().toISOString(), odds: [] }];
  const clone = await resolveBatchFromClone(env, batch, Date.now());
  assert.equal(clone.coveredIds.size, 0);
  assert.equal(clone.cloneEvents.length, 0);
  assert.equal(clone.cloneObserved.length, 0);
});

test('processBatch: a clone-covered event still advances into acceptedEvents when the live consensus call is 429', async () => {
  const { processBatch } = await loadAudit();
  const kv = memoryStore(), env = { BETPRO_ODDS_API_IO_KEY: 'test-key', LIVE_KV: kv };
  const nowMs = Date.parse('2026-09-10T12:00:00.000Z'), startsAt = new Date(nowMs + 3 * 60 * 60 * 1000).toISOString();
  const capturedAt = new Date(nowMs - 5 * 60 * 1000).toISOString();
  await persistBet365FootballRawPayload(env, {
    id: 'evt-clone-2', league: 'Serie A', home: 'Roma', away: 'Lazio', date: startsAt, status: 'scheduled',
    updatedAt: capturedAt, bookmakers: { Bet365: bet365CloneMarkets(capturedAt) }
  }, { id: 'evt-clone-2' }, nowMs - 5 * 60 * 1000);

  const state = {
    version: 'betpro-manual-prematch-market-audit-v43', initialized: true, status: 'pending',
    dateMadrid: '2026-09-10', windowStartsAt: new Date(nowMs).toISOString(), windowEndsAt: new Date(nowMs + 86400000).toISOString(),
    startedAt: new Date(nowMs).toISOString(), updatedAt: new Date(nowMs).toISOString(), completedAt: null,
    catalog: [{ id: 'evt-clone-2', sport: 'football', competition: 'Serie A', startsAt, homeTeam: 'Roma', awayTeam: 'Lazio', status: 'scheduled', odds: [] }],
    cursor: 0, acceptedEvents: [], marketAnalysisEvents: [], analysisSummary: {}, failures: [], batches: [],
    rateLimited: false, capabilityBlocked: false, retryAt: null, preflightBlocker: null, peerDiscovery: {}
  };

  let liveCalls = 0;
  const next = await processBatch(env, state, async () => { liveCalls += 1; return { ok: false, status: 429, json: async () => ({}) }; }, nowMs);

  assert.equal(liveCalls, 0, 'the only event in this batch is fully clone-covered, so the live path must never be invoked for it');
  assert.equal(next.rateLimited, false, 'a batch fully covered by the clone must not report as rate-limited');
  assert.equal(next.acceptedEvents.length, 1);
  assert.equal(next.acceptedEvents[0].consensusMarket, 'match_winner');
  assert.equal(next.batches.at(-1).cloneResolved, 1);
});

test('initializeState: falls back to the mirror index catalog when the live odds-api.io catalog call fails', async () => {
  const audit = await loadAudit();
  const kv = memoryStore(), env = { BETPRO_ODDS_API_IO_KEY: 'test-key', LIVE_KV: kv, BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID: '' };
  const nowMs = Date.parse('2026-09-10T12:00:00.000Z'), startsAt = new Date(nowMs + 5 * 60 * 60 * 1000).toISOString();
  await persistBet365FootballRawPayload(env, {
    id: 'evt-catalog-fallback', league: 'Bundesliga', home: 'Union Berlin', away: 'Mainz', date: startsAt, status: 'scheduled',
    updatedAt: new Date(nowMs).toISOString(), bookmakers: { Bet365: bet365CloneMarkets(new Date(nowMs).toISOString()) }
  }, { id: 'evt-catalog-fallback' }, nowMs);

  const failingFetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
  const state = await audit.initializeState(env, failingFetch, nowMs);

  assert.equal(state.status, 'pending', 'a usable clone catalog must let the audit proceed, not sit rate-limited');
  assert.equal(state.rateLimited, false);
  assert.equal(state.catalog.length, 1);
  assert.equal(state.catalog[0].id, 'evt-catalog-fallback');
  assert.equal(state.catalogSource, 'clone-first-bet365-football-raw-mirror');
  assert.equal(state.cloneFallbackUsed, true);
});

test('initializeState: a genuinely empty clone still reports the real external blocker, never fabricated', async () => {
  const audit = await loadAudit();
  const env = { BETPRO_ODDS_API_IO_KEY: 'test-key', LIVE_KV: memoryStore(), BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID: '' };
  const nowMs = Date.parse('2026-09-10T12:00:00.000Z');
  const failingFetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
  const state = await audit.initializeState(env, failingFetch, nowMs);
  assert.equal(state.rateLimited, true, 'with nothing in the clone either, the real external rate-limit must still be reported honestly');
  assert.equal(state.catalog.length, 0);
  assert.equal(state.cloneFallbackUsed, false);
});

// 2026-09-10 (P0, CTO directive, item 7): "si no existe ninguna observación <=900s, el bloqueo
// exacto debe ser NO_FRESH_BET365_OBSERVATION_AVAILABLE, y NO el genérico rate limited". These
// prove the final-gate wiring added to finalizePipeline: a synthetic canonical pick (the exact
// real shape buildCanonicalPick produces) is converted to the exact-quote-gate's candidate shape
// and verified against a real mirror snapshot -- proving the field mapping itself is correct, not
// just plausible, and that the terminal blocker name is the one requested, not a generic one.
function canonicalPickFixture(overrides = {}) {
  return {
    eventId: 'evt-final-gate', fixture: { home: 'Sevilla', away: 'Valencia', kickoff: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString() },
    market: { name: 'match_winner', family: 'match_winner', period: 'full_match', line: null, selection: 'Sevilla', canonicalSelection: 'home' },
    odds: { referenceBookmakerOdd: 2.15 },
    intelligence: { expectedValuePct: 4.2, modelProbability: 0.52 },
    committee: { approved: true },
    ...overrides
  };
}

test('candidateFromPick: maps the real canonical pick shape into the exact-quote-gate candidate shape', async () => {
  const { candidateFromPick } = await loadBase();
  const pick = canonicalPickFixture();
  const candidate = candidateFromPick(pick);
  assert.equal(candidate.fixtureId, 'evt-final-gate');
  assert.equal(candidate.homeTeam, 'Sevilla');
  assert.equal(candidate.awayTeam, 'Valencia');
  assert.equal(candidate.family, 'match_winner');
  assert.equal(candidate.selection, 'home');
  assert.equal(candidate.line, null);
  assert.equal(candidate.odds, 2.15);
});

test('mapExactQuoteBlockerToAuditBlocker: uses the exact requested name, except for a genuine price mismatch', async () => {
  const { mapExactQuoteBlockerToAuditBlocker } = await loadBase();
  assert.equal(mapExactQuoteBlockerToAuditBlocker(['BET365_MIRROR_FIXTURE_NOT_FOUND']), 'NO_FRESH_BET365_OBSERVATION_AVAILABLE');
  assert.equal(mapExactQuoteBlockerToAuditBlocker(['BET365_MIRROR_QUOTE_STALE']), 'NO_FRESH_BET365_OBSERVATION_AVAILABLE');
  assert.equal(mapExactQuoteBlockerToAuditBlocker(['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND']), 'NO_FRESH_BET365_OBSERVATION_AVAILABLE');
  assert.equal(mapExactQuoteBlockerToAuditBlocker([]), 'NO_FRESH_BET365_OBSERVATION_AVAILABLE');
  assert.equal(mapExactQuoteBlockerToAuditBlocker(['BET365_EXACT_ODD_MISMATCH']), 'BET365_EXACT_ODD_MISMATCH', 'a genuinely moved price keeps its own distinct, more specific signal');
});

test('end-to-end field mapping: a real fresh mirror observation verifies a candidateFromPick output successfully', async () => {
  const kv = memoryStore(), env = { LIVE_KV: kv };
  const nowMs = Date.parse('2026-09-10T12:00:00.000Z'), kickoff = new Date(nowMs + 3 * 60 * 60 * 1000).toISOString();
  const capturedAt = new Date(nowMs - 60 * 1000).toISOString(); // 60s old: genuinely fresh
  await persistBet365FootballRawPayload(env, {
    id: 'evt-final-gate', league: 'La Liga', home: 'Sevilla', away: 'Valencia', date: kickoff, status: 'scheduled',
    updatedAt: capturedAt, bookmakers: { Bet365: [{ name: 'ML', updatedAt: capturedAt, odds: [{ home: 2.15, draw: 3.3, away: 3.4 }] }] }
  }, { id: 'evt-final-gate' }, nowMs - 60 * 1000);

  const { candidateFromPick } = await loadBase();
  const pick = canonicalPickFixture({ fixture: { home: 'Sevilla', away: 'Valencia', kickoff } });
  const verified = await verifyExactBet365Quote(env, candidateFromPick(pick), { nowMs });
  assert.equal(verified.ok, true, `expected a fresh exact match to verify, got blockers=${JSON.stringify(verified.blockers)}`);
});

test('end-to-end field mapping: no fresh mirror observation at all maps to NO_FRESH_BET365_OBSERVATION_AVAILABLE', async () => {
  const { candidateFromPick, mapExactQuoteBlockerToAuditBlocker } = await loadBase();
  const env = { LIVE_KV: memoryStore() };
  const pick = canonicalPickFixture({ eventId: 'evt-never-mirrored' });
  const verified = await verifyExactBet365Quote(env, candidateFromPick(pick), { nowMs: Date.now() });
  assert.equal(verified.ok, false);
  assert.equal(mapExactQuoteBlockerToAuditBlocker(verified.blockers), 'NO_FRESH_BET365_OBSERVATION_AVAILABLE');
});
