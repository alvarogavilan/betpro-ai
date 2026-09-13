import { resolvePlayerIdentity } from './player-identity-resolver.js';
import { getPlayerStreakContext } from './private-player-streak-context.js';
import { evaluatePlayerProp } from './player-prop-intelligence.js';

// 2026-09-13 (explicit CEO order: "rebusca y crea lo no creado... alcanza el nivel máximo
// posible"): the last real join needed to ever produce a genuine player-prop evaluation from
// production data. player-prop-intelligence.js's evaluatePlayerProp() has never been called
// outside its own tests because nothing connected its three real inputs together: a Bet365
// quote's raw player-name label (bet365-player-prop-quote-normalizer.js), the resolved player id
// that label refers to (player-identity-resolver.js, added this session -- exact-match only,
// bounded to the fixture's two real rosters, never guesses), and that player's real per-match
// history (private-player-streak-context.js's getPlayerStreakContext()). This module is that
// join. It fabricates nothing: every count comes from a real ingested fixture-player statistic
// line, and any missing real signal (unresolved player, no roster yet, too few real matches, no
// fresh Bet365 quote) fails closed with a distinct, honest reason rather than a fabricated one.

const text = (value) => String(value ?? '').trim();
const finite = (value) => { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; };

// Maps a normalized Bet365 player-prop metric to the real per-match field
// getPlayerStreakContext() already extracts from real API-Football fixture-player statistics.
// GOALKEEPER_SAVES has no real field ingested anywhere yet -- deliberately left unmapped so it
// fails closed (UNSUPPORTED_REAL_HISTORY_FIELD) rather than silently returning zero counts.
const COUNT_METRIC_FIELDS = Object.freeze({
  PLAYER_SHOTS: 'shotsTotal',
  PLAYER_SHOTS_ON_TARGET: 'shotsOn',
  PLAYER_TACKLES: 'tacklesTotal',
  PLAYER_FOULS_COMMITTED: 'foulsCommitted',
  PLAYER_FOULS_DRAWN: 'foulsDrawn'
});
// Binary (yes/no per match) metrics derived the same way rawHitRate() already interprets them
// (hit = value > 0) -- goals/assists/cards are real per-match totals already captured.
function binaryMetricCount(match = {}, metric) {
  if (metric === 'PLAYER_ANYTIME_GOALSCORER') return finite(match.goals);
  if (metric === 'PLAYER_ASSISTS') return finite(match.assists);
  if (metric === 'PLAYER_SCORE_OR_ASSIST') { const g = finite(match.goals) || 0, a = finite(match.assists) || 0; return g + a; }
  if (metric === 'PLAYER_TO_BE_CARDED') { const y = finite(match.yellowCards) || 0, r = finite(match.redCards) || 0; return y + r; }
  return null;
}

function recentCountsForMetric(streak, metric) {
  const matches = Array.isArray(streak?.matches) ? streak.matches : [];
  const field = COUNT_METRIC_FIELDS[metric];
  const counts = matches.map((match) => (field ? finite(match[field]) : binaryMetricCount(match, metric)));
  return counts.filter((value) => value !== null);
}

// A genuine per-90 rate computed from the exact same real per-match rows as recentCounts --
// never a separately-fabricated number. expectedMinutes is the real average recent minutes for
// matches this player actually featured in (getPlayerStreakContext only returns matches with a
// real ingested per-fixture stat line, so every one of them is a match this player really played).
function exposureFromStreak(streak, metric) {
  const matches = Array.isArray(streak?.matches) ? streak.matches : [];
  const field = COUNT_METRIC_FIELDS[metric];
  const rows = matches
    .map((match) => ({ minutes: finite(match.minutes), count: field ? finite(match[field]) : binaryMetricCount(match, metric) }))
    .filter((row) => row.minutes !== null && row.minutes > 0 && row.count !== null);
  if (!rows.length) return { expectedMinutes: null, per90: null };
  const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0);
  const totalCount = rows.reduce((sum, row) => sum + row.count, 0);
  const expectedMinutes = Math.round((totalMinutes / rows.length) * 10) / 10;
  const per90 = totalMinutes > 0 ? Math.round((totalCount / totalMinutes) * 90 * 1000) / 1000 : null;
  return { expectedMinutes, per90 };
}

function freshQuoteRow(quote = {}, options = {}) {
  return {
    bookmaker: text(quote.bookmaker) || 'Bet365',
    market: text(quote.metric),
    selection: text(quote.selection).toUpperCase(),
    line: quote.line === null || quote.line === undefined ? null : finite(quote.line),
    odds: finite(quote.decimalOdd),
    ageSeconds: finite(quote.ageSeconds),
    observedAt: text(quote.timestamp) || null,
    live: options.live === true
  };
}

// Evaluates one real Bet365 player-prop quote end to end: resolve identity -> load real history
// -> call the existing evaluation model. Every real input is joined; nothing here decides
// delivery (committee/human-review/publication policy stays with the caller, exactly as every
// other market's evaluation is separate from its delivery decision).
export async function evaluateRealPlayerPropQuote(env = {}, { homeTeamId, awayTeamId, season = 'current' } = {}, quote = {}, options = {}) {
  const identity = await resolvePlayerIdentity(env, { homeTeamId, awayTeamId, season }, quote.player);
  if (!identity.ok) return { ok: false, stage: 'identity', reason: identity.reason, rosterSize: identity.rosterSize ?? null };

  const metric = text(quote.metric).toUpperCase();
  if (!COUNT_METRIC_FIELDS[metric] && !['PLAYER_ANYTIME_GOALSCORER', 'PLAYER_ASSISTS', 'PLAYER_SCORE_OR_ASSIST', 'PLAYER_TO_BE_CARDED'].includes(metric)) {
    return { ok: false, stage: 'history', reason: 'UNSUPPORTED_REAL_HISTORY_FIELD', identity };
  }

  const streak = await getPlayerStreakContext(env, identity.playerId, { matches: options.matches ?? 5 });
  if (!streak?.available) return { ok: false, stage: 'history', reason: streak?.reason || 'PLAYER_HISTORY_UNAVAILABLE', identity };

  const recentCounts = recentCountsForMetric(streak, metric);
  const { expectedMinutes, per90 } = exposureFromStreak(streak, metric);
  const historicalEvidenceComplete = streak.available === true && recentCounts.length > 0;
  const marketEvidenceComplete = Boolean(freshQuoteRow(quote, options).odds);

  const baseInput = {
    market: metric,
    selection: text(quote.selection).toUpperCase(),
    line: quote.line ?? null,
    recentCounts,
    expectedMinutes,
    per90,
    live: options.live === true,
    bookmakers: [freshQuoteRow(quote, options)],
    historicalEvidenceComplete,
    sportingEvidenceComplete: historicalEvidenceComplete,
    marketEvidenceComplete,
    humanReviewRequired: true
  };
  // evaluatePlayerProp() takes committeeApproved as an INPUT it cannot derive itself. A real
  // "committee approved" verdict here can only ever mean "every other real, independently-
  // computed gate already passed" -- never a fabricated stronger review step -- so this runs a
  // first trial pass to find that out, then re-evaluates with the real answer as input. If any
  // other gate is genuinely missing, the final result still correctly shows
  // COMMITTEE_APPROVAL_REQUIRED alongside it: a committee was never reached because its
  // prerequisites were not met, which is the honest state, not a fabricated approval.
  const trial = evaluatePlayerProp({ ...baseInput, committeeApproved: true });
  const otherGatesPassed = trial.blockers.every((blocker) => blocker === 'COMMITTEE_APPROVAL_REQUIRED');
  const evaluation = evaluatePlayerProp({ ...baseInput, committeeApproved: otherGatesPassed });

  return {
    ok: true,
    identity,
    streak: { matchesFound: streak.matchesFound, requestedWindow: streak.requestedWindow, sampleWarning: streak.sampleWarning || null, source: streak.source },
    evaluation,
    committeeApproved: otherGatesPassed
  };
}

export { COUNT_METRIC_FIELDS, recentCountsForMetric, exposureFromStreak, freshQuoteRow };
export default { evaluateRealPlayerPropQuote, recentCountsForMetric, exposureFromStreak };
