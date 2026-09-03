import { memoryStore } from '../services/memory-service.js';
import { readInternalTeamContext } from './private-football-warehouse.js';
import { getPrivateStadiumContext } from './private-stadium-context.js';

const MODEL = 'private-travel-fatigue-context-v1';
const EARTH_RADIUS_KM = 6371;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
// A bare Number(value) coerces null/undefined/'' to 0 (Number.isFinite-true), which would
// silently turn "no real coordinate" into a fabricated (0,0) point in the Gulf of Guinea --
// same failure mode private-stadium-context.js's own finite() guards against, duplicated here
// for the same reason (small, independently-testable read path).
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }

// Standard great-circle (haversine) distance in real kilometers between two real lat/lon points
// -- pure math, zero API calls, zero estimation. Returns null (never a fabricated distance) if
// either coordinate pair is not fully finite.
export function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const a1 = finite(lat1), o1 = finite(lon1), a2 = finite(lat2), o2 = finite(lon2);
  if (a1 === null || o1 === null || a2 === null || o2 === null) return null;
  const toRad = degrees => (degrees * Math.PI) / 180;
  const dLat = toRad(a2 - a1), dLon = toRad(o2 - o1);
  const sinLat = Math.sin(dLat / 2), sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return round2(EARTH_RADIUS_KM * c);
}

// The away team's own most recent real HOME fixture (venueId + date), read only from
// team-history this warehouse has already ingested for real (private-football-warehouse.js's
// compactFixtureRow already records homeTeamId/venueId/date on every fixture row). Never
// invented: a team with no indexed home fixture carrying a real venueId returns null.
// `beforeMs`, when finite, restricts the search to fixtures strictly before that kickoff -- so a
// lookup for an upcoming/current fixture reflects the team's travel baseline as of THAT match,
// not a later one already indexed for a different reason.
export function mostRecentHomeFixture(teamContext = {}, canonicalTeamId, beforeMs = null) {
  if (!canonicalTeamId) return null;
  const boundMs = finite(beforeMs);
  const candidates = list(teamContext?.history?.items)
    .filter(item => item?.homeTeamId === canonicalTeamId && item?.venueId)
    .map(item => ({ item, kickoffMs: Date.parse(item?.date || '') }))
    .filter(({ kickoffMs }) => boundMs === null || !Number.isFinite(kickoffMs) || kickoffMs < boundMs)
    .sort((a, b) => (b.kickoffMs || 0) - (a.kickoffMs || 0));
  return candidates.length ? candidates[0].item : null;
}

// Real, per-fixture away-team travel context: great-circle distance (km) between the away team's
// own most recent real home venue and this fixture's real venue, computed purely from
// coordinates already resolved by private-venue-altitude-backfill.js and stored in
// private-stadium-context.js -- zero new API calls for either PREMATCH or LIVE. Safe
// degradation, same contract as every other context module here: a team not yet indexed, a home
// venue never played at (real, if rare -- e.g. a team's entire indexed history is road games),
// or a venue whose coordinates have not been resolved yet all return available:false with an
// honest reason, never a guessed distance.
//
// Timezone shift is deliberately NEVER computed here. This codebase's own API-Football fixture
// ingestion always requests `timezone=UTC` (see intelligence-evidence-join.js's own fetch calls
// and private-football-warehouse.js's compactFixtureRow, which stores whatever the provider
// echoes back for that parameter) -- so the real `fixture.timezone` field on every ingested
// fixture is only ever the literal string "UTC", never the venue's real local IANA zone. Reusing
// it as if it were a real per-venue timezone would be a fabricated claim, and estimating one from
// longitude is exactly the guessed-timezone failure src/editorial/kickoff-localization.js already
// documents refusing to make ("venueTimeZone must be a verified IANA identifier ... never
// guesses one from country/city"). Until this codebase ingests a real, verified per-venue IANA
// timezone from somewhere, timezoneShiftHours stays honestly unavailable.
export async function getTravelFatigueContext(env, rawAwayTeamId, rawCurrentVenueId, { beforeMs = null } = {}) {
  const awayTeamIdInput = text(rawAwayTeamId), currentVenueIdInput = text(rawCurrentVenueId);
  if (!awayTeamIdInput) return { model: MODEL, available: false, reason: 'AWAY_TEAM_ID_REQUIRED' };
  if (!currentVenueIdInput) return { model: MODEL, available: false, reason: 'CURRENT_VENUE_ID_REQUIRED' };
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, reason: 'TRAVEL_FATIGUE_CONTEXT_KV_MISSING' };

  const teamContext = await readInternalTeamContext(env, awayTeamIdInput, { season: 'current' });
  const canonicalAwayTeamId = teamContext?.teamId || null;
  const homeFixture = mostRecentHomeFixture(teamContext, canonicalAwayTeamId, beforeMs);
  if (!homeFixture) {
    return { model: MODEL, available: false, awayTeamId: canonicalAwayTeamId, reason: 'AWAY_TEAM_HOME_VENUE_NOT_YET_INDEXED' };
  }

  const [originVenue, destinationVenue] = await Promise.all([
    getPrivateStadiumContext(env, homeFixture.venueId),
    getPrivateStadiumContext(env, currentVenueIdInput)
  ]);
  const originCoords = originVenue?.coordinates || {}, destinationCoords = destinationVenue?.coordinates || {};
  const originResolved = finite(originCoords.lat) !== null && finite(originCoords.lon) !== null;
  const destinationResolved = finite(destinationCoords.lat) !== null && finite(destinationCoords.lon) !== null;
  const timezoneShiftHours = { available: false, reason: 'NO_VERIFIED_VENUE_TIMEZONE_DATA', note: 'This codebase has no real, verified per-venue IANA timezone yet (ingested fixture.timezone is always the literal "UTC" query-parameter echo, not the venue\'s real local zone) -- an offset is never estimated from longitude.' };

  if (!originResolved || !destinationResolved) {
    return {
      model: MODEL, available: false, awayTeamId: canonicalAwayTeamId, reason: 'VENUE_COORDINATES_UNAVAILABLE',
      origin: { venueId: homeFixture.venueId, resolved: originResolved, mostRecentHomeFixtureDate: homeFixture.date || null },
      destination: { venueId: currentVenueIdInput, resolved: destinationResolved },
      timezoneShiftHours
    };
  }

  const distanceKm = haversineDistanceKm(originCoords.lat, originCoords.lon, destinationCoords.lat, destinationCoords.lon);
  return {
    model: MODEL, available: true, awayTeamId: canonicalAwayTeamId,
    origin: { venueId: homeFixture.venueId, name: originVenue.name || null, city: originVenue.city || null, coordinates: originCoords, mostRecentHomeFixtureDate: homeFixture.date || null },
    destination: { venueId: destinationVenue.venueId || currentVenueIdInput, name: destinationVenue.name || null, city: destinationVenue.city || null, coordinates: destinationCoords },
    distanceKm,
    timezoneShiftHours,
    source: 'haversine distance over real ingested venue coordinates (private-stadium-context.js); zero new API calls',
    warning: 'Real great-circle distance between the away team\'s own most recent real home venue and this fixture\'s venue. Does not account for any away fixture the team may have played at a third venue in between (e.g. a continental/cup match), which this method has no way to see without also modeling full recent travel history.'
  };
}

export { MODEL, EARTH_RADIUS_KM };
export default { getTravelFatigueContext, haversineDistanceKm, mostRecentHomeFixture };
