import { memoryStore } from '../services/memory-service.js';
import { readInternalTeamContext } from './private-football-warehouse.js';
import { findPlayerEntryInFixtureDetail, statFromPlayerEntry, canonicalPlayerId, playerKey, fixtureDetailKey } from './private-player-streak-context.js';

const MODEL = 'private-player-card-accumulation-context-v1';
// Bounds how many of the player's team's most-recent real fixtures get scanned for this exact
// player's own ingested per-match card data -- same reasoning as
// private-player-streak-context.js's own MAX_TEAM_FIXTURES_SCANNED (not every team fixture has
// real fixture-detail.players data yet, and not every fixture featured this exact player), just
// a larger bound since a full competition/season easily exceeds the streak window's depth.
const MAX_TEAM_FIXTURES_SCANNED = 200;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
async function readJson(store, key, fallback = null) { if (!store?.get) return fallback; try { const raw = await store.get(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
function canonicalCompetitionId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:league:') ? raw : `api-football:league:${raw}`; }

// IMPORTANT: this module never predicts or asserts a suspension. Different competitions apply
// different, administratively-enforced yellow-card suspension thresholds and carryover rules
// (varies by competition/season, and this codebase has no verified source for those rules), so
// claiming a player "will be suspended" from an accumulated count would be exactly the kind of
// fabricated-certainty claim this codebase's own safety culture forbids. This function only ever
// surfaces the real, counted number of real ingested yellow/red cards -- labeled informational,
// never a prediction -- and leaves any REAL, provider-confirmed suspension to
// api-football-current-team-news.js's own suspensionLike()/`/injuries` detection, which is a
// distinct, stronger (provider-confirmed) signal this module does not duplicate or override.
//
// Real, per-player accumulated-card aggregation -- purely from fixture-player statistics already
// ingested by the (fixed) per-fixture detail lane (fixture-detail.players), joined against the
// player's own team-history (both already exist; zero new API calls, zero new storage/indexing).
// Mirrors private-player-streak-context.js's getPlayerStreakContext exactly in structure and
// honest-degradation contract -- reuses its own canonicalPlayerId/playerKey/fixtureDetailKey/
// findPlayerEntryInFixtureDetail/statFromPlayerEntry rather than re-deriving them, so the two
// modules can never silently disagree about what a "real" per-fixture player card entry looks
// like.
//
// Scoping: `season`/`competitionId` restrict the real matches counted to that exact real
// season/competition (the administratively relevant unit for a suspension threshold). When
// neither is supplied and the player's own indexed roster record does not carry a real
// competitionId/season either, this honestly falls back to scope:'full_indexed_history' (the
// player's entire indexed real match history across every recorded competition/season) rather
// than silently mislabeling a broader count as "this season" when that could not actually be
// verified.
export async function getPlayerCardAccumulationContext(env, rawPlayerId, { competitionId = null, season = null, maxFixturesScanned = MAX_TEAM_FIXTURES_SCANNED } = {}) {
  const canonicalId = canonicalPlayerId(rawPlayerId);
  if (!canonicalId) return { model: MODEL, available: false, reason: 'PLAYER_ID_REQUIRED' };
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, playerId: canonicalId, reason: 'PLAYER_CARD_ACCUMULATION_KV_MISSING' };
  const playerRecord = await readJson(store, playerKey(canonicalId), null);
  if (!playerRecord?.teamId) return { model: MODEL, available: false, playerId: canonicalId, reason: 'PLAYER_NOT_YET_INDEXED' };
  const teamContext = await readInternalTeamContext(env, playerRecord.teamId, { season: playerRecord.season || 'current' });
  const scanLimit = Math.max(1, Math.min(500, Number(maxFixturesScanned) || MAX_TEAM_FIXTURES_SCANNED));

  const resolvedCompetitionId = text(competitionId) ? canonicalCompetitionId(competitionId) : (text(playerRecord.competitionId) ? canonicalCompetitionId(playerRecord.competitionId) : null);
  const resolvedSeason = text(season) || text(playerRecord.season) || null;
  let scope = 'full_indexed_history';
  let fixtures = list(teamContext?.history?.items);
  if (resolvedCompetitionId) { fixtures = fixtures.filter(item => text(item?.competitionId) === resolvedCompetitionId); scope = 'competitionId'; }
  if (resolvedSeason) { fixtures = fixtures.filter(item => text(item?.season) === resolvedSeason); scope = scope === 'competitionId' ? 'competitionId_and_season' : 'season'; }
  fixtures = fixtures.slice().sort((a, b) => (Date.parse(b?.date || '') || 0) - (Date.parse(a?.date || '') || 0)).slice(0, scanLimit);

  if (!fixtures.length) return { model: MODEL, available: false, playerId: canonicalId, playerName: playerRecord.name || null, reason: 'NOT_ENOUGH_DATA', fixturesScanned: 0, matchesWithRealCardData: 0, scope, competitionId: resolvedCompetitionId, season: resolvedSeason };

  let yellowCards = 0, redCards = 0, matchesWithRealCardData = 0;
  for (const fixture of fixtures) {
    const detail = await readJson(store, fixtureDetailKey(fixture.canonicalId), null);
    const entry = findPlayerEntryInFixtureDetail(detail, canonicalId);
    if (!entry) continue;
    const stat = statFromPlayerEntry(entry);
    matchesWithRealCardData += 1;
    yellowCards += Number(stat.yellowCards) || 0;
    redCards += Number(stat.redCards) || 0;
  }
  if (!matchesWithRealCardData) return { model: MODEL, available: false, playerId: canonicalId, playerName: playerRecord.name || null, reason: 'NOT_ENOUGH_DATA', fixturesScanned: fixtures.length, matchesWithRealCardData: 0, scope, competitionId: resolvedCompetitionId, season: resolvedSeason };

  return {
    model: MODEL, available: true, playerId: canonicalId, playerName: playerRecord.name || null, teamId: playerRecord.teamId,
    scope, competitionId: resolvedCompetitionId, season: resolvedSeason,
    fixturesScanned: fixtures.length, matchesWithRealCardData,
    realYellowCardsThisScope: yellowCards, realRedCardsThisScope: redCards,
    informationalOnly: true,
    note: "Informational only, NOT a suspension prediction: this codebase does not know this competition's real suspension threshold or administrative card-carryover rules, and this count is a separate, softer signal from any real, provider-confirmed suspension already surfaced by api-football-current-team-news.js's own /injuries suspensionLike() detection.",
    source: 'real ingested api-football fixture player statistics'
  };
}

export { MODEL, MAX_TEAM_FIXTURES_SCANNED };
export default { getPlayerCardAccumulationContext };
