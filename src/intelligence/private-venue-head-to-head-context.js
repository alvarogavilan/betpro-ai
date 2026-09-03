import { memoryStore } from '../services/memory-service.js';
import { readInternalTeamContext } from './private-football-warehouse.js';

const MODEL = 'private-venue-head-to-head-context-v1';
// Below this many real completed matches for this exact team pair at this exact venue, a
// win/draw/loss record would be noise dressed up as a "struggles/dominates at this stadium"
// signal -- report available:false with an honest sampleSize instead. Deliberately looser than
// private-referee-context.js's MIN_MATCHES_FOR_CONTEXT (3): a specific team pair meeting at one
// specific stadium is a much rarer real event than a referee officiating matches in general, so
// requiring the same depth would make this signal almost never available.
const MIN_MATCHES_FOR_VENUE_CONTEXT = 2;
// private-football-warehouse.js's team-history collection is capped at TEAM_HISTORY_LIMIT (2500)
// per team and is NOT partitioned by season -- reading it already returns everything indexed for
// that team, so no further real API cost is incurred by scanning more of it. This bound stays
// explicit purely so a future change to that warehouse limit doesn't silently make this module
// scan an unbounded in-memory list.
const MAX_MATCHES_SCANNED = 2500;
// How many of the real matching fixtures are echoed back in the response for transparency/audit
// (most-recent first) -- never affects sampleSize or the aggregated record above, which always
// reflects every real match found, not just the ones listed here.
const MAX_MATCHES_RETURNED = 20;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
// Matches private-football-warehouse.js's own canonical id formats exactly
// (api-football:team:<id>, api-football:venue:<id>) so a raw numeric id supplied by a caller
// compares correctly against the already-canonical ids stored on every ingested fixture row.
function canonicalTeamId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:team:') ? raw : `api-football:team:${raw}`; }
function canonicalVenueId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:venue:') ? raw : `api-football:venue:${raw}`; }
function completedItem(item = {}) { return ['FT', 'AET', 'PEN'].includes(text(item?.status).toUpperCase()); }

// A real completed match's outcome from `teamId`'s own perspective -- whichever side of the
// fixture it actually was on historically (home or away), never assumed. Returns null (never a
// fabricated result) for an unfinished match, a match `teamId` was not actually part of, or a
// match with an incomplete real scoreline.
function resultForTeamAtVenue(item = {}, teamId) {
  if (!completedItem(item)) return null;
  const homeId = text(item?.homeTeamId), awayId = text(item?.awayTeamId);
  const isHome = homeId === teamId, isAway = awayId === teamId;
  if (!isHome && !isAway) return null;
  const scored = isHome ? item?.goals?.home : item?.goals?.away;
  const conceded = isHome ? item?.goals?.away : item?.goals?.home;
  if (typeof scored !== 'number' || typeof conceded !== 'number' || !Number.isFinite(scored) || !Number.isFinite(conceded)) return null;
  return { result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D', scored, conceded, venueRole: isHome ? 'home' : 'away', date: item?.date || null, fixtureId: item?.canonicalId || null };
}

function dedupeByFixtureId(items = []) {
  const seen = new Set(), output = [];
  for (const item of list(items)) {
    const id = text(item?.canonicalId);
    if (!id || seen.has(id)) continue;
    seen.add(id); output.push(item);
  }
  return output;
}

// Real, pure-aggregation venue-specific head-to-head: how THIS exact team pair has fared at THIS
// exact stadium, across every real fixture this warehouse has already ingested for either team.
// Distinct from the general head-to-head already computed in intelligence-evidence-join.js's
// summarizeH2h (which spans every venue the two teams have ever met at, home or away, anywhere) --
// this isolates the "this team historically struggles/dominates at this specific ground" signal
// (altitude, crowd, pitch dimensions, travel), which a rivalry-wide H2H record can hide entirely.
//
// Zero new API calls: this only reads private-football-warehouse.js's already-stored team-history
// collections (populated by ingestSeasonFixtures/archiveTargetedTeamHistory, which fan every real
// ingested fixture into BOTH teams' own history -- reading either side reaches the same real
// matches; both are read and merged here purely so a fixture missing from one team's partition,
// e.g. if it were ever independently trimmed at TEAM_HISTORY_LIMIT, is still found via the other).
//
// Safe degradation, same discipline as every other private context module in this codebase:
// missing identifiers, a missing warehouse KV binding, or fewer than
// MIN_MATCHES_FOR_VENUE_CONTEXT real completed matches for this exact pair at this exact venue
// all return available:false with an honest sampleSize and reason -- never a fabricated or
// estimated record.
export async function getVenueHeadToHeadContext(env, { homeTeamId, awayTeamId, venueId, maxFixtures = MAX_MATCHES_SCANNED } = {}) {
  const home = canonicalTeamId(homeTeamId), away = canonicalTeamId(awayTeamId), venue = canonicalVenueId(venueId);
  if (!venue) return { model: MODEL, available: false, reason: 'VENUE_ID_REQUIRED' };
  if (!home) return { model: MODEL, available: false, venueId: venue, reason: 'HOME_TEAM_ID_REQUIRED' };
  if (!away) return { model: MODEL, available: false, venueId: venue, reason: 'AWAY_TEAM_ID_REQUIRED' };
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, venueId: venue, homeTeamId: home, awayTeamId: away, reason: 'VENUE_HEAD_TO_HEAD_CONTEXT_KV_MISSING' };

  const [homeContext, awayContext] = await Promise.all([readInternalTeamContext(env, home), readInternalTeamContext(env, away)]);
  const merged = dedupeByFixtureId([...list(homeContext?.history?.items), ...list(awayContext?.history?.items)]).slice(0, Math.max(1, Math.min(MAX_MATCHES_SCANNED, Number(maxFixtures) || MAX_MATCHES_SCANNED)));
  const atVenueForPair = merged.filter(item => {
    const itemVenue = text(item?.venueId), itemHome = text(item?.homeTeamId), itemAway = text(item?.awayTeamId);
    return itemVenue === venue && ((itemHome === home && itemAway === away) || (itemHome === away && itemAway === home));
  });

  const results = atVenueForPair.map(item => resultForTeamAtVenue(item, home)).filter(Boolean);
  const sampleSize = results.length;
  if (sampleSize < MIN_MATCHES_FOR_VENUE_CONTEXT) {
    return { model: MODEL, available: false, venueId: venue, homeTeamId: home, awayTeamId: away, sampleSize, minimumRequired: MIN_MATCHES_FOR_VENUE_CONTEXT, reason: 'NOT_ENOUGH_VENUE_HISTORY_FOR_THIS_PAIR' };
  }

  const wins = results.filter(item => item.result === 'W').length, draws = results.filter(item => item.result === 'D').length, losses = results.filter(item => item.result === 'L').length;
  const goalsFor = results.reduce((sum, item) => sum + item.scored, 0), goalsAgainst = results.reduce((sum, item) => sum + item.conceded, 0);
  const sortedMatches = [...results].sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''));
  return {
    model: MODEL, available: true, venueId: venue, homeTeamId: home, awayTeamId: away,
    sampleSize, minimumRequired: MIN_MATCHES_FOR_VENUE_CONTEXT,
    // Every count/aggregate below is from homeTeamId's own real perspective in each of these
    // matches (regardless of which side it technically played on historically) -- i.e. "how has
    // the team that will host this fixture fared against this exact opponent at this exact
    // ground", never the opponent's mirrored record.
    perspective: 'homeTeamId',
    record: { wins, draws, losses, goalsFor, goalsAgainst, averageGoalsFor: round2(goalsFor / sampleSize), averageGoalsAgainst: round2(goalsAgainst / sampleSize) },
    matches: sortedMatches.slice(0, MAX_MATCHES_RETURNED),
    source: 'pure aggregation over already-ingested api-football fixtures stored in private-football-warehouse.js team-history; zero new API calls'
  };
}

export { MODEL, MIN_MATCHES_FOR_VENUE_CONTEXT, MAX_MATCHES_SCANNED, MAX_MATCHES_RETURNED };
export default { getVenueHeadToHeadContext };
