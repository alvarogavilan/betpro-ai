// Shared across every place a distinct-bookmaker count gates MIN_VALID_BOOKMAKERS: the
// single-provider consensus in feed-pipeline.js (issue #837, PR #857) and the cross-provider
// (odds-api.io + API-Football) third-bookmaker consensus in odds-api-io-bet365-adapter.js /
// api-football-third-bookmaker.js (issue #837 CTO directive, 2026-08-07). Real evidence: the-
// odds-api's own raw feed listed "Bet365" and "Bet365 (no latency)" as separate bookmaker
// titles for byte-identical odds -- the same real bookmaker counted twice. Collapsing that
// pattern must be identical everywhere a count decides whether a real 3rd bookmaker exists,
// regardless of which provider supplied which row.
function canonicalBookmakerKey(name) {
  const raw = String(name || '').trim().toLowerCase();
  const withoutQualifier = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return withoutQualifier === 'bet365' ? withoutQualifier : raw;
}

module.exports = { canonicalBookmakerKey };
