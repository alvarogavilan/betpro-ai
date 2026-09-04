import { memoryStore } from '../services/memory-service.js';

const MODEL = 'private-team-season-statistics-context-v1';
const PREFIX = 'private-team-season-statistics:v1:';

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
// A bare Number(value) coerces null/undefined/'' to 0 (Number.isFinite-true), which would
// silently turn "this exact split was never reported by the provider" into a fabricated zero --
// the exact failure class already fixed in private-stadium-context.js's own finite() (a missing
// elevationM was being rendered as elevationM:0). Guarded identically here.
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function teamId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:team:') ? raw : `api-football:team:${raw}`; }
function leagueId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:league:') ? raw : `api-football:league:${raw}`; }
function key(rawTeamId, rawLeagueId, season) { return `${PREFIX}${encodeURIComponent(teamId(rawTeamId))}:${encodeURIComponent(leagueId(rawLeagueId))}:${encodeURIComponent(text(season))}`; }
async function readJson(store, k, fallback = null) { if (!store?.get) return fallback; try { const raw = await store.get(k); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
async function writeJson(store, k, value) { if (!store?.put) return false; await store.put(k, JSON.stringify(value)); return true; }

// Real API-Football v3 /teams/statistics documented response shape (a single OBJECT under
// `response`, not an array -- see api-football-backpressure.js's requestObject()). This repo has
// NO live API key to confirm this shape empirically from this sandbox (issue #837, quota
// exhausted), so the fields below are split into two explicit confidence tiers rather than
// treated uniformly:
//
// HIGH CONFIDENCE -- fixtures.played/wins/draws/loses.{home,away,total},
// goals.for/against.total/average.{home,away,total}, clean_sheet.{home,away,total},
// failed_to_score.{home,away,total}, penalty.scored/missed.{total,percentage}, penalty.total,
// biggest.streak.{wins,draws,loses}, form. These are the long-stable, extensively documented
// core of this exact endpoint and have been the same shape across this provider's v3 docs for
// years -- extracted with normal field-name confidence, still fully null-checked per field
// (never a bare Number() coercion -- see finite() above).
//
// UNVERIFIED AGAINST A LIVE RESPONSE -- flagged individually below, extracted defensively (never
// assumed, degrades to null/empty rather than guessed) but the FIRST real production read of
// this endpoint must confirm these before they are trusted for a priced market:
//   - biggest.wins.{home,away} / biggest.loses.{home,away}: stored as the raw provider string
//     verbatim (e.g. "5-0") rather than parsed into home/away integers -- parsing would require
//     assuming a delimiter/order this repo cannot confirm from here.
//   - cards.yellow / cards.red minute-band buckets: this repo does not hardcode the provider's
//     own band key strings (commonly documented as "0-15","16-30",...,"106-120", but NOT
//     independently confirmed here) -- instead every key present on the real response is passed
//     through generically, with only its own `total`/`percentage` values defensively coerced.
//     A response shaped differently than expected simply yields an empty band map, never a
//     fabricated band.
//   - lineups (`formation`/`played` per entry, i.e. "formation-usage counts"): field names taken
//     from documentation only, not confirmed against a real response from this account/plan.
function sideSplit(node) {
  const home = finite(node?.home), away = finite(node?.away), total = finite(node?.total);
  if (home === null && away === null && total === null) return null;
  return { home, away, total };
}
function fixturesBlock(fixtures) {
  const played = sideSplit(fixtures?.played), wins = sideSplit(fixtures?.wins), draws = sideSplit(fixtures?.draws), loses = sideSplit(fixtures?.loses);
  if (!played && !wins && !draws && !loses) return null;
  return { played, wins, draws, loses };
}
function goalsSideBlock(node) {
  const total = sideSplit(node?.total), average = sideSplit(node?.average);
  if (!total && !average) return null;
  return { total, average };
}
function goalsBlock(goals) {
  const forGoals = goalsSideBlock(goals?.for), against = goalsSideBlock(goals?.against);
  if (!forGoals && !against) return null;
  return { for: forGoals, against };
}
function penaltyOutcome(node) {
  const total = finite(node?.total), percentage = text(node?.percentage) || null;
  if (total === null && !percentage) return null;
  return { total, percentage };
}
function penaltyBlock(penalty) {
  const scored = penaltyOutcome(penalty?.scored), missed = penaltyOutcome(penalty?.missed), total = finite(penalty?.total);
  if (!scored && !missed && total === null) return null;
  return { scored, missed, total };
}
function biggestStreak(biggest) {
  const streak = object(biggest?.streak), wins = finite(streak.wins), draws = finite(streak.draws), loses = finite(streak.loses);
  if (wins === null && draws === null && loses === null) return null;
  return { wins, draws, loses };
}
// UNVERIFIED (see module comment): stores the provider's own result string verbatim, never
// parsed into numbers.
function biggestResultStrings(node) {
  const home = text(node?.home) || null, away = text(node?.away) || null;
  if (!home && !away) return null;
  return { home, away };
}
function biggestBlock(biggest) {
  const streak = biggestStreak(biggest), wins = biggestResultStrings(biggest?.wins), loses = biggestResultStrings(biggest?.loses);
  if (!streak && !wins && !loses) return null;
  return { streak, wins, loses };
}
// UNVERIFIED (see module comment): generic pass-through over whatever minute-band keys the real
// response actually carries -- never a hardcoded band list, so a real response with different
// bucketing (or none at all) degrades to an empty object rather than a guessed shape.
function cardsByBand(node) {
  const bands = {};
  for (const [bandKey, value] of Object.entries(object(node))) {
    const total = finite(value?.total), percentage = text(value?.percentage) || null;
    if (total === null && !percentage) continue;
    bands[bandKey] = { total, percentage };
  }
  return Object.keys(bands).length ? bands : null;
}
function cardsBlock(cards) {
  const yellow = cardsByBand(cards?.yellow), red = cardsByBand(cards?.red);
  if (!yellow && !red) return null;
  return { yellow, red };
}
// UNVERIFIED (see module comment): formation-usage counts, field names per documentation only.
function formationUsage(lineups) {
  const rows = list(lineups).map(entry => ({ formation: text(entry?.formation) || null, played: finite(entry?.played) })).filter(row => row.formation !== null || row.played !== null);
  return rows.length ? rows : null;
}

// Never throws on an unexpected/malformed real response -- degrades to available:false with an
// honest reason, exactly the discipline this warehouse's whole safety culture requires (never a
// fabricated zero standing in for "the real shape didn't match what this code expected").
export function deriveTeamSeasonStatistics(raw) {
  const row = object(raw);
  const fixtures = fixturesBlock(row.fixtures);
  if (!fixtures) return { available: false, reason: 'UNEXPECTED_RESPONSE_SHAPE' };
  return {
    available: true,
    form: text(row.form) || null,
    fixtures,
    goals: goalsBlock(row.goals),
    cleanSheet: sideSplit(row.clean_sheet),
    failedToScore: sideSplit(row.failed_to_score),
    penalties: penaltyBlock(row.penalty),
    biggest: biggestBlock(row.biggest),
    cards: cardsBlock(row.cards),
    formationUsage: formationUsage(row.lineups)
  };
}

export async function upsertTeamSeasonStatisticsContext(env, input = {}) {
  const store = memoryStore(env); if (!store) return { ok: false, reason: 'TEAM_SEASON_STATISTICS_KV_MISSING' };
  const canonicalTeamId = teamId(input.teamId); const canonicalLeagueId = leagueId(input.leagueId); const season = text(input.season);
  if (!canonicalTeamId || !canonicalLeagueId || !season) return { ok: false, reason: 'TEAM_LEAGUE_SEASON_REQUIRED' };
  const derived = deriveTeamSeasonStatistics(input.raw);
  const value = {
    model: MODEL, private: true, teamId: canonicalTeamId, leagueId: canonicalLeagueId, season,
    ...derived,
    source: 'api-football',
    note: derived.available
      ? 'Core fixtures/goals/clean-sheet/failed-to-score/penalty/streak fields are the long-stable documented core of this endpoint. biggest.wins/loses are stored as raw provider strings (never parsed), cards-by-minute-band keys are passed through generically (never hardcoded), and formationUsage field names are unverified against a live response -- this repo has no live API-Football key to confirm empirically (issue #837). The first real production read of this endpoint must confirm these before they are trusted for a priced market.'
      : 'The real /teams/statistics response for this team/league/season did not match this module\'s expected shape (missing a usable fixtures.played block) -- degraded honestly rather than fabricating a zero-filled record.',
    fetchedAt: text(input.fetchedAt) || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await writeJson(store, key(canonicalTeamId, canonicalLeagueId, season), value);
  return { ok: true, value };
}

export async function getTeamSeasonStatisticsContext(env, rawTeamId, { leagueId: rawLeagueId, season } = {}) {
  const canonicalTeamId = teamId(rawTeamId); const canonicalLeagueId = leagueId(rawLeagueId); const seasonText = text(season);
  if (!canonicalTeamId || !canonicalLeagueId || !seasonText) return { model: MODEL, available: false, reason: 'TEAM_LEAGUE_SEASON_REQUIRED' };
  const store = memoryStore(env); if (!store) return { model: MODEL, available: false, teamId: canonicalTeamId, leagueId: canonicalLeagueId, season: seasonText, reason: 'TEAM_SEASON_STATISTICS_KV_MISSING' };
  const stored = await readJson(store, key(canonicalTeamId, canonicalLeagueId, seasonText), null);
  if (!stored) return { model: MODEL, available: false, teamId: canonicalTeamId, leagueId: canonicalLeagueId, season: seasonText, reason: 'NOT_YET_BACKFILLED' };
  return stored;
}

export { MODEL, PREFIX, teamId, leagueId, key };
export default { deriveTeamSeasonStatistics, upsertTeamSeasonStatisticsContext, getTeamSeasonStatisticsContext };
