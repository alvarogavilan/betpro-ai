import { memoryStore } from '../services/memory-service.js';
import { readInternalTeamContext, readFixtureDetail } from './private-football-warehouse.js';

const MODEL = 'private-team-statistical-tendency-context-v1';
// How many of the team's most-recent real COMPLETED fixtures get scanned for real ingested
// fixture-detail.statistics/events -- same reasoning as every other per-team context module here
// (private-player-streak-context.js's MAX_TEAM_FIXTURES_SCANNED, private-player-card-
// accumulation-context.js's own bound): not every indexed fixture has had its per-fixture detail
// lane (statistics/events) actually reach it yet, so this bounds the real search depth.
const DEFAULT_MAX_FIXTURES = 20;
const MAX_FIXTURES_SCANNED_CAP = 100;
const COMPLETED_STATUSES = new Set(['FT', 'AET', 'PEN']);

// Real API-Football v3 /fixtures/statistics response shape (confirmed by this repo's own
// private-football-warehouse-backfill.test.js mock): each team block carries
// {team:{id,name}, statistics:[{type:'Corner Kicks', value:7}, ...]}. Only these five `type`
// labels are read -- exactly the statistical evidence the priced team_corners/total_corners/
// team_cards/total_cards/team_shots/team_shots_on_target market families in
// src/ingestion/prematch-market-taxonomy.js actually need.
const STAT_TYPE_LABELS = Object.freeze({
  corners: 'Corner Kicks',
  shotsOnTarget: 'Shots on Goal',
  totalShots: 'Total Shots',
  yellowCards: 'Yellow Cards',
  redCards: 'Red Cards'
});

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
// A bare Number(value) coerces null/undefined/'' to 0 (Number.isFinite-true), which would
// silently turn "this team-fixture pair has no real Corner Kicks row at all" into a fabricated
// zero corners -- the exact failure mode already fixed in private-stadium-context.js and
// private-venue-altitude-backfill.js. Guarded the same way here.
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
function canonicalTeamId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:team:') ? raw : `api-football:team:${raw}`; }
function canonicalCompetitionId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:league:') ? raw : `api-football:league:${raw}`; }

// Locates this exact team's own statistics block within a fixture's real ingested
// /fixtures/statistics rows. Never guesses which block belongs to the team when the id doesn't
// match -- returns null (never falls back to "the other" block).
function findTeamStatisticsBlock(statisticsRows, teamCanonicalId) {
  for (const block of list(statisticsRows)) {
    if (canonicalTeamId(block?.team?.id) === teamCanonicalId) return block;
  }
  return null;
}
// Reads one real stat `type` off a team's statistics block. Returns null (never 0) when the
// block itself is missing, or when this exact type was never reported for this match -- API-
// Football coverage varies by competition/season, and a missing row is not a verified zero.
function statValue(block, label) {
  if (!block) return null;
  const entry = list(block.statistics).find(item => text(item?.type).toLowerCase() === label.toLowerCase());
  if (!entry) return null;
  return finite(entry.value);
}
function teamEventsFor(events, teamCanonicalId) {
  return list(events).filter(event => canonicalTeamId(event?.team?.id) === teamCanonicalId);
}
// Fallback-only card tally straight off this team's own real ingested /fixtures/events rows --
// only ever used for a match whose statistics row has neither a real Yellow Cards nor Red Cards
// field at all (see the caller). Mirrors intelligence-evidence-join.js's own refereeCardTally
// exactly (a "Second Yellow Card" detail counts as both a real yellow event and the real red
// that follows it), so the two never silently disagree on what counts as a card.
function cardsFromEvents(events) {
  let yellow = 0, red = 0;
  for (const event of events) {
    const type = text(event?.type).toLowerCase(), detail = text(event?.detail).toLowerCase();
    if (type !== 'card') continue;
    if (detail.includes('yellow')) yellow += 1;
    if (detail.includes('red') || detail.includes('second yellow')) red += 1;
  }
  return { yellow, red };
}
function penaltiesWonFromEvents(events) {
  return events.filter(event => text(event?.detail).toLowerCase().includes('penalty')).length;
}

function createAccumulator() { return { sum: 0, count: 0, home: { sum: 0, count: 0 }, away: { sum: 0, count: 0 } }; }
function addSample(accumulator, value, venue) {
  if (value === null || value === undefined) return;
  accumulator.sum += value; accumulator.count += 1;
  if (venue === 'home') { accumulator.home.sum += value; accumulator.home.count += 1; }
  else if (venue === 'away') { accumulator.away.sum += value; accumulator.away.count += 1; }
}
function finalizeAccumulator(accumulator) {
  return {
    perMatch: accumulator.count ? round2(accumulator.sum / accumulator.count) : null,
    matches: accumulator.count,
    home: { perMatch: accumulator.home.count ? round2(accumulator.home.sum / accumulator.home.count) : null, matches: accumulator.home.count },
    away: { perMatch: accumulator.away.count ? round2(accumulator.away.sum / accumulator.away.count) : null, matches: accumulator.away.count }
  };
}

// Real, per-team set-piece/shot/card tendency profile -- pure aggregation over fixture-detail
// statistics + events this warehouse has already ingested for real via
// private-football-warehouse.js's ingestFixtureStatistics()/ingestFixtureEvents() (or
// ingestRichFixtureRows()), joined against the team's own team-history (both already exist;
// zero new API calls). Closes a real evidence-to-priced-market gap: src/ingestion/
// prematch-market-taxonomy.js already defines and prices team_corners, total_corners,
// team_cards, total_cards, team_shots and team_shots_on_target, but until this module existed no
// team-specific statistical evidence fed any of them anywhere in this codebase (goals were the
// only per-team signal intelligence-evidence-join.js's summarizeForm() produced).
//
// Safe degradation, same contract as every other context module here: a team not yet indexed, or
// one whose indexed fixtures have no real ingested statistics/events yet, returns
// available:false with an honest reason -- never a guessed or padded average. Within an
// available:true result, an individual field (e.g. corners) can still be null on its own if that
// exact stat was never reported for any scanned match -- that is a deliberate, per-field null,
// never a fabricated 0.
//
// Scoping mirrors private-player-card-accumulation-context.js exactly: `competitionId`/`season`
// restrict the real matches counted to that exact real competition/season when supplied; absent
// both, this honestly reports scope:'full_indexed_history' rather than mislabeling a broader
// count as scoped.
export async function getTeamStatisticalTendencyContext(env, rawTeamId, { maxFixtures = DEFAULT_MAX_FIXTURES, competitionId = null, season = null } = {}) {
  const canonicalId = canonicalTeamId(rawTeamId);
  if (!canonicalId) return { model: MODEL, available: false, reason: 'TEAM_ID_REQUIRED' };
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, teamId: canonicalId, reason: 'TEAM_STATISTICAL_TENDENCY_KV_MISSING' };

  const teamContext = await readInternalTeamContext(env, canonicalId, { season: season || 'current' });
  const scanLimit = Math.max(1, Math.min(MAX_FIXTURES_SCANNED_CAP, Number(maxFixtures) || DEFAULT_MAX_FIXTURES));
  const resolvedCompetitionId = text(competitionId) ? canonicalCompetitionId(competitionId) : null;
  const resolvedSeason = text(season) || null;

  let scope = 'full_indexed_history';
  let fixtures = list(teamContext?.history?.items).filter(item => COMPLETED_STATUSES.has(text(item?.status).toUpperCase()));
  if (resolvedCompetitionId) { fixtures = fixtures.filter(item => text(item?.competitionId) === resolvedCompetitionId); scope = 'competitionId'; }
  if (resolvedSeason) { fixtures = fixtures.filter(item => text(item?.season) === resolvedSeason); scope = scope === 'competitionId' ? 'competitionId_and_season' : 'season'; }
  fixtures = fixtures.slice().sort((a, b) => (Date.parse(b?.date || '') || 0) - (Date.parse(a?.date || '') || 0)).slice(0, scanLimit);

  if (!fixtures.length) {
    return { model: MODEL, available: false, teamId: canonicalId, reason: 'NOT_ENOUGH_DATA', fixturesScanned: 0, matchesWithRealStatisticsData: 0, matchesWithRealEventsData: 0, scope, competitionId: resolvedCompetitionId, season: resolvedSeason };
  }

  const corners = createAccumulator(), shotsOnTarget = createAccumulator(), totalShots = createAccumulator();
  const shotsOnTargetAgainst = createAccumulator(), totalShotsAgainst = createAccumulator();
  const yellowCards = createAccumulator(), redCards = createAccumulator(), totalCards = createAccumulator(), penaltiesWon = createAccumulator();
  let matchesWithRealStatisticsData = 0, matchesWithRealEventsData = 0;

  for (const fixture of fixtures) {
    const venue = fixture.homeTeamId === canonicalId ? 'home' : fixture.awayTeamId === canonicalId ? 'away' : null;
    const detail = await readFixtureDetail(env, fixture.canonicalId);
    const statisticsBlock = findTeamStatisticsBlock(detail?.statistics, canonicalId);
    if (statisticsBlock) matchesWithRealStatisticsData += 1;
    // Shots CONCEDED, derived from the opponent's own "shots for" block in this same already-
    // ingested fixture -- zero new API calls. Kept in sync with intelligence-evidence-join.js's
    // CommonJS duplicate of this same aggregation.
    const opponentCanonicalId = venue === 'home' ? fixture.awayTeamId : venue === 'away' ? fixture.homeTeamId : null;
    const opponentStatisticsBlock = opponentCanonicalId ? findTeamStatisticsBlock(detail?.statistics, opponentCanonicalId) : null;

    const cornersValue = statValue(statisticsBlock, STAT_TYPE_LABELS.corners);
    const shotsOnTargetValue = statValue(statisticsBlock, STAT_TYPE_LABELS.shotsOnTarget);
    const totalShotsValue = statValue(statisticsBlock, STAT_TYPE_LABELS.totalShots);
    const shotsOnTargetAgainstValue = statValue(opponentStatisticsBlock, STAT_TYPE_LABELS.shotsOnTarget);
    const totalShotsAgainstValue = statValue(opponentStatisticsBlock, STAT_TYPE_LABELS.totalShots);
    let yellowValue = statValue(statisticsBlock, STAT_TYPE_LABELS.yellowCards);
    let redValue = statValue(statisticsBlock, STAT_TYPE_LABELS.redCards);

    const teamEvents = teamEventsFor(detail?.events, canonicalId);
    if (list(detail?.events).length) matchesWithRealEventsData += 1;
    // Only fall back to counting real events when the statistics row has NEITHER card field at
    // all -- if either field is genuinely present (even as a real 0), the statistics row is
    // trusted as-is rather than being blended with a second real source.
    if (yellowValue === null && redValue === null && teamEvents.length) {
      const fromEvents = cardsFromEvents(teamEvents);
      yellowValue = fromEvents.yellow; redValue = fromEvents.red;
    }
    // Penalties are read only from real /fixtures/events (per this feature's own source scope:
    // "/fixtures/events ... for penalty/card events") -- null unless this team's own events for
    // this match are actually present, never assumed 0 when event coverage for this match/team
    // pair is simply missing.
    const penaltiesValue = teamEvents.length ? penaltiesWonFromEvents(teamEvents) : null;
    // A team total only exists once BOTH yellow and red are individually known for this match --
    // never sums a real number against an assumed 0 for the missing half.
    const cardsTotalValue = (yellowValue !== null && redValue !== null) ? yellowValue + redValue : null;

    addSample(corners, cornersValue, venue);
    addSample(shotsOnTarget, shotsOnTargetValue, venue);
    addSample(totalShots, totalShotsValue, venue);
    addSample(shotsOnTargetAgainst, shotsOnTargetAgainstValue, venue);
    addSample(totalShotsAgainst, totalShotsAgainstValue, venue);
    addSample(yellowCards, yellowValue, venue);
    addSample(redCards, redValue, venue);
    addSample(totalCards, cardsTotalValue, venue);
    addSample(penaltiesWon, penaltiesValue, venue);
  }

  if (!matchesWithRealStatisticsData && !matchesWithRealEventsData) {
    return { model: MODEL, available: false, teamId: canonicalId, reason: 'NOT_ENOUGH_DATA', fixturesScanned: fixtures.length, matchesWithRealStatisticsData: 0, matchesWithRealEventsData: 0, scope, competitionId: resolvedCompetitionId, season: resolvedSeason };
  }

  return {
    model: MODEL, available: true, teamId: canonicalId,
    scope, competitionId: resolvedCompetitionId, season: resolvedSeason,
    fixturesScanned: fixtures.length, matchesWithRealStatisticsData, matchesWithRealEventsData,
    corners: finalizeAccumulator(corners),
    shots: { onTarget: finalizeAccumulator(shotsOnTarget), total: finalizeAccumulator(totalShots), onTargetAgainst: finalizeAccumulator(shotsOnTargetAgainst), totalAgainst: finalizeAccumulator(totalShotsAgainst) },
    cards: { yellow: finalizeAccumulator(yellowCards), red: finalizeAccumulator(redCards), total: finalizeAccumulator(totalCards) },
    penaltiesWon: finalizeAccumulator(penaltiesWon),
    source: 'real ingested api-football fixture statistics and events; zero new API calls',
    note: 'Corners and shots come only from real ingested /fixtures/statistics rows (a team-fixture pair with no such row contributes null, never a fabricated zero). Cards default to the same /fixtures/statistics source and fall back to counting real /fixtures/events card entries only for a match whose statistics row has no card fields at all.'
  };
}

export { MODEL, DEFAULT_MAX_FIXTURES, MAX_FIXTURES_SCANNED_CAP, STAT_TYPE_LABELS, findTeamStatisticsBlock, statValue, cardsFromEvents, penaltiesWonFromEvents };
export default { getTeamStatisticalTendencyContext };
