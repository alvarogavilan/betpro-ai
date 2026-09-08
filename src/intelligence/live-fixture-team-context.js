import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { ingestFixtureLineups, ingestFixtureInjuries } from './private-football-warehouse.js';
import { lineupSummary, injurySummary, suspensionLike, attachPlayerStreaks } from './api-football-current-team-news.js';

const MODEL = 'live-fixture-team-context-v1';
const API_FOOTBALL_BASE_URL = 'https://v3.football.api-sports.io';
const DEFAULT_TIMEOUT_MS = 5000;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function timeoutMs(env = {}) { const value = Number(env.BETPRO_FEED_TIMEOUT_MS || DEFAULT_TIMEOUT_MS); return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS; }

async function fetchRows(url, { apiKey, fetchImpl = fetch, timeout = DEFAULT_TIMEOUT_MS, requestRows = requestApiFootballRows, store = null, lane = 'live' } = {}) {
  const timedFetch = async (requestUrl, init = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try { return await fetchImpl(requestUrl, { ...init, signal: controller.signal }); }
    finally { clearTimeout(timer); }
  };
  return requestRows({ url, headers: { accept: 'application/json', 'x-apisports-key': apiKey }, fetchImpl: timedFetch, store, lane });
}

// A LIVE fixture is, by definition, already past kickoff -- unlike PREMATCH's
// api-football-current-team-news.js, this never needs to gate on a pre-kickoff publication
// window (LINEUP_PUBLICATION_WINDOW_MS): official lineups for an in-play match are either
// already published by the provider or they are not, full stop. `completeLineups` reuses the
// exact same real API-Football v3 /fixtures/lineups row shape and lineupSummary() parser as
// PREMATCH's current-team-news module (verified there against this repo's own test fixtures),
// so both lanes agree on what "official starting lineup" means. This function is called ONLY
// for the handful of real, already-Bet365-verified LIVE candidates governed-pick-review-cycle.js's
// liveLane() processes per cycle -- never the full raw live-fixture list from
// live-radar-verified-scan.js's fast per-minute scan -- so the two extra real provider calls it
// makes stay bounded to that same small candidate count.
export async function getLiveFixtureTeamContext(env = {}, rawFixtureId, options = {}) {
  const fixtureId = text(rawFixtureId);
  if (!fixtureId) return { model: MODEL, available: false, reason: 'LIVE_TEAM_CONTEXT_FIXTURE_ID_REQUIRED' };
  const apiKey = text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY);
  if (!apiKey) return { model: MODEL, available: false, fixtureId, reason: 'LIVE_TEAM_CONTEXT_API_FOOTBALL_KEY_REQUIRED' };
  const base = resolveApiFootballBaseUrl(env, text(env.BETPRO_API_FOOTBALL_BASE_URL) || API_FOOTBALL_BASE_URL);
  const fetchImpl = options.fetchImpl || fetch, requestRows = options.requestRows || requestApiFootballRows, timeout = timeoutMs(env), store = env?.LIVE_KV;
  const fetchedAt = new Date().toISOString();

  let completeLineups = [], lineupsError = null;
  try {
    const rows = await fetchRows(`${base}/fixtures/lineups?fixture=${encodeURIComponent(fixtureId)}`, { apiKey, fetchImpl, timeout, requestRows, store });
    const lineups = list(rows).map(lineupSummary);
    // Mirrors api-football-current-team-news.js's own "complete lineup" definition exactly (a
    // real full 11-player starting XI plus a named coach for that team's row) -- and, like that
    // module, requires BOTH teams' lineups before treating this as verified: a single published
    // side is real data but not yet the complete picture this field's name promises.
    completeLineups = lineups.filter(row => row.team.name && row.starters.length === 11 && row.coach.name);
  } catch (error) { lineupsError = text(error?.message || error); }

  let injuries = [], suspensions = [], injuriesError = null;
  try {
    const rows = await fetchRows(`${base}/injuries?fixture=${encodeURIComponent(fixtureId)}`, { apiKey, fetchImpl, timeout, requestRows, store });
    injuries = list(rows).map(injurySummary);
    suspensions = list(rows).filter(suspensionLike).map(injurySummary);
  } catch (error) { injuriesError = text(error?.message || error); }

  const lineupsAvailable = completeLineups.length >= 2;
  const playerStreaks = lineupsAvailable ? await attachPlayerStreaks(env, completeLineups, { matches: options.matches || 5 }) : null;
  const injuriesAvailable = !injuriesError;

  // Archive into the same real fixture-detail record the (fixed) prematch/detail lanes write to
  // -- so a live fixture's official lineups/injuries become real, reusable warehouse data (for
  // future streak/history lookups on THESE exact players/fixture) rather than a throwaway
  // in-memory read, same as archiveVerifiedTeamContext() already does for PREMATCH.
  // Sequential, not Promise.all/allSettled: both ingest calls read-modify-write the SAME
  // fixture-detail record (private-football-warehouse.js's mergeFixtureDetail), so running them
  // concurrently would race -- each reading the record before the other's write lands -- and the
  // second write would silently clobber the first field instead of merging with it.
  if (lineupsAvailable) await ingestFixtureLineups(env, fixtureId, completeLineups, { source: 'live-fixture-team-context', fetchedAt });
  if (injuriesAvailable) await ingestFixtureInjuries(env, fixtureId, injuries, { source: 'live-fixture-team-context', fetchedAt });

  return {
    model: MODEL,
    available: lineupsAvailable || injuriesAvailable,
    fixtureId,
    fetchedAt,
    lineups: lineupsAvailable
      ? { status: 'VERIFIED', teams: completeLineups, playerStreaks }
      : { status: lineupsError ? 'SOURCE_FAILED' : 'UNAVAILABLE', teams: [], playerStreaks: null, reason: lineupsError || 'official_lineups_not_found_for_live_fixture' },
    // Real, provider-confirmed absences for this exact fixture -- the same /injuries endpoint and
    // suspensionLike() heuristic PREMATCH already uses. LIVE had NO confirmed-absence evidence
    // anywhere in its pipeline before this: this closes that real gap the same low-cost way.
    injuries: injuriesAvailable ? { status: 'VERIFIED', count: injuries.length, players: injuries } : { status: 'SOURCE_FAILED', count: 0, players: [], reason: injuriesError },
    suspensions: injuriesAvailable ? { status: 'VERIFIED', count: suspensions.length, players: suspensions } : { status: 'SOURCE_FAILED', count: 0, players: [] },
    source: 'api-football'
  };
}

export { MODEL };
export default { getLiveFixtureTeamContext };
