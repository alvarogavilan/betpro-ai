const { requestApiFootballRows } = require('./api-football-backpressure');
const { resolveApiFootballBaseUrl } = require('../ingestion/api-football-proxy-base-url');
const { summarizeFirstHalfTeamForm } = require('./team-first-half-goal-form');
const DEFAULT_API_BASE = 'https://v3.football.api-sports.io';
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const RECENT_MATCH_LIMIT = 5;
const HISTORICAL_DEPTH_LIMIT = 20;
const H2H_LIMIT = 10;
const MAX_TEAM_CANDIDATES = 5;
const GENERIC_TEAM_TOKENS = new Set(['united','city','town','club','team','football','futbol','athletic','sporting']);
const VERIFIED_TEAM_ALIASES = new Map([
  ['zhejiang', 'zhejiang professional'],
  ['zhejiang fc', 'zhejiang professional'],
  ['hangzhou greentown', 'zhejiang professional'],
  ['zhejiang professional', 'zhejiang professional'],
  ['chongqing tonglianglong', 'chongqing tongliang long'],
  ['chongqing tongliang long', 'chongqing tongliang long'],
  ['dalian yingbo', 'dalian yingbo'],
  ['dalian yingbo fc', 'dalian yingbo'],
  ['dalian zhixing', 'dalian yingbo'],
  ['shandong luneng', 'shandong taishan'],
  ['shandong luneng taishan', 'shandong taishan'],
  ['shandong taishan', 'shandong taishan'],
  ['qingdao hainiu', 'qingdao hainiu'],
  ['qingdao jonoon', 'qingdao hainiu'],
  ['ararat armenia', 'ararat armenia'],
  ['levski', 'levski sofia'],
  ['levski sofia', 'levski sofia'],
  ['drita', 'drita'],
  ['drita gjilan', 'drita'],
  ['kauno zalgiris', 'kauno zalgiris'],
  ['zalgiris kaunas', 'kauno zalgiris'],
  ['psg', 'paris saint germain'],
  ['paris sg', 'paris saint germain'],
  ['man city', 'manchester city'],
  ['man utd', 'manchester united'],
  ['man united', 'manchester united'],
  ['athletic', 'athletic bilbao']
]);
const VERIFIED_TEAM_SEARCH_TERMS = new Map([
  ['zhejiang professional', ['Zhejiang', 'Zhejiang FC', 'Zhejiang Professional', 'Hangzhou Greentown']],
  ['chongqing tongliang long', ['Chongqing Tonglianglong', 'Chongqing Tongliang Long', 'Chongqing Tonglianglong FC']],
  ['dalian yingbo', ['Dalian Yingbo', 'Dalian Yingbo FC', 'Dalian Zhixing']],
  ['shandong taishan', ['Shandong Taishan', 'Shandong Taishan FC', 'Shandong Luneng', 'Shandong Luneng Taishan']],
  ['qingdao hainiu', ['Qingdao Hainiu', 'Qingdao Jonoon']],
  ['ararat armenia', ['Ararat-Armenia', 'Ararat Armenia', 'FC Ararat-Armenia']],
  ['levski sofia', ['Levski Sofia', 'Levski', 'PFC Levski Sofia']],
  ['drita', ['Drita', 'Drita Gjilan', 'FC Drita']],
  ['kauno zalgiris', ['Kauno Zalgiris', 'Kauno Žalgiris', 'FK Kauno Zalgiris', 'FK Kauno Žalgiris']]
]);
function text(value) { return String(value || '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function repairMojibake(value) { const raw = text(value); if (!/[ÃÂÅ]/.test(raw) || typeof TextDecoder !== 'function') return raw; try { const bytes = Uint8Array.from([...raw].map(character => character.charCodeAt(0) & 255)); const repaired = new TextDecoder('utf-8', { fatal: true }).decode(bytes); return repaired || raw; } catch (_) { return raw; } }
function normalizedTeamText(value) { return repairMojibake(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' '); }
function canonicalTeam(value) { const normalized = normalizedTeamText(value); return VERIFIED_TEAM_ALIASES.get(normalized) || normalized; }
function teamTokens(value) { return canonicalTeam(value).split(' ').filter(Boolean); }
function compatibleTeam(left, right) { const a = canonicalTeam(left), b = canonicalTeam(right); if (!a || !b) return false; if (a === b) return true; const aTokens = teamTokens(a), bTokens = teamTokens(b); const smaller = aTokens.length <= bTokens.length ? aTokens : bTokens; const larger = new Set(aTokens.length <= bTokens.length ? bTokens : aTokens); const distinctive = smaller.filter(token => token.length >= 5 && !GENERIC_TEAM_TOKENS.has(token)); return distinctive.length > 0 && smaller.every(token => larger.has(token)); }
function legacyApiBase(env = {}) { const configured = text(env.BETPRO_API_FOOTBALL_URL); if (!configured) return DEFAULT_API_BASE; const url = new URL(configured); const versionMatch = url.pathname.match(/^\/(v\d+)(?:\/|$)/i); if (versionMatch) return `${url.origin}/${versionMatch[1]}`; if (/^v\d+\./i.test(url.hostname)) return url.origin; return `${url.origin}/v3`; }
// 2026-08-09 (issue #837, CEO architectural directive): BETPRO_API_FOOTBALL_PROXY_BASE_URL is the
// one, unified control the CEO configures to route every real API-Football consumer through a
// dedicated fixed egress IP -- it always wins when set; this file's existing BETPRO_API_FOOTBALL_URL
// override keeps working unchanged as a fallback when the new var isn't set.
function apiBase(env = {}) { return resolveApiFootballBaseUrl(env, legacyApiBase(env)); }
function apiKey(env = {}) { const key = text(env.BETPRO_API_FOOTBALL_KEY); if (!key) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_KEY'); return key; }
function endpoint(env, path, params = {}) { const url = new URL(`${apiBase(env)}${path}`); for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value); return url.toString(); }
// lane:'prematch' -- joinIntelligenceEvidence (this module's only export used elsewhere) is
// called exclusively from feed-pipeline.js's enrichWithIntelligence, itself gated to source==='remote'
// (the real PREMATCH production cycle).
async function fetchApiFootball(env, path, params, fetchImpl = fetch) { return requestApiFootballRows({ url:endpoint(env,path,params),headers:{ accept:'application/json','x-apisports-key':apiKey(env) },fetchImpl,lane:'prematch' }); }
function kickoffOf(row = {}) { return Date.parse(row.fixture?.date || row.date || ''); }
function matchingFixture(rows = [], opportunity = {}) { const kickoff = Date.parse(opportunity.kickoff || opportunity.startTime || ''); return rows.find(row => compatibleTeam(row.teams?.home?.name, opportunity.homeTeam || opportunity.home) && compatibleTeam(row.teams?.away?.name, opportunity.awayTeam || opportunity.away) && Number.isFinite(kickoff) && Number.isFinite(kickoffOf(row)) && Math.abs(kickoff - kickoffOf(row)) <= MAX_KICKOFF_SKEW_MS) || null; }
function utcDateWithOffset(date, offsetDays) { return new Date(date.getTime() + offsetDays * 86400000).toISOString().slice(0, 10); }
function dedupeFixtureRows(rows = []) { const seen = new Set(); return list(rows).filter(row => { const key = row.fixture?.id || [row.teams?.home?.id, row.teams?.away?.id, row.fixture?.date].join('|'); if (!key || seen.has(key)) return false; seen.add(key); return true; }); }
async function settledRows(promises = []) { const settled = await Promise.allSettled(promises); const rows = settled.filter(item => item.status === 'fulfilled').flatMap(item => item.value); const errors = settled.filter(item => item.status === 'rejected').map(item => text(item.reason?.message || item.reason)); if (!rows.length && errors.length === settled.length && errors.length) throw new Error(errors[0]); return { rows: dedupeFixtureRows(rows), errors }; }
async function fixtureRowsAroundKickoff(kickoff, env, fetchImpl) { const dates = [-1, 0, 1].map(offset => utcDateWithOffset(kickoff, offset)); return settledRows(dates.map(date => fetchApiFootball(env, '/fixtures', { date, timezone: 'UTC' }, fetchImpl))); }
function teamSearchTerms(teamName) { const canonical = canonicalTeam(teamName); const configured = VERIFIED_TEAM_SEARCH_TERMS.get(canonical) || []; const original = repairMojibake(teamName).replace(/\b(fc|cf|sc|afc)\b/ig, ' ').replace(/\s+/g, ' ').trim(); const seen = new Set(); return [original, canonical, ...configured].filter(value => { const normalized = text(value).toLowerCase(); if (normalized.length < 3 || seen.has(normalized)) return false; seen.add(normalized); return true; }).map(text).slice(0, 4); }
// 2026-08-14 CEO architecture directive: a team-name -> real team-ID resolution (an expensive
// multi-term /teams search) is now single-flighted across EVERY distinct fixture in the same
// real cycle that mentions the same team, via an optional shared teamCache Map keyed by
// canonicalTeam(name) -- callers that don't pass one (existing tests, other call sites) keep the
// exact prior always-fetch behavior. Never changes WHICH team is resolved or how, only whether a
// real request already in flight/completed for that team this cycle is reused.
async function resolveTeamCandidates(teamName, env, fetchImpl, teamCache = null, coalesceStats = null) {
  const cacheKey = teamCache ? canonicalTeam(teamName) : null;
  if (teamCache && teamCache.has(cacheKey)) { if (coalesceStats) coalesceStats.coalesced += 1; return teamCache.get(cacheKey); }
  const promise = (async () => {
    const terms = teamSearchTerms(teamName);
    const settled = await Promise.allSettled(terms.map(search => fetchApiFootball(env, '/teams', { search }, fetchImpl)));
    const rows = settled.filter(item => item.status === 'fulfilled').flatMap(item => item.value);
    const errors = settled.filter(item => item.status === 'rejected').map(item => text(item.reason?.message || item.reason));
    const candidates = []; const seen = new Set();
    for (const row of rows) { const id = Number(row.team?.id || row.id), name = text(row.team?.name || row.name); if (!id || seen.has(id) || !compatibleTeam(name, teamName)) continue; seen.add(id); candidates.push({ id, name }); if (candidates.length >= MAX_TEAM_CANDIDATES) break; }
    return { terms, candidates, errors };
  })();
  if (teamCache) teamCache.set(cacheKey, promise);
  return promise;
}
async function fixtureRowsForTeamCandidates(candidates, kickoff, env, fetchImpl) { const from = utcDateWithOffset(kickoff, -1), to = utcDateWithOffset(kickoff, 1); const ids = list(candidates).map(item => Number(item.id)).filter(Boolean).slice(0, MAX_TEAM_CANDIDATES); if (!ids.length) return { rows: [], errors: [] }; return settledRows(ids.map(team => fetchApiFootball(env, '/fixtures', { team, from, to, timezone: 'UTC' }, fetchImpl))); }
function fixtureDiagnostics(rows = [], opportunity = {}, extra = {}) { const targetKickoff = Date.parse(opportunity.kickoff || opportunity.startTime || ''); const target = { homeTeam: text(opportunity.homeTeam || opportunity.home), awayTeam: text(opportunity.awayTeam || opportunity.away), kickoff: opportunity.kickoff || opportunity.startTime || null }; const candidates = rows.map(row => { const rowKickoff = kickoffOf(row); return { fixtureId: row.fixture?.id || null, homeTeam: text(row.teams?.home?.name), awayTeam: text(row.teams?.away?.name), kickoff: row.fixture?.date || null, kickoffSkewMinutes: Number.isFinite(targetKickoff) && Number.isFinite(rowKickoff) ? round2(Math.abs(targetKickoff - rowKickoff) / 60000) : null, homeCompatible: compatibleTeam(row.teams?.home?.name, target.homeTeam), awayCompatible: compatibleTeam(row.teams?.away?.name, target.awayTeam) }; }).sort((a,b) => (a.kickoffSkewMinutes ?? Number.MAX_SAFE_INTEGER) - (b.kickoffSkewMinutes ?? Number.MAX_SAFE_INTEGER)).slice(0, 5); return { target, rowsReceived: rows.length, nearestCandidates: candidates, ...extra }; }
async function resolveFixture(opportunity, env, fetchImpl = fetch, teamCache = null, coalesceStats = null) { const kickoff = new Date(opportunity.kickoff || opportunity.startTime); if (!Number.isFinite(kickoff.getTime())) throw new Error('intelligence_fixture_kickoff_missing'); const daily = await fixtureRowsAroundKickoff(kickoff, env, fetchImpl); let fixture = matchingFixture(daily.rows, opportunity); if (fixture) return { fixture, resolution: { method: 'date_window', dailyErrors: daily.errors } }; const [homeSearch, awaySearch] = await Promise.all([resolveTeamCandidates(opportunity.homeTeam || opportunity.home, env, fetchImpl, teamCache, coalesceStats), resolveTeamCandidates(opportunity.awayTeam || opportunity.away, env, fetchImpl, teamCache, coalesceStats)]); const [homeFixtures, awayFixtures] = await Promise.all([fixtureRowsForTeamCandidates(homeSearch.candidates, kickoff, env, fetchImpl), fixtureRowsForTeamCandidates(awaySearch.candidates, kickoff, env, fetchImpl)]); const targetedRows = dedupeFixtureRows([...homeFixtures.rows, ...awayFixtures.rows]); fixture = matchingFixture(targetedRows, opportunity); if (fixture) return { fixture, resolution: { method: 'team_window', dailyErrors: daily.errors, homeTeamCandidates: homeSearch.candidates, awayTeamCandidates: awaySearch.candidates, teamSearchErrors: [...homeSearch.errors, ...awaySearch.errors], teamFixtureErrors: [...homeFixtures.errors, ...awayFixtures.errors] } }; const error = new Error('api_football_fixture_match_not_found'); error.diagnostics = fixtureDiagnostics(dedupeFixtureRows([...daily.rows, ...targetedRows]), opportunity, { resolutionMethodsTried: ['date_window', 'team_window'], homeSearchTerms: homeSearch.terms, awaySearchTerms: awaySearch.terms, homeTeamCandidates: homeSearch.candidates, awayTeamCandidates: awaySearch.candidates, providerErrors: [...daily.errors, ...homeSearch.errors, ...awaySearch.errors, ...homeFixtures.errors, ...awayFixtures.errors].slice(0, 10) }); throw error; }
function completed(row = {}) { return ['FT', 'AET', 'PEN'].includes(text(row.fixture?.status?.short).toUpperCase()); }
function resultForTeam(row = {}, teamId) { if (!completed(row)) return null; const homeId = Number(row.teams?.home?.id), awayId = Number(row.teams?.away?.id), homeGoals = finite(row.goals?.home), awayGoals = finite(row.goals?.away); if (homeGoals === null || awayGoals === null) return null; const isHome = Number(teamId) === homeId, isAway = Number(teamId) === awayId; if (!isHome && !isAway) return null; const scored = isHome ? homeGoals : awayGoals, conceded = isHome ? awayGoals : homeGoals; return { result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D', scored, conceded, venue: isHome ? 'home' : 'away', leagueId: finite(row.league?.id), leagueCountry: text(row.league?.country) || null }; }
function completedRows(rows = []) { return dedupeFixtureRows(rows).filter(completed).sort((a, b) => kickoffOf(b) - kickoffOf(a)); }
async function recentRowsForTeam(teamId, fixture, env, fetchImpl = fetch) {
  const attempts = [];
  const run = async params => { try { const rows = await fetchApiFootball(env, '/fixtures', params, fetchImpl); attempts.push({ params, rows: rows.length, completedRows: completedRows(rows).length, error: null }); return rows; } catch (error) { attempts.push({ params, rows: 0, completedRows: 0, error: text(error?.message || error) }); return []; } };
  // Requesting last:HISTORICAL_DEPTH_LIMIT costs the same single API call as requesting
  // last:RECENT_MATCH_LIMIT would -- it only changes how many fixtures that one call returns --
  // so this gives summarizeForm real 5/10/20-match bands at no extra request cost.
  let rows = completedRows(await run({ team: teamId, last: HISTORICAL_DEPTH_LIMIT, status: 'FT' }));
  if (!rows.length) rows = completedRows(await run({ team: teamId, last: HISTORICAL_DEPTH_LIMIT }));
  const kickoff = new Date(fixture?.fixture?.date || Date.now());
  if (!rows.length && Number.isFinite(kickoff.getTime())) {
    const from = utcDateWithOffset(kickoff, -370);
    const to = utcDateWithOffset(kickoff, -1);
    rows = completedRows(await run({ team: teamId, from, to, status: 'FT', timezone: 'UTC' }));
  }
  if (!rows.length && Number.isFinite(kickoff.getTime())) {
    const from = utcDateWithOffset(kickoff, -370);
    const to = utcDateWithOffset(kickoff, -1);
    rows = completedRows(await run({ team: teamId, from, to, timezone: 'UTC' }));
  }
  const season = finite(fixture?.league?.season);
  if (!rows.length && season !== null) rows = completedRows(await run({ team: teamId, season, status: 'FT', timezone: 'UTC' }));
  if (!rows.length && season !== null) rows = completedRows(await run({ team: teamId, season, timezone: 'UTC' }));
  if (!rows.length && season !== null && season > 1900) rows = completedRows(await run({ team: teamId, season: season - 1, status: 'FT', timezone: 'UTC' }));
  if (!rows.length && season !== null && season > 1900) rows = completedRows(await run({ team: teamId, season: season - 1, timezone: 'UTC' }));
  if (!rows.length && Number.isFinite(kickoff.getTime())) {
    const from = utcDateWithOffset(kickoff, -740);
    const to = utcDateWithOffset(kickoff, -1);
    rows = completedRows(await run({ team: teamId, from, to, status: 'FT', timezone: 'UTC' }));
  }
  if (!rows.length && Number.isFinite(kickoff.getTime())) {
    const from = utcDateWithOffset(kickoff, -740);
    const to = utcDateWithOffset(kickoff, -1);
    rows = completedRows(await run({ team: teamId, from, to, timezone: 'UTC' }));
  }
  return { rows: rows.slice(0, HISTORICAL_DEPTH_LIMIT), attempts };
}
// OBJETIVO 2 (2026-08-03): "cinco partidos recientes no son suficientes si existen más datos
// disponibles" -- the current season, in full, is real additional evidence the last-20 window
// can silently truncate for a team already 25-30 games into its campaign. One additional real
// call (never fabricated, never padded when the season has just started) fetched in parallel
// with the existing recentRowsForTeam calls, so latency stays a single round-trip. Returns []
// when the fixture carries no season (e.g. a hand-built test fixture), never a guessed value.
async function seasonRowsForTeam(teamId, fixture, env, fetchImpl = fetch) {
  const season = finite(fixture?.league?.season);
  if (season === null) return { rows: [], attempts: [] };
  const attempts = [];
  const run = async params => { try { const rows = await fetchApiFootball(env, '/fixtures', params, fetchImpl); attempts.push({ params, rows: rows.length, completedRows: completedRows(rows).length, error: null }); return rows; } catch (error) { attempts.push({ params, rows: 0, completedRows: 0, error: text(error?.message || error) }); return []; } };
  const rows = completedRows(await run({ team: teamId, season, status: 'FT', timezone: 'UTC' }));
  return { rows, attempts };
}
function aggregateResults(results = []) { const wins = results.filter(item => item.result === 'W').length, draws = results.filter(item => item.result === 'D').length, losses = results.filter(item => item.result === 'L').length; const goalsFor = results.reduce((sum, item) => sum + item.scored, 0), goalsAgainst = results.reduce((sum, item) => sum + item.conceded, 0); return { matches: results.length, wins, draws, losses, goalsFor, goalsAgainst, averageGoalsFor: results.length ? round2(goalsFor / results.length) : null, averageGoalsAgainst: results.length ? round2(goalsAgainst / results.length) : null }; }
const RECENCY_DECAY = 0.90;
const OFF_VENUE_WEIGHT_MULTIPLIER = 0.6;
const SAME_COMPETITION_WEIGHT_MULTIPLIER = 1.0;
const SAME_COUNTRY_COMPETITION_WEIGHT_MULTIPLIER = 0.85;
const DIFFERENT_COMPETITION_WEIGHT_MULTIPLIER = 0.7;
// Competition relevance (OBJETIVO 2, 2026-08-03): a fetched match played in the SAME
// competition as the fixture being evaluated is a more representative signal than one from a
// different cup/qualifier, and a different competition in the SAME country is more
// representative than an unrelated foreign/continental one. Uses only league.id/league.country
// already present on every fixture row API-Football returns -- never a separate lookup, never
// inferred beyond what the provider itself reports.
function competitionWeight(item, targetLeagueId, targetLeagueCountry) {
  if (!targetLeagueId) return 1;
  if (item.leagueId !== null && item.leagueId === targetLeagueId) return SAME_COMPETITION_WEIGHT_MULTIPLIER;
  if (item.leagueCountry && targetLeagueCountry && item.leagueCountry === targetLeagueCountry) return SAME_COUNTRY_COMPETITION_WEIGHT_MULTIPLIER;
  return DIFFERENT_COMPETITION_WEIGHT_MULTIPLIER;
}
// Blends recency (most-recent match first, since completedRows() already sorts that way) with
// venue relevance (a team's own home matches count more toward its home-form estimate than its
// away matches, and vice versa) and competition relevance into a single weighted average --
// rather than truncating to a fixed N or averaging every match equally regardless of age, venue
// or competition. effectiveSampleSize is Kish's effective-N for a weighted sample
// (sum(w)^2 / sum(w^2)): it shrinks toward the true match count when weights are uneven, so a
// thin or stale sample is never reported as if it carried the same statistical weight as 20
// fresh, venue-matched, same-competition fixtures. targetCompetition is optional and defaults to
// neutral (weight 1 for every match) so existing callers that don't supply it are unaffected.
function weightedFormProfile(results = [], relevantVenue, targetCompetition = {}) {
  const targetLeagueId = targetCompetition.leagueId ?? null, targetLeagueCountry = targetCompetition.leagueCountry ?? null;
  const weightSummary = { recencyDecay: RECENCY_DECAY, offVenueMultiplier: OFF_VENUE_WEIGHT_MULTIPLIER, sameCompetitionMultiplier: SAME_COMPETITION_WEIGHT_MULTIPLIER, sameCountryCompetitionMultiplier: SAME_COUNTRY_COMPETITION_WEIGHT_MULTIPLIER, differentCompetitionMultiplier: DIFFERENT_COMPETITION_WEIGHT_MULTIPLIER };
  if (!results.length) return { matchesConsidered: 0, effectiveSampleSize: 0, averageGoalsFor: null, averageGoalsAgainst: null, weights: weightSummary };
  let weightSum = 0, weightSumSq = 0, goalsForSum = 0, goalsAgainstSum = 0;
  results.forEach((item, index) => {
    const recencyWeight = RECENCY_DECAY ** index;
    const venueWeight = item.venue === relevantVenue ? 1 : OFF_VENUE_WEIGHT_MULTIPLIER;
    const compWeight = competitionWeight(item, targetLeagueId, targetLeagueCountry);
    const weight = recencyWeight * venueWeight * compWeight;
    weightSum += weight; weightSumSq += weight * weight;
    goalsForSum += weight * item.scored; goalsAgainstSum += weight * item.conceded;
  });
  return {
    matchesConsidered: results.length,
    effectiveSampleSize: weightSum > 0 ? round2((weightSum * weightSum) / weightSumSq) : 0,
    averageGoalsFor: weightSum > 0 ? round2(goalsForSum / weightSum) : null,
    averageGoalsAgainst: weightSum > 0 ? round2(goalsAgainstSum / weightSum) : null,
    weights: weightSummary
  };
}
// Hierarchical bands (5/10/20/season) are computed from the same already-fetched rows -- the
// 5/10/20 bands cost no extra API call; the `season` band (OBJETIVO 2, 2026-08-03) merges in one
// additional real fetch (seasonRowsForTeam) covering every completed fixture of the team's
// current season, so "temporada actual" is never capped at the fixed 20-match window when more
// real evidence actually exists. venueSplit isolates matches actually played at the relevant
// venue (home team's home matches, away team's away matches) from whatever depth is available;
// it is never padded or estimated when the sample is thin, it just reports the real, possibly
// small, matches count for that split. `weighted` blends all of that (recency + venue +
// competition relevance) into the single profile deriveLambdas() actually consumes for the
// sporting probability calculation.
function summarizeForm(rows = [], teamId, relevantVenue = 'home', options = {}) {
  const seasonRows = list(options.seasonRows);
  const targetCompetition = { leagueId: options.leagueId ?? null, leagueCountry: options.leagueCountry ?? null };
  const all = rows.map(row => resultForTeam(row, teamId)).filter(Boolean);
  const top = aggregateResults(all.slice(0, RECENT_MATCH_LIMIT));
  const seasonMergedRows = seasonRows.length ? dedupeFixtureRows([...rows, ...seasonRows]) : rows;
  const seasonAll = seasonRows.length ? seasonMergedRows.map(row => resultForTeam(row, teamId)).filter(Boolean) : all;
  const bands = { last5: top, last10: aggregateResults(all.slice(0, 10)), last20: aggregateResults(all.slice(0, 20)), season: aggregateResults(seasonAll) };
  const venueSplit = { home: aggregateResults(all.filter(item => item.venue === 'home')), away: aggregateResults(all.filter(item => item.venue === 'away')) };
  const weighted = weightedFormProfile(all, relevantVenue, targetCompetition);
  // 2026-09-05 (CTO P0): "Over 0.5 goles 1a parte" -- summarizeFirstHalfTeamForm (PR #1355) reads
  // the real score.halftime rows already fetched here for full-match form, zero new API calls.
  // Attached alongside the existing fields so sporting-probability-model.js's deriveFirstHalfLambdas
  // can use it; every other reader of summarizeForm's return value is unaffected by this addition.
  const firstHalf = summarizeFirstHalfTeamForm(rows, teamId, relevantVenue);
  return { ...top, bands, venueSplit, weighted, firstHalf, sampleSizeAvailable: all.length, seasonSampleSizeAvailable: seasonAll.length };
}
// OBJETIVO 3 (2026-08-03): "calendario ... que cambie la probabilidad" -- rest days since each
// team's last real completed match, computed ONLY from fixture dates already fetched for the
// 5/10/20/season bands (no new API call). Only ever counts a match strictly before this
// fixture's kickoff; if no prior completed match exists in the fetched window, the value stays
// null rather than guessed. Feeds the human-reviewed thesis/risks text, never the probability
// model itself (that would require a validated methodology this evidence does not establish).
function restDaysContext(fixture, homeRows = [], awayRows = [], homeId, awayId) {
  const kickoffMs = kickoffOf(fixture);
  function restFor(rows, teamId) {
    const previous = list(rows)
      .filter(row => resultForTeam(row, teamId))
      .map(row => ({ row, kickoff: kickoffOf(row) }))
      .filter(item => Number.isFinite(item.kickoff) && Number.isFinite(kickoffMs) && item.kickoff < kickoffMs)
      .sort((a, b) => b.kickoff - a.kickoff)[0];
    if (!previous) return { restDays: null, lastMatchDate: null };
    return { restDays: round2((kickoffMs - previous.kickoff) / 86400000), lastMatchDate: previous.row.fixture?.date || null };
  }
  const home = restFor(homeRows, homeId), away = restFor(awayRows, awayId);
  return {
    homeRestDays: home.restDays,
    awayRestDays: away.restDays,
    homeLastMatchDate: home.lastMatchDate,
    awayLastMatchDate: away.lastMatchDate,
    restDaysDeltaAbs: home.restDays !== null && away.restDays !== null ? round2(Math.abs(home.restDays - away.restDays)) : null
  };
}
const CONGESTION_WINDOW_DAYS = 14;
const CONGESTION_RISK_MATCH_COUNT = 3;
// "Carga de calendario" (2026-08-03): a real fixture-congestion signal distinct from rest-days
// -- how MANY matches (not just how recently) each team played in the CONGESTION_WINDOW_DAYS
// before this kickoff, computed only from fixture dates already fetched for the 5/10/20/season
// bands (no new API call). A team can rest 2 full days after a 3-matches-in-9-days stretch and
// still be run into the ground -- rest-days-since-last-match alone cannot see that. Only counts
// matches strictly before this fixture's kickoff; never estimated.
function calendarCongestionContext(fixture, homeRows = [], awayRows = [], homeId, awayId, windowDays = CONGESTION_WINDOW_DAYS) {
  const kickoffMs = kickoffOf(fixture);
  function countFor(rows, teamId) {
    if (!Number.isFinite(kickoffMs)) return null;
    return list(rows)
      .filter(row => resultForTeam(row, teamId))
      .map(row => kickoffOf(row))
      .filter(rowKickoff => Number.isFinite(rowKickoff) && rowKickoff < kickoffMs && (kickoffMs - rowKickoff) <= windowDays * 86400000)
      .length;
  }
  const homeMatches = countFor(homeRows, homeId), awayMatches = countFor(awayRows, awayId);
  return { windowDays, homeMatches, awayMatches };
}
function summarizeH2h(rows = [], homeId, awayId) { const valid = rows.filter(completed).map(row => ({ row, homeGoals: finite(row.goals?.home), awayGoals: finite(row.goals?.away) })).filter(item => item.homeGoals !== null && item.awayGoals !== null).slice(0, H2H_LIMIT); let homeWins = 0, draws = 0, awayWins = 0, goals = 0; for (const item of valid) { goals += item.homeGoals + item.awayGoals; const winnerId = item.homeGoals > item.awayGoals ? Number(item.row.teams?.home?.id) : item.awayGoals > item.homeGoals ? Number(item.row.teams?.away?.id) : null; if (winnerId === Number(homeId)) homeWins++; else if (winnerId === Number(awayId)) awayWins++; else draws++; } return { matches: valid.length, homeTeamWins: homeWins, draws, awayTeamWins: awayWins, averageTotalGoals: valid.length ? round2(goals / valid.length) : null }; }
// OBJETIVO 4 (2026-08-03): discardedMarketConsensus (attached upstream in
// odds-api-io-bet365-adapter.js when a real alternative governed market also reached genuine
// 3-bookmaker/Bet365 consensus on the same fixture) is surfaced here as discardedMarkets, so it
// reaches the human-reviewed dossier via the same evidence.market path already tested for
// marketAnalysis(). Every number in it comes from real observed bookmaker odds -- never a
// fabricated probability -- and the selected market's own modelProbability/edge above is left
// untouched.
function marketAnalysis(opportunity = {}) { const quotes = list(opportunity.availableOdds).filter(item => finite(item.decimalOdd) !== null && Number(item.decimalOdd) > 1); const bet365 = quotes.find(item => normalizedTeamText(item.bookmaker) === 'bet365') || opportunity.bet365Reference || null; const prices = quotes.map(item => Number(item.decimalOdd)); return { source: 'observable_market_consensus_and_bet365', market: text(opportunity.market), selection: text(opportunity.selection), consensusProbabilityPct: finite(opportunity.modelProbabilityPct), fairOdd: finite(opportunity.fairOdd), expectedValuePct: finite(opportunity.expectedValue), expectedEdgePct: finite(opportunity.expectedEdge), bookmakerCount: new Set(quotes.map(item => text(item.bookmaker)).filter(Boolean)).size, bestAvailableOdd: prices.length ? Math.max(...prices) : null, lowestAvailableOdd: prices.length ? Math.min(...prices) : null, bet365Reference: bet365 ? { bookmaker: 'Bet365', decimalOdd: finite(bet365.decimalOdd), quoteTimestamp: bet365.quoteTimestamp || bet365.timestamp || null } : null, consensusTrace: opportunity.consensusTrace || null, discardedMarkets: list(opportunity.discardedMarketConsensus).slice(0, 8) }; }
// homeForm.matches/awayForm.matches stay last-5-based for backward compatibility (see
// summarizeForm), so the thesis must read the real fetched depth from sampleSizeAvailable --
// otherwise the text keeps saying "5 partidos" even when 20 were actually downloaded and used.
// restContext is optional (older callers / hand-built fixtures without it stay unaffected); the
// rest-days clause is only appended when BOTH teams' rest is actually known, and only ever
// states the real computed day counts, never an estimate.
// confirmedAbsences/standingsContext are optional and only ever append a clause when there is
// something real to report (a non-empty, provider-confirmed absence list, or a real standings
// row for at least one team) -- never a fabricated "sin bajas" or motivación claim.
// Real, per-team corners/shots/cards tendency clause -- only ever appended for a side whose
// getTeamStatisticalTendencyContext-shaped result is available:true AND actually carries at
// least one non-null real per-match figure; a side with no real ingested statistics/events yet
// contributes nothing to the sentence, never a fabricated "0 córners de media".
function statisticalTendencyClause(statisticalTendencyContext) {
  const describe = (label, context) => {
    if (!context?.available) return null;
    const parts = [];
    if (Number.isFinite(context.corners?.perMatch)) parts.push(`${context.corners.perMatch} córners/partido`);
    if (Number.isFinite(context.shots?.total?.perMatch)) parts.push(`${context.shots.total.perMatch} tiros/partido`);
    if (Number.isFinite(context.cards?.total?.perMatch)) parts.push(`${context.cards.total.perMatch} tarjetas/partido`);
    if (!parts.length) return null;
    return `${label} ${parts.join(', ')} (real, sobre ${context.fixturesScanned} partidos indexados)`;
  };
  const clauses = [describe('el local promedia', statisticalTendencyContext?.home), describe('el visitante promedia', statisticalTendencyContext?.away)].filter(Boolean);
  return clauses.length ? ` Tendencia estadística real de córners/tiros/tarjetas: ${clauses.join('; ')}.` : '';
}
function buildThesis(opportunity, homeForm, awayForm, h2h, restContext = null, confirmedAbsences = null, standingsContext = null, venueHeadToHeadContext = null, statisticalTendencyContext = null) {
  const homeDepth = homeForm.sampleSizeAvailable ?? homeForm.matches, awayDepth = awayForm.sampleSizeAvailable ?? awayForm.matches;
  let thesis = `${text(opportunity.homeTeam || opportunity.home)} vs ${text(opportunity.awayTeam || opportunity.away)}: la selección ${text(opportunity.selection)} en ${text(opportunity.market)} se evalúa con ${homeDepth} partidos recientes reales del local (forma inmediata sobre los últimos ${homeForm.bands?.last5?.matches ?? homeForm.matches}), ${awayDepth} del visitante (últimos ${awayForm.bands?.last5?.matches ?? awayForm.matches}), ${h2h.matches} enfrentamientos directos y el consenso observable de mercado, con la cuota Bet365 verificada para esta selección exacta.`;
  if (restContext?.homeRestDays !== null && restContext?.homeRestDays !== undefined && restContext?.awayRestDays !== null && restContext?.awayRestDays !== undefined) thesis += ` El local llega con ${restContext.homeRestDays} días de descanso desde su último partido verificado y el visitante con ${restContext.awayRestDays}.`;
  if (confirmedAbsences?.verified === true && ((confirmedAbsences.homeAbsences?.length || 0) + (confirmedAbsences.awayAbsences?.length || 0) > 0)) {
    const nameList = list => list.map(item => item.reason ? `${item.name} (${item.reason})` : item.name).join(', ');
    const parts = [];
    if (confirmedAbsences.homeAbsences?.length) parts.push(`local: ${nameList(confirmedAbsences.homeAbsences)}`);
    if (confirmedAbsences.awayAbsences?.length) parts.push(`visitante: ${nameList(confirmedAbsences.awayAbsences)}`);
    thesis += ` Bajas confirmadas por API-Football para este partido -- ${parts.join('; ')}.`;
  }
  if (standingsContext?.homeStanding || standingsContext?.awayStanding) {
    const describe = (label, standing) => standing ? `${label} ocupa la posición ${standing.rank} con ${standing.points} puntos${standing.description ? ` (${standing.description})` : ''}` : null;
    const clauses = [describe('el local', standingsContext.homeStanding), describe('el visitante', standingsContext.awayStanding)].filter(Boolean);
    if (clauses.length) thesis += ` Contexto de clasificación real: ${clauses.join('; ')}.`;
  }
  // Venue-specific head-to-head (distinct from the general h2h.matches counted above, which spans
  // every venue): only ever appended when a real, sufficiently-sampled record for this exact pair
  // at this exact stadium exists -- see private-venue-head-to-head-context.js.
  if (venueHeadToHeadContext?.available === true) {
    const record = venueHeadToHeadContext.record || {};
    thesis += ` En este estadio exacto, el local acumula ${record.wins}V-${record.draws}E-${record.losses}D en ${venueHeadToHeadContext.sampleSize} partidos reales frente a este rival (goles ${record.goalsFor}-${record.goalsAgainst}).`;
  }
  thesis += statisticalTendencyClause(statisticalTendencyContext);
  return thesis;
}
function buildRisks(homeForm, awayForm, h2h, market, restContext = null, congestionContext = null, venueHeadToHeadContext = null, statisticalTendencyContext = null) { const risks = []; const homeDepth = homeForm.sampleSizeAvailable ?? homeForm.matches, awayDepth = awayForm.sampleSizeAvailable ?? awayForm.matches; if (homeDepth < RECENT_MATCH_LIMIT || awayDepth < RECENT_MATCH_LIMIT) risks.push('La muestra reciente disponible en API-Football es inferior a cinco partidos para al menos uno de los equipos.'); else if (homeDepth < 10 || awayDepth < 10) risks.push('La muestra reciente disponible en API-Football es inferior a diez partidos para al menos uno de los equipos, por lo que la base de 10/20 partidos queda limitada.'); if (h2h.matches < 3) risks.push('El historial directo disponible en API-Football contiene menos de tres enfrentamientos finalizados.'); if (market.bookmakerCount < 3) risks.push('La profundidad observable de mercado es inferior a tres casas, lo que reduce la robustez del consenso.'); if (!market.bet365Reference?.quoteTimestamp) risks.push('La referencia Bet365 no contiene una marca temporal utilizable en el dossier.');
  // A real, verifiable calendar/fatigue factor: a materially uneven rest gap (>=3 days) between
  // the two teams is disclosed as a risk, never folded into the probability itself.
  if (Number.isFinite(restContext?.restDaysDeltaAbs) && restContext.restDaysDeltaAbs >= 3) { const rested = restContext.homeRestDays > restContext.awayRestDays ? 'local' : 'visitante', tired = rested === 'local' ? 'visitante' : 'local'; risks.push(`El equipo ${tired} llega con ${restDaysFor(restContext, tired)} días de descanso frente a los ${restDaysFor(restContext, rested)} del ${rested}, una diferencia de calendario verificable que puede afectar el rendimiento físico.`); }
  // "Carga de calendario": distinct from rest days -- a team that played CONGESTION_RISK_MATCH_COUNT
  // or more real matches inside the congestion window is flagged regardless of how many days of
  // rest it happens to have before this exact kickoff.
  for (const [side, matches] of [['local', congestionContext?.homeMatches], ['visitante', congestionContext?.awayMatches]]) { if (Number.isFinite(matches) && matches >= CONGESTION_RISK_MATCH_COUNT) risks.push(`El equipo ${side} disputó ${matches} partidos reales en los últimos ${congestionContext.windowDays} días, una carga de calendario verificable que puede afectar la frescura física.`); }
  // A genuinely small venue-specific sample (available, but thin) is disclosed as a risk -- the
  // record itself is still real and reported in the thesis, but a reader should know it rests on
  // very few real matches at this exact ground.
  if (venueHeadToHeadContext?.available === true && venueHeadToHeadContext.sampleSize < 3) { risks.push(`El historial directo específico en este estadio se basa en solo ${venueHeadToHeadContext.sampleSize} partido(s) reales entre estos equipos, una muestra limitada.`); }
  // Real corners/shots/cards evidence is only as reliable as how many indexed matches actually
  // carried real /fixtures/statistics or /fixtures/events data -- a thin sample on either side is
  // disclosed the same way the goals-based recent-form sample is above, never silently trusted.
  const statisticalTendencySamples = [statisticalTendencyContext?.home, statisticalTendencyContext?.away].filter(context => context?.available).map(context => context.matchesWithRealStatisticsData);
  if (statisticalTendencySamples.length && Math.min(...statisticalTendencySamples) < 3) risks.push('La muestra real de estadísticas de córners/tiros/tarjetas indexada es inferior a tres partidos para al menos uno de los equipos.');
  if (!risks.length) risks.push('La forma reciente y el historial directo pueden no reflejar cambios de alineación, lesiones tardías o decisiones tácticas próximas al inicio.'); return risks; }
function restDaysFor(restContext, side) { return side === 'local' ? restContext.homeRestDays : restContext.awayRestDays; }
// Only ever reflects what the provider's own round text literally says (e.g. "2nd Leg",
// "Round of 16 - 2nd Leg", "Vuelta"). Never infers a leg/aggregate from anything else -- if
// the provider's round text doesn't say it, isSecondLeg stays false rather than guessed.
function knockoutStageContext(league) { const round = text(league?.round); const isSecondLeg = /\b(2nd|second)\s*-?\s*leg\b|\bvuelta\b|\breturn\s*leg\b/i.test(round); const isFirstLeg = !isSecondLeg && (/\b(1st|first)\s*-?\s*leg\b|\bida\b/i.test(round)); return { round: round || null, isFirstLeg, isSecondLeg, isTwoLeggedTie: isFirstLeg || isSecondLeg }; }
// First-leg/aggregate context is ONLY ever derived from an actual completed match already
// present in the fetched H2H rows -- same competition (league.name), strictly before this
// fixture's kickoff, within a plausible tie window. If no such row exists, verified stays
// false and a reason is reported; the caller must render "no pudo verificarse" rather than
// inventing a tie narrative. The away-goals rule is deliberately NOT applied to the aggregate
// (it varies by competition/season and is not itself verified here) -- only the raw scoreline
// and arithmetic aggregate are reported.
const FIRST_LEG_WINDOW_MS = 75 * 24 * 3600 * 1000;
function deriveFirstLegContext(headToHeadRows, fixture, knockoutStage, homeId, awayId) {
  if (!knockoutStage?.isTwoLeggedTie) return null;
  if (!knockoutStage.isSecondLeg) return { verified: false, reason: 'CURRENT_FIXTURE_IS_FIRST_LEG' };
  const kickoffMs = Date.parse(fixture.fixture?.date || '');
  const currentLeague = text(fixture.league?.name);
  const candidates = list(headToHeadRows).filter(completed)
    .filter(row => text(row.league?.name) === currentLeague && currentLeague)
    .map(row => ({ row, rowKickoffMs: Date.parse(row.fixture?.date || '') }))
    .filter(item => Number.isFinite(item.rowKickoffMs) && Number.isFinite(kickoffMs) && item.rowKickoffMs < kickoffMs && (kickoffMs - item.rowKickoffMs) <= FIRST_LEG_WINDOW_MS)
    .sort((a, b) => b.rowKickoffMs - a.rowKickoffMs);
  const nearest = candidates[0];
  if (!nearest) return { verified: false, reason: 'FIRST_LEG_NOT_FOUND_IN_AVAILABLE_H2H' };
  const row = nearest.row, rowHomeId = Number(row.teams?.home?.id), rowAwayId = Number(row.teams?.away?.id);
  const firstLegHomeGoals = finite(row.goals?.home), firstLegAwayGoals = finite(row.goals?.away);
  if (firstLegHomeGoals === null || firstLegAwayGoals === null) return { verified: false, reason: 'FIRST_LEG_SCORE_INCOMPLETE' };
  const currentHomeGoalsInFirstLeg = rowHomeId === Number(homeId) ? firstLegHomeGoals : rowAwayId === Number(homeId) ? firstLegAwayGoals : null;
  const currentAwayGoalsInFirstLeg = rowAwayId === Number(awayId) ? firstLegAwayGoals : rowHomeId === Number(awayId) ? firstLegHomeGoals : null;
  if (currentHomeGoalsInFirstLeg === null || currentAwayGoalsInFirstLeg === null) return { verified: false, reason: 'FIRST_LEG_TEAM_IDENTITY_MISMATCH' };
  return { verified: true, firstLegDate: row.fixture?.date || null, firstLegHomeTeam: text(row.teams?.home?.name), firstLegAwayTeam: text(row.teams?.away?.name), firstLegScore: `${firstLegHomeGoals}-${firstLegAwayGoals}`, currentHomeGoalsInFirstLeg, currentAwayGoalsInFirstLeg, aggregateHomeGoals: currentHomeGoalsInFirstLeg, aggregateAwayGoals: currentAwayGoalsInFirstLeg };
}
// OBJETIVO (2026-08-03, "bajas confirmadas"): API-Football's own /injuries?fixture={id}
// endpoint reports real, provider-confirmed absences for THIS exact match -- never inferred,
// never assumed. A successful call with zero rows is reported as such (0 real rows observed
// for this fixture at the time of the query), never rendered as "sin bajas" (a stronger claim
// of confirmed health this data cannot support -- provider coverage varies by competition and
// an empty response can equally mean "genuinely no reported absences" or "not covered by this
// endpoint for this competition"). A failed call is reported unverified, never guessed empty.
async function fetchConfirmedAbsences(fixtureId, homeId, awayId, env, fetchImpl = fetch) {
  try {
    const rows = await fetchApiFootball(env, '/injuries', { fixture: fixtureId }, fetchImpl);
    const players = list(rows).map(row => {
      const player = row.player || {};
      const teamId = finite(row.team?.id ?? player.team?.id);
      return { teamId, name: text(player.name), type: text(player.type) || null, reason: text(player.reason) || null };
    }).filter(item => item.teamId !== null && item.name);
    return { verified: true, fetchedAt: new Date().toISOString(), homeAbsences: players.filter(item => item.teamId === Number(homeId)), awayAbsences: players.filter(item => item.teamId === Number(awayId)) };
  } catch (error) {
    return { verified: false, reason: text(error?.message || error), homeAbsences: [], awayAbsences: [] };
  }
}
// OBJETIVO (2026-08-03, "motivación"): a real, verifiable proxy for motivación -- current league
// position, points, and the provider's own zone description (e.g. "Promotion - Champions
// League", "Relegation") from /standings?league={id}&season={season} -- rather than a
// fabricated motivación score. Only ever populated when the fixture's own league/season and a
// real standings row for that exact team are found; a knockout/cup fixture with no group-stage
// table, or any fetch failure, leaves this null rather than guessed.
async function fetchStandingsContext(leagueId, season, homeId, awayId, env, fetchImpl = fetch) {
  if (leagueId === null || season === null) return null;
  try {
    const rows = await fetchApiFootball(env, '/standings', { league: leagueId, season }, fetchImpl);
    const allRows = list(rows).flatMap(entry => list(entry?.league?.standings).flat());
    const findTeam = teamId => allRows.find(row => Number(row.team?.id) === Number(teamId)) || null;
    const summarize = row => row ? { rank: finite(row.rank), points: finite(row.points), goalsDiff: finite(row.goalsDiff), group: text(row.group) || null, description: text(row.description) || null } : null;
    const homeStanding = summarize(findTeam(homeId)), awayStanding = summarize(findTeam(awayId));
    if (!homeStanding && !awayStanding) return null;
    return { source: 'api-football', homeStanding, awayStanding };
  } catch (error) {
    return { source: 'api-football', error: text(error?.message || error), homeStanding: null, awayStanding: null };
  }
}
// Read-only, best-effort lookup of curated venue context (altitude/pressure) already persisted by
// src/intelligence/private-stadium-context.js (an upsert-only module maintained separately). This
// never calls a provider and never fabricates a value: a venue with no curated context yet simply
// returns null, same as before this field existed. Key format mirrors that module's own
// PREFIX/venueId() exactly (kept inline here rather than imported because that module is ESM and
// this file is CommonJS).
const STADIUM_CONTEXT_KEY_PREFIX = 'private-stadium-context:v1:';
function stadiumContextKey(venueId) {
  const raw = text(venueId);
  if (!raw) return null;
  const id = raw.startsWith('api-football:venue:') ? raw : `api-football:venue:${raw}`;
  return `${STADIUM_CONTEXT_KEY_PREFIX}${encodeURIComponent(id)}`;
}
async function fetchVenueContext(env, venueId) {
  const key = stadiumContextKey(venueId);
  const store = env?.LIVE_KV;
  if (!key || !store?.get) return null;
  try {
    const raw = await store.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
// Read-only, best-effort lookup of real referee card tendencies -- pure aggregation over fixture
// events this warehouse has already ingested for real (never a new provider call from this
// function, never a fabricated average). Mirrors fetchVenueContext's own inline-KV pattern just
// above: this file is CommonJS while private-football-directory.js and
// private-referee-context.js are ESM, so the read-only key logic and card-counting are
// duplicated here rather than imported -- private-referee-context.js's getPrivateRefereeContext
// is the canonical, independently-tested implementation of this exact same aggregation for
// direct (non-evidence-join) callers, and the two are kept in sync deliberately (MIN_MATCHES/
// MAX_FIXTURES_SCANNED values below match its own constants).
const REFEREE_DIRECTORY_KEY_PREFIX = 'private-football-directory:v1:';
const REFEREE_WAREHOUSE_KEY_PREFIX = 'private-football-warehouse:v1:';
const REFEREE_CONTEXT_MIN_MATCHES = 3;
const REFEREE_CONTEXT_MAX_FIXTURES_SCANNED = 300;
function normalizeRefereeName(value) { return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function refereeFixturesDirectoryKey(refereeName) {
  const normalized = normalizeRefereeName(refereeName);
  if (!normalized) return null;
  return `${REFEREE_DIRECTORY_KEY_PREFIX}${encodeURIComponent('referee-fixtures')}:${encodeURIComponent(normalized)}`;
}
function fixtureDetailWarehouseKey(rawFixtureId) {
  const raw = text(rawFixtureId);
  if (!raw) return null;
  const id = raw.startsWith('api-football:fixture:') ? raw : `api-football:fixture:${raw}`;
  return `${REFEREE_WAREHOUSE_KEY_PREFIX}${encodeURIComponent('fixture-detail')}:${encodeURIComponent(id)}`;
}
function refereeCardTally(events = []) {
  let yellowCards = 0, redCards = 0, penaltiesAwarded = 0;
  for (const event of list(events)) {
    const type = text(event?.type).toLowerCase(), detail = text(event?.detail).toLowerCase();
    if (type === 'card') { if (detail.includes('yellow')) yellowCards += 1; if (detail.includes('red') || detail.includes('second yellow')) redCards += 1; }
    if (detail.includes('penalty')) penaltiesAwarded += 1;
  }
  return { yellowCards, redCards, penaltiesAwarded };
}
// Mirrors private-referee-context.js's own refereeCardTallyBySide() exactly (kept in sync
// deliberately, same as refereeCardTally() just above) -- this file is CommonJS while that module
// is ESM, so the logic is duplicated here rather than imported.
function refereeCardTallyBySide(events = [], homeTeamId, awayTeamId) {
  const homeId = canonicalWarehouseTeamId(homeTeamId), awayId = canonicalWarehouseTeamId(awayTeamId);
  const home = { yellowCards: 0, redCards: 0, penaltiesAwarded: 0 }, away = { yellowCards: 0, redCards: 0, penaltiesAwarded: 0 };
  let unmatchedEvents = 0;
  for (const event of list(events)) {
    const type = text(event?.type).toLowerCase(), detail = text(event?.detail).toLowerCase();
    const isCard = type === 'card', isPenalty = detail.includes('penalty');
    if (!isCard && !isPenalty) continue;
    const eventTeamId = canonicalWarehouseTeamId(event?.team?.id);
    const bucket = eventTeamId && eventTeamId === homeId ? home : eventTeamId && eventTeamId === awayId ? away : null;
    if (!bucket) { unmatchedEvents += 1; continue; }
    if (isCard) { if (detail.includes('yellow')) bucket.yellowCards += 1; if (detail.includes('red') || detail.includes('second yellow')) bucket.redCards += 1; }
    if (isPenalty) bucket.penaltiesAwarded += 1;
  }
  return { home, away, unmatchedEvents };
}
// Read-only lookup of a fixture's own real homeTeamId/awayTeamId, exactly as
// private-football-directory.js's indexFixtureRows() upserts it (same indexing pass that builds
// the referee-fixtures list fetchRefereeContext already reads) -- never a new provider call.
const FIXTURE_DIRECTORY_ENTITY_KEY_PREFIX = 'private-football-directory:v1:';
function fixtureDirectoryEntityKey(rawFixtureId) {
  const raw = text(rawFixtureId);
  if (!raw) return null;
  const id = raw.startsWith('api-football:fixture:') ? raw : `api-football:fixture:${raw}`;
  return `${FIXTURE_DIRECTORY_ENTITY_KEY_PREFIX}${encodeURIComponent('fixture')}:${encodeURIComponent(id)}`;
}
async function fetchRefereeContext(env, refereeName) {
  const store = env?.LIVE_KV;
  const indexKey = refereeFixturesDirectoryKey(refereeName);
  if (!indexKey || !store?.get) return null;
  let fixtureIds;
  try {
    const raw = await store.get(indexKey);
    fixtureIds = raw ? JSON.parse(raw) : [];
  } catch { return null; }
  const name = text(refereeName);
  if (!Array.isArray(fixtureIds) || !fixtureIds.length) return { available: false, refereeName: name, reason: 'REFEREE_NOT_YET_INDEXED', matchesIndexed: 0, matchesWithRealEvents: 0 };
  const scanned = fixtureIds.slice(0, REFEREE_CONTEXT_MAX_FIXTURES_SCANNED);
  const [details, fixtureEntities] = await Promise.all([
    Promise.all(scanned.map(async fixtureId => {
      const detailKey = fixtureDetailWarehouseKey(fixtureId);
      if (!detailKey) return null;
      try { const raw = await store.get(detailKey); return raw ? JSON.parse(raw) : null; } catch { return null; }
    })),
    Promise.all(scanned.map(async fixtureId => {
      const entityKey = fixtureDirectoryEntityKey(fixtureId);
      if (!entityKey) return null;
      try { const raw = await store.get(entityKey); return raw ? JSON.parse(raw) : null; } catch { return null; }
    }))
  ]);
  const withEvents = [];
  for (let index = 0; index < scanned.length; index += 1) {
    const detail = details[index];
    if (Array.isArray(detail?.events) && detail.events.length > 0) withEvents.push({ detail, fixtureEntity: fixtureEntities[index] });
  }
  if (withEvents.length < REFEREE_CONTEXT_MIN_MATCHES) return { available: false, refereeName: name, reason: 'NOT_ENOUGH_DATA', matchesIndexed: fixtureIds.length, matchesWithRealEvents: withEvents.length, minimumRequired: REFEREE_CONTEXT_MIN_MATCHES };
  let yellowCards = 0, redCards = 0, penaltiesAwarded = 0;
  const homeTotals = { yellowCards: 0, redCards: 0, penaltiesAwarded: 0 }, awayTotals = { yellowCards: 0, redCards: 0, penaltiesAwarded: 0 };
  let splitMatches = 0;
  for (const { detail, fixtureEntity } of withEvents) {
    const tally = refereeCardTally(detail.events);
    yellowCards += tally.yellowCards; redCards += tally.redCards; penaltiesAwarded += tally.penaltiesAwarded;
    const homeTeamId = fixtureEntity?.homeTeamId, awayTeamId = fixtureEntity?.awayTeamId;
    if (homeTeamId && awayTeamId) {
      const side = refereeCardTallyBySide(detail.events, homeTeamId, awayTeamId);
      homeTotals.yellowCards += side.home.yellowCards; homeTotals.redCards += side.home.redCards; homeTotals.penaltiesAwarded += side.home.penaltiesAwarded;
      awayTotals.yellowCards += side.away.yellowCards; awayTotals.redCards += side.away.redCards; awayTotals.penaltiesAwarded += side.away.penaltiesAwarded;
      splitMatches += 1;
    }
  }
  const matches = withEvents.length;
  const homeAwaySplitAvailable = splitMatches >= REFEREE_CONTEXT_MIN_MATCHES;
  return {
    available: true, refereeName: name, matchesIndexed: fixtureIds.length, matchesWithRealEvents: matches,
    totals: { yellowCards, redCards, penaltiesAwarded },
    perMatch: { yellowCards: round2(yellowCards / matches), redCards: round2(redCards / matches), penaltiesAwarded: round2(penaltiesAwarded / matches) },
    homeAwaySplit: {
      available: homeAwaySplitAvailable,
      matchesWithResolvedHomeAway: splitMatches,
      minimumRequired: REFEREE_CONTEXT_MIN_MATCHES,
      reason: homeAwaySplitAvailable ? null : 'NOT_ENOUGH_DATA_WITH_RESOLVED_HOME_AWAY_IDENTITY',
      totals: homeAwaySplitAvailable ? { home: homeTotals, away: awayTotals } : null,
      homeCardsPerMatch: homeAwaySplitAvailable ? { yellowCards: round2(homeTotals.yellowCards / splitMatches), redCards: round2(homeTotals.redCards / splitMatches), penaltiesAwarded: round2(homeTotals.penaltiesAwarded / splitMatches) } : null,
      awayCardsPerMatch: homeAwaySplitAvailable ? { yellowCards: round2(awayTotals.yellowCards / splitMatches), redCards: round2(awayTotals.redCards / splitMatches), penaltiesAwarded: round2(awayTotals.penaltiesAwarded / splitMatches) } : null
    },
    source: 'real ingested api-football fixture events'
  };
}
// Read-only, best-effort lookup of real per-fixture weather (temperature/wind/precipitation)
// already persisted by src/intelligence/private-fixture-weather-backfill.js's real Open-Meteo
// forecast/archive calls, via private-football-warehouse.js's ingestFixtureWeather() writing
// into the same fixture-detail record referee context reads events off of -- so this reuses
// fixtureDetailWarehouseKey() exactly rather than duplicating its key logic a third time. Never
// calls a provider itself and never fabricates a value: a fixture whose weather has not been
// backfilled yet (no venue coordinates resolved yet, outside the backfill lane's relevant
// window, or not yet reached by its bounded per-cycle budget) simply returns null.
async function fetchWeatherContext(env, rawFixtureId) {
  const key = fixtureDetailWarehouseKey(rawFixtureId);
  const store = env?.LIVE_KV;
  if (!key || !store?.get) return null;
  try {
    const raw = await store.get(key);
    const detail = raw ? JSON.parse(raw) : null;
    const weather = detail && typeof detail.weather === 'object' && detail.weather && !Array.isArray(detail.weather) ? detail.weather : null;
    return weather && Object.keys(weather).length ? weather : null;
  } catch {
    return null;
  }
}
// Real, per-fixture away-team travel context: great-circle (haversine) distance in km between
// the away team's own most recent real home venue and this fixture's real venue -- pure math
// over coordinates already resolved by private-venue-altitude-backfill.js and stored via
// private-stadium-context.js (fetchVenueContext's own inline-KV pattern just above), so this is
// zero new API calls, same as fetchVenueContext/fetchRefereeContext/fetchWeatherContext. This
// file is CommonJS while private-football-warehouse.js and private-travel-fatigue-context.js are
// ESM, so the read-only team-history lookup is duplicated here rather than imported --
// private-travel-fatigue-context.js's getTravelFatigueContext is the canonical, independently-
// tested implementation of this exact same computation for direct (non-evidence-join) callers,
// and the two are kept in sync deliberately (same haversine formula, same "most recent real home
// fixture" definition, same honest degradation reasons).
//
// Timezone shift is deliberately NEVER computed here -- see private-travel-fatigue-context.js's
// own module comment: this codebase's own API-Football fixture calls always pass
// `timezone: 'UTC'` (see every fetchApiFootball call above), so the real `fixture.timezone` field
// on every ingested fixture is only ever the literal string "UTC", never a verified per-venue
// local IANA zone -- reusing it as if it were real, or estimating one from longitude, would be
// exactly the fabricated-certainty claim src/editorial/kickoff-localization.js already refuses to
// make for the same reason.
const WAREHOUSE_TEAM_HISTORY_KEY_PREFIX = 'private-football-warehouse:v1:';
function canonicalWarehouseTeamId(rawTeamId) {
  const raw = text(rawTeamId);
  if (!raw) return '';
  return raw.startsWith('api-football:team:') ? raw : `api-football:team:${raw}`;
}
function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const a1 = finite(lat1), o1 = finite(lon1), a2 = finite(lat2), o2 = finite(lon2);
  if (a1 === null || o1 === null || a2 === null || o2 === null) return null;
  const toRad = degrees => (degrees * Math.PI) / 180;
  const dLat = toRad(a2 - a1), dLon = toRad(o2 - o1);
  const sinLat = Math.sin(dLat / 2), sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return round2(6371 * c);
}
async function fetchTravelFatigueContext(env, rawAwayTeamId, rawCurrentVenueId) {
  const store = env?.LIVE_KV;
  const canonicalAwayTeamId = canonicalWarehouseTeamId(rawAwayTeamId);
  const currentVenueId = text(rawCurrentVenueId);
  if (!canonicalAwayTeamId || !currentVenueId || !store?.get) return null;
  const timezoneShiftHours = { available: false, reason: 'NO_VERIFIED_VENUE_TIMEZONE_DATA' };
  try {
    const historyKey = `${WAREHOUSE_TEAM_HISTORY_KEY_PREFIX}${encodeURIComponent('team-history')}:${encodeURIComponent(canonicalAwayTeamId)}`;
    const raw = await store.get(historyKey);
    const history = raw ? JSON.parse(raw) : null;
    const homeFixture = list(history?.items)
      .filter(item => item?.homeTeamId === canonicalAwayTeamId && item?.venueId)
      .map(item => ({ item, kickoffMs: Date.parse(item?.date || '') }))
      .sort((a, b) => (b.kickoffMs || 0) - (a.kickoffMs || 0))[0]?.item || null;
    if (!homeFixture) return { available: false, awayTeamId: canonicalAwayTeamId, reason: 'AWAY_TEAM_HOME_VENUE_NOT_YET_INDEXED' };
    const [originVenue, destinationVenue] = await Promise.all([fetchVenueContext(env, homeFixture.venueId), fetchVenueContext(env, currentVenueId)]);
    const originCoords = originVenue?.coordinates || {}, destinationCoords = destinationVenue?.coordinates || {};
    const originResolved = finite(originCoords.lat) !== null && finite(originCoords.lon) !== null;
    const destinationResolved = finite(destinationCoords.lat) !== null && finite(destinationCoords.lon) !== null;
    if (!originResolved || !destinationResolved) {
      return { available: false, awayTeamId: canonicalAwayTeamId, reason: 'VENUE_COORDINATES_UNAVAILABLE', origin: { venueId: homeFixture.venueId, resolved: originResolved }, destination: { venueId: currentVenueId, resolved: destinationResolved }, timezoneShiftHours };
    }
    return {
      available: true, awayTeamId: canonicalAwayTeamId,
      origin: { venueId: homeFixture.venueId, name: originVenue.name || null, city: originVenue.city || null, coordinates: originCoords, mostRecentHomeFixtureDate: homeFixture.date || null },
      destination: { venueId: destinationVenue.venueId || currentVenueId, name: destinationVenue.name || null, city: destinationVenue.city || null, coordinates: destinationCoords },
      distanceKm: haversineDistanceKm(originCoords.lat, originCoords.lon, destinationCoords.lat, destinationCoords.lon),
      timezoneShiftHours,
      source: 'haversine distance over real ingested venue coordinates; zero new API calls'
    };
  } catch {
    return null;
  }
}
// Real, pure-aggregation venue-specific head-to-head: how THIS exact team pair has fared at THIS
// exact stadium, across every real fixture already ingested for either team. Distinct from
// summarizeH2h() above (which spans every venue the two teams have ever met at, anywhere) -- this
// isolates the "this team historically struggles/dominates at this specific ground" signal, which
// a rivalry-wide H2H record can hide entirely. Zero new API calls: reads only
// private-football-warehouse.js's already-stored team-history collections, same as
// fetchTravelFatigueContext just above. This file is CommonJS while private-football-warehouse.js
// and private-venue-head-to-head-context.js are ESM, so the read-only aggregation is duplicated
// here rather than imported -- private-venue-head-to-head-context.js's getVenueHeadToHeadContext
// is the canonical, independently-tested implementation of this exact same computation for direct
// (non-evidence-join) callers, and the two are kept in sync deliberately (same MIN_MATCHES value,
// same honest degradation reasons).
const VENUE_H2H_MIN_MATCHES = 2;
const VENUE_H2H_MAX_MATCHES_SCANNED = 2500;
const VENUE_H2H_MAX_MATCHES_RETURNED = 20;
function venueHeadToHeadTeamHistoryKey(canonicalId) {
  if (!canonicalId) return null;
  return `${WAREHOUSE_TEAM_HISTORY_KEY_PREFIX}${encodeURIComponent('team-history')}:${encodeURIComponent(canonicalId)}`;
}
function canonicalVenueIdForH2H(rawVenueId) {
  const raw = text(rawVenueId);
  if (!raw) return '';
  return raw.startsWith('api-football:venue:') ? raw : `api-football:venue:${raw}`;
}
function completedWarehouseItem(item = {}) { return ['FT', 'AET', 'PEN'].includes(text(item?.status).toUpperCase()); }
function resultForTeamAtVenue(item = {}, teamId) {
  if (!completedWarehouseItem(item)) return null;
  const homeId = text(item?.homeTeamId), awayId = text(item?.awayTeamId);
  const isHome = homeId === teamId, isAway = awayId === teamId;
  if (!isHome && !isAway) return null;
  const scored = isHome ? item?.goals?.home : item?.goals?.away;
  const conceded = isHome ? item?.goals?.away : item?.goals?.home;
  if (typeof scored !== 'number' || typeof conceded !== 'number' || !Number.isFinite(scored) || !Number.isFinite(conceded)) return null;
  return { result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D', scored, conceded, venueRole: isHome ? 'home' : 'away', date: item?.date || null, fixtureId: item?.canonicalId || null };
}
function dedupeVenueH2hByFixtureId(items = []) {
  const seen = new Set(), output = [];
  for (const item of list(items)) { const id = text(item?.canonicalId); if (!id || seen.has(id)) continue; seen.add(id); output.push(item); }
  return output;
}
async function fetchVenueHeadToHeadContext(env, rawHomeTeamId, rawAwayTeamId, rawVenueId) {
  const store = env?.LIVE_KV;
  const home = canonicalWarehouseTeamId(rawHomeTeamId), away = canonicalWarehouseTeamId(rawAwayTeamId), venue = canonicalVenueIdForH2H(rawVenueId);
  if (!home || !away || !venue || !store?.get) return null;
  try {
    const [homeRaw, awayRaw] = await Promise.all([store.get(venueHeadToHeadTeamHistoryKey(home)), store.get(venueHeadToHeadTeamHistoryKey(away))]);
    const homeHistory = homeRaw ? JSON.parse(homeRaw) : null, awayHistory = awayRaw ? JSON.parse(awayRaw) : null;
    const merged = dedupeVenueH2hByFixtureId([...list(homeHistory?.items), ...list(awayHistory?.items)]).slice(0, VENUE_H2H_MAX_MATCHES_SCANNED);
    const atVenueForPair = merged.filter(item => {
      const itemVenue = text(item?.venueId), itemHome = text(item?.homeTeamId), itemAway = text(item?.awayTeamId);
      return itemVenue === venue && ((itemHome === home && itemAway === away) || (itemHome === away && itemAway === home));
    });
    const results = atVenueForPair.map(item => resultForTeamAtVenue(item, home)).filter(Boolean);
    const sampleSize = results.length;
    if (sampleSize < VENUE_H2H_MIN_MATCHES) return { available: false, venueId: venue, homeTeamId: home, awayTeamId: away, sampleSize, minimumRequired: VENUE_H2H_MIN_MATCHES, reason: 'NOT_ENOUGH_VENUE_HISTORY_FOR_THIS_PAIR' };
    const wins = results.filter(item => item.result === 'W').length, draws = results.filter(item => item.result === 'D').length, losses = results.filter(item => item.result === 'L').length;
    const goalsFor = results.reduce((sum, item) => sum + item.scored, 0), goalsAgainst = results.reduce((sum, item) => sum + item.conceded, 0);
    const sortedMatches = [...results].sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''));
    return {
      available: true, venueId: venue, homeTeamId: home, awayTeamId: away, sampleSize, minimumRequired: VENUE_H2H_MIN_MATCHES, perspective: 'homeTeamId',
      record: { wins, draws, losses, goalsFor, goalsAgainst, averageGoalsFor: round2(goalsFor / sampleSize), averageGoalsAgainst: round2(goalsAgainst / sampleSize) },
      matches: sortedMatches.slice(0, VENUE_H2H_MAX_MATCHES_RETURNED),
      source: 'pure aggregation over already-ingested api-football fixtures; zero new API calls'
    };
  } catch {
    return null;
  }
}
// Read-only, best-effort lookup of real official per-team-season aggregates (clean-sheet rate,
// failed-to-score rate, penalties scored/missed, biggest win/loss streaks, cards-by-minute-band,
// formation usage, home/away splits) already persisted by
// src/intelligence/private-team-season-statistics-backfill.js's real API-Football
// /teams/statistics calls, via private-team-season-statistics-context.js's own
// upsertTeamSeasonStatisticsContext(). Never calls a provider itself and never fabricates a
// value: a team/league/season triple not yet backfilled simply returns null, same contract as
// fetchVenueContext/fetchWeatherContext just above. This file is CommonJS while
// private-team-season-statistics-context.js is ESM, so the read-only key logic is duplicated
// here rather than imported -- that module's own getTeamSeasonStatisticsContext is the
// canonical, independently-tested implementation of this exact same read for direct
// (non-evidence-join) callers, and the two are kept in sync deliberately (same PREFIX, same
// canonical id conventions). Reuses this exact fixture's own already-resolved
// league.id/league.season (the SAME real values fetchStandingsContext just above already reads
// off `fixture.league`) rather than re-deriving a new leagueId/season resolution.
const TEAM_SEASON_STATISTICS_KEY_PREFIX = 'private-team-season-statistics:v1:';
function teamSeasonStatisticsTeamId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:team:') ? raw : `api-football:team:${raw}`; }
function teamSeasonStatisticsLeagueId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:league:') ? raw : `api-football:league:${raw}`; }
function teamSeasonStatisticsKey(rawTeamId, rawLeagueId, season) {
  const canonicalTeamId = teamSeasonStatisticsTeamId(rawTeamId), canonicalLeagueId = teamSeasonStatisticsLeagueId(rawLeagueId), seasonText = text(season);
  if (!canonicalTeamId || !canonicalLeagueId || !seasonText) return null;
  return `${TEAM_SEASON_STATISTICS_KEY_PREFIX}${encodeURIComponent(canonicalTeamId)}:${encodeURIComponent(canonicalLeagueId)}:${encodeURIComponent(seasonText)}`;
}
async function fetchTeamSeasonStatisticsContext(env, rawTeamId, rawLeagueId, season) {
  const key = teamSeasonStatisticsKey(rawTeamId, rawLeagueId, season);
  const store = env?.LIVE_KV;
  if (!key || !store?.get) return null;
  try {
    const raw = await store.get(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
// Real, per-team set-piece/shot/card tendency profile -- pure aggregation over fixture-detail
// statistics + events this warehouse has already ingested for real (never a new provider call
// from this function, never a fabricated average). Mirrors fetchRefereeContext's/
// fetchTravelFatigueContext's own inline-KV pattern just above: this file is CommonJS while
// private-team-statistical-tendency-context.js is ESM, so the read-only team-history/fixture-
// detail aggregation is duplicated here rather than imported --
// private-team-statistical-tendency-context.js's getTeamStatisticalTendencyContext is the
// canonical, independently-tested implementation of this exact same aggregation for direct
// (non-evidence-join) callers, and the two are kept in sync deliberately (same STAT_TYPE_LABELS,
// same "events-fallback only when both card fields are missing" rule, same null-vs-fabricated-
// zero discipline). Closes a real evidence-to-priced-market gap: src/ingestion/
// prematch-market-taxonomy.js already defines and prices team_corners, total_corners,
// team_cards, total_cards, team_shots and team_shots_on_target, but until this existed no
// team-specific statistical evidence fed any of them here -- summarizeForm() only ever produced
// a goals signal.
const STATISTICAL_TENDENCY_DEFAULT_MAX_FIXTURES = 20;
const STATISTICAL_TENDENCY_MAX_FIXTURES_CAP = 100;
const STATISTICAL_TENDENCY_COMPLETED_STATUSES = new Set(['FT', 'AET', 'PEN']);
function statisticalTendencyStatValue(block, label) {
  if (!block) return null;
  const entry = list(block.statistics).find(item => text(item?.type).toLowerCase() === label.toLowerCase());
  if (!entry) return null;
  return finite(entry.value);
}
function statisticalTendencyTeamEvents(events, teamCanonicalId) {
  return list(events).filter(event => canonicalWarehouseTeamId(event?.team?.id) === teamCanonicalId);
}
function statisticalTendencyCardsFromEvents(events) {
  let yellow = 0, red = 0;
  for (const event of events) {
    const type = text(event?.type).toLowerCase(), detail = text(event?.detail).toLowerCase();
    if (type !== 'card') continue;
    if (detail.includes('yellow')) yellow += 1;
    if (detail.includes('red') || detail.includes('second yellow')) red += 1;
  }
  return { yellow, red };
}
function statisticalTendencyAccumulator() { return { sum: 0, count: 0, home: { sum: 0, count: 0 }, away: { sum: 0, count: 0 } }; }
function statisticalTendencyAdd(accumulator, value, venue) {
  if (value === null || value === undefined) return;
  accumulator.sum += value; accumulator.count += 1;
  if (venue === 'home') { accumulator.home.sum += value; accumulator.home.count += 1; }
  else if (venue === 'away') { accumulator.away.sum += value; accumulator.away.count += 1; }
}
function statisticalTendencyFinalize(accumulator) {
  return {
    perMatch: accumulator.count ? round2(accumulator.sum / accumulator.count) : null,
    matches: accumulator.count,
    home: { perMatch: accumulator.home.count ? round2(accumulator.home.sum / accumulator.home.count) : null, matches: accumulator.home.count },
    away: { perMatch: accumulator.away.count ? round2(accumulator.away.sum / accumulator.away.count) : null, matches: accumulator.away.count }
  };
}
async function fetchTeamStatisticalTendencyContext(env, rawTeamId, maxFixtures = STATISTICAL_TENDENCY_DEFAULT_MAX_FIXTURES, asOfMs = Date.now()) {
  const store = env?.LIVE_KV;
  const canonicalId = canonicalWarehouseTeamId(rawTeamId);
  if (!canonicalId || !store?.get) return null;
  let history;
  try {
    const raw = await store.get(`${WAREHOUSE_TEAM_HISTORY_KEY_PREFIX}${encodeURIComponent('team-history')}:${encodeURIComponent(canonicalId)}`);
    history = raw ? JSON.parse(raw) : null;
  } catch { return null; }
  const scanLimit = Math.max(1, Math.min(STATISTICAL_TENDENCY_MAX_FIXTURES_CAP, Number(maxFixtures) || STATISTICAL_TENDENCY_DEFAULT_MAX_FIXTURES));
  const cutoffMs = Number.isFinite(Number(asOfMs)) ? Number(asOfMs) : Date.now();
  // asOfMs lets a calibration/backtest caller (shots-model-calibration.js) evaluate a historical
  // fixture using ONLY real matches that had actually completed before that fixture's own
  // kickoff -- without this, a live-mode call (the default, asOfMs=now) is correct as-is, but
  // re-using this same function to backtest a fixture from months ago would silently leak future
  // matches into the "recent form" sample. Real, never-fabricated data either way -- this only
  // changes which real completed fixtures are eligible to be counted.
  const fixtures = list(history?.items)
    .filter(item => STATISTICAL_TENDENCY_COMPLETED_STATUSES.has(text(item?.status).toUpperCase()) && (Date.parse(item?.date || '') || 0) < cutoffMs)
    .slice()
    .sort((a, b) => (Date.parse(b?.date || '') || 0) - (Date.parse(a?.date || '') || 0))
    .slice(0, scanLimit);
  if (!fixtures.length) return { available: false, teamId: canonicalId, reason: 'NOT_ENOUGH_DATA', fixturesScanned: 0, matchesWithRealStatisticsData: 0, matchesWithRealEventsData: 0 };

  const corners = statisticalTendencyAccumulator(), shotsOnTarget = statisticalTendencyAccumulator(), totalShots = statisticalTendencyAccumulator();
  const shotsOnTargetAgainst = statisticalTendencyAccumulator(), totalShotsAgainst = statisticalTendencyAccumulator();
  const yellowCards = statisticalTendencyAccumulator(), redCards = statisticalTendencyAccumulator(), totalCards = statisticalTendencyAccumulator(), penaltiesWon = statisticalTendencyAccumulator();
  let matchesWithRealStatisticsData = 0, matchesWithRealEventsData = 0;

  for (const fixture of fixtures) {
    const venue = fixture.homeTeamId === canonicalId ? 'home' : fixture.awayTeamId === canonicalId ? 'away' : null;
    const detailKey = fixtureDetailWarehouseKey(fixture.canonicalId);
    let detail = null;
    if (detailKey) { try { const raw = await store.get(detailKey); detail = raw ? JSON.parse(raw) : null; } catch { detail = null; } }
    const statisticsBlock = list(detail?.statistics).find(block => canonicalWarehouseTeamId(block?.team?.id) === canonicalId) || null;
    if (statisticsBlock) matchesWithRealStatisticsData += 1;
    // Shots CONCEDED are derived from the SAME already-ingested fixture-statistics rows -- the
    // opponent's own "shots for" in that exact match is, by definition, this team's "shots
    // against". Zero new API calls: reuses the `detail` fetch already made for the FOR side.
    const opponentCanonicalId = venue === 'home' ? fixture.awayTeamId : venue === 'away' ? fixture.homeTeamId : null;
    const opponentStatisticsBlock = opponentCanonicalId ? (list(detail?.statistics).find(block => canonicalWarehouseTeamId(block?.team?.id) === opponentCanonicalId) || null) : null;

    const cornersValue = statisticalTendencyStatValue(statisticsBlock, 'Corner Kicks');
    const shotsOnTargetValue = statisticalTendencyStatValue(statisticsBlock, 'Shots on Goal');
    const totalShotsValue = statisticalTendencyStatValue(statisticsBlock, 'Total Shots');
    const shotsOnTargetAgainstValue = statisticalTendencyStatValue(opponentStatisticsBlock, 'Shots on Goal');
    const totalShotsAgainstValue = statisticalTendencyStatValue(opponentStatisticsBlock, 'Total Shots');
    let yellowValue = statisticalTendencyStatValue(statisticsBlock, 'Yellow Cards');
    let redValue = statisticalTendencyStatValue(statisticsBlock, 'Red Cards');

    const teamEvents = statisticalTendencyTeamEvents(detail?.events, canonicalId);
    if (list(detail?.events).length) matchesWithRealEventsData += 1;
    if (yellowValue === null && redValue === null && teamEvents.length) {
      const fromEvents = statisticalTendencyCardsFromEvents(teamEvents);
      yellowValue = fromEvents.yellow; redValue = fromEvents.red;
    }
    const penaltiesValue = teamEvents.length ? teamEvents.filter(event => text(event?.detail).toLowerCase().includes('penalty')).length : null;
    const cardsTotalValue = (yellowValue !== null && redValue !== null) ? yellowValue + redValue : null;

    statisticalTendencyAdd(corners, cornersValue, venue);
    statisticalTendencyAdd(shotsOnTarget, shotsOnTargetValue, venue);
    statisticalTendencyAdd(totalShots, totalShotsValue, venue);
    statisticalTendencyAdd(shotsOnTargetAgainst, shotsOnTargetAgainstValue, venue);
    statisticalTendencyAdd(totalShotsAgainst, totalShotsAgainstValue, venue);
    statisticalTendencyAdd(yellowCards, yellowValue, venue);
    statisticalTendencyAdd(redCards, redValue, venue);
    statisticalTendencyAdd(totalCards, cardsTotalValue, venue);
    statisticalTendencyAdd(penaltiesWon, penaltiesValue, venue);
  }

  if (!matchesWithRealStatisticsData && !matchesWithRealEventsData) {
    return { available: false, teamId: canonicalId, reason: 'NOT_ENOUGH_DATA', fixturesScanned: fixtures.length, matchesWithRealStatisticsData: 0, matchesWithRealEventsData: 0 };
  }
  return {
    available: true, teamId: canonicalId, fixturesScanned: fixtures.length, matchesWithRealStatisticsData, matchesWithRealEventsData,
    corners: statisticalTendencyFinalize(corners),
    shots: { onTarget: statisticalTendencyFinalize(shotsOnTarget), total: statisticalTendencyFinalize(totalShots), onTargetAgainst: statisticalTendencyFinalize(shotsOnTargetAgainst), totalAgainst: statisticalTendencyFinalize(totalShotsAgainst) },
    cards: { yellow: statisticalTendencyFinalize(yellowCards), red: statisticalTendencyFinalize(redCards), total: statisticalTendencyFinalize(totalCards) },
    penaltiesWon: statisticalTendencyFinalize(penaltiesWon),
    source: 'real ingested api-football fixture statistics and events; zero new API calls'
  };}
async function fetchSharedFixtureEvidence(opportunity, env, fetchImpl = fetch, teamCache = null, coalesceStats = null) {
  const resolved = await resolveFixture(opportunity, env, fetchImpl, teamCache, coalesceStats);
  const fixture = resolved.fixture;
  const fixtureId = fixture.fixture?.id, homeId = fixture.teams?.home?.id, awayId = fixture.teams?.away?.id;
  if (!fixtureId || !homeId || !awayId) throw new Error('api_football_fixture_identity_incomplete');
  const [homeRecent, awayRecent, headToHead, homeSeason, awaySeason, confirmedAbsences, standingsContext, venueContext, refereeContext, weatherContext, travelFatigueContext, venueHeadToHeadContext, homeSeasonStatistics, awaySeasonStatistics, homeStatisticalTendency, awayStatisticalTendency] = await Promise.all([
    recentRowsForTeam(homeId, fixture, env, fetchImpl),
    recentRowsForTeam(awayId, fixture, env, fetchImpl),
    fetchApiFootball(env, '/fixtures/headtohead', { h2h: `${homeId}-${awayId}`, last: H2H_LIMIT }, fetchImpl),
    seasonRowsForTeam(homeId, fixture, env, fetchImpl),
    seasonRowsForTeam(awayId, fixture, env, fetchImpl),
    fetchConfirmedAbsences(fixtureId, homeId, awayId, env, fetchImpl),
    fetchStandingsContext(finite(fixture.league?.id), finite(fixture.league?.season), homeId, awayId, env, fetchImpl),
    fetchVenueContext(env, fixture.fixture?.venue?.id),
    fetchRefereeContext(env, fixture.fixture?.referee),
    fetchWeatherContext(env, fixtureId),
    fetchTravelFatigueContext(env, awayId, fixture.fixture?.venue?.id),
    fetchVenueHeadToHeadContext(env, homeId, awayId, fixture.fixture?.venue?.id),
    fetchTeamSeasonStatisticsContext(env, homeId, fixture.league?.id, fixture.league?.season),
    fetchTeamSeasonStatisticsContext(env, awayId, fixture.league?.id, fixture.league?.season),
    fetchTeamStatisticalTendencyContext(env, homeId),
    fetchTeamStatisticalTendencyContext(env, awayId)
  ]);
  const targetCompetition = { leagueId: finite(fixture.league?.id), leagueCountry: text(fixture.league?.country) || null };
  const homeForm = summarizeForm(homeRecent.rows, homeId, 'home', { seasonRows: homeSeason.rows, ...targetCompetition });
  const awayForm = summarizeForm(awayRecent.rows, awayId, 'away', { seasonRows: awaySeason.rows, ...targetCompetition });
  const h2h = summarizeH2h(headToHead, homeId, awayId), knockoutStage = knockoutStageContext(fixture.league), firstLegContext = deriveFirstLegContext(headToHead, fixture, knockoutStage, homeId, awayId), restContext = restDaysContext(fixture, homeRecent.rows, awayRecent.rows, homeId, awayId), congestionContext = calendarCongestionContext(fixture, homeRecent.rows, awayRecent.rows, homeId, awayId), fetchedAt = new Date().toISOString();
  return { historicalContext: { source: 'api-football', fixtureId, league: fixture.league || null, knockoutStage, firstLegContext, restContext, congestionContext, confirmedAbsences, standingsContext, homeTeamId: homeId, awayTeamId: awayId, headToHead: h2h, sampleSize: homeForm.matches + awayForm.matches + h2h.matches, sampleSizeAvailable: homeForm.sampleSizeAvailable + awayForm.sampleSizeAvailable + h2h.matches, recentSample: { homeMatches: homeForm.matches, awayMatches: awayForm.matches, homeMatchesAvailable: homeForm.sampleSizeAvailable, awayMatchesAvailable: awayForm.sampleSizeAvailable, homeSeasonMatchesAvailable: homeForm.seasonSampleSizeAvailable, awaySeasonMatchesAvailable: awayForm.seasonSampleSizeAvailable }, fetchedAt }, sportingAnalysis: { source: 'api-football', fixtureId, homeForm, awayForm, homeSeasonStatistics, awaySeasonStatistics, homeStatisticalTendency, awayStatisticalTendency, scheduledFixture: { kickoff: fixture.fixture?.date || null, venue: fixture.fixture?.venue || null, venueContext, referee: fixture.fixture?.referee || null, refereeContext, weatherContext, travelFatigueContext, venueHeadToHeadContext }, recentFetchAttempts: { home: homeRecent.attempts, away: awayRecent.attempts, homeSeason: homeSeason.attempts, awaySeason: awaySeason.attempts }, fetchedAt }, intelligenceEvidence: { model: 'intelligence-evidence-join-v11', source: 'api-football', fixtureId, joined: true, resolution: resolved.resolution, fetchedAt } };
}
function selectionEvidence(opportunity, shared) { const market = marketAnalysis(opportunity); const homeForm = shared.sportingAnalysis.homeForm, awayForm = shared.sportingAnalysis.awayForm, h2h = shared.historicalContext.headToHead, restContext = shared.historicalContext.restContext || null, congestionContext = shared.historicalContext.congestionContext || null, confirmedAbsences = shared.historicalContext.confirmedAbsences || null, standingsContext = shared.historicalContext.standingsContext || null, venueHeadToHeadContext = shared.sportingAnalysis.scheduledFixture?.venueHeadToHeadContext || null, statisticalTendencyContext = { home: shared.sportingAnalysis.homeStatisticalTendency || null, away: shared.sportingAnalysis.awayStatisticalTendency || null }; return { ...shared, marketAnalysis: market, sportingThesis: buildThesis(opportunity, homeForm, awayForm, h2h, restContext, confirmedAbsences, standingsContext, venueHeadToHeadContext, statisticalTendencyContext), risks: buildRisks(homeForm, awayForm, h2h, market, restContext, congestionContext, venueHeadToHeadContext, statisticalTendencyContext) }; }
async function fetchEvidenceForFixture(opportunity, env, fetchImpl = fetch) { return selectionEvidence(opportunity, await fetchSharedFixtureEvidence(opportunity, env, fetchImpl)); }
const KV_EVIDENCE_KEY_PREFIX = 'betpro:evidence:shared:v1:';
const KV_EVIDENCE_MIN_TTL_SECONDS = 60;
// PRIORITY 2 (2026-08-03, "reutilizar cache de fixtures/statistics/standings/injuries/form entre
// invocaciones"): the in-memory `cache` Map in joinIntelligenceEvidence() already dedupes repeat
// requests for the SAME fixture within a single scan call, but a fresh scan/cron tick starts a
// brand new Map -- so back-to-back ticks re-fetch identical evidence for a fixture still inside
// its governed freshness window. This adds a real KV-backed layer on top of that: a hit here
// avoids the entire fetchSharedFixtureEvidence() fan-out (fixtures/h2h/season/injuries/standings)
// for a fixture already fetched by an earlier tick, bounded by the SAME freshness window the
// provider layer already uses (BETPRO_PROVIDER_FRESHNESS_SECONDS) so cached evidence never
// outlives what this system already treats as fresh. Only successful evidence is ever cached;
// KV is optional (env.LIVE_KV absent -- e.g. in tests) falls back to a real fetch every time.
async function cachedSharedFixtureEvidence(key, opportunity, env, fetchImpl, cacheStats, teamCache = null, callTracker = null, coalesceStats = null) {
  const kv = env?.LIVE_KV;
  const kvKey = `${KV_EVIDENCE_KEY_PREFIX}${key}`;
  if (kv && typeof kv.get === 'function') {
    try {
      const cached = await kv.get(kvKey, { type: 'json' });
      if (cached) { cacheStats.hits += 1; return cached; }
    } catch (_) { /* fall through to a real fetch on any KV read failure */ }
  }
  cacheStats.misses += 1;
  // 2026-08-14 CEO architecture directive: requestedEvidenceCalls/uniqueEvidenceCalls need the
  // REAL count of network attempts a fixture's own evidence fan-out makes, not just whether the
  // fixture as a whole was a cache hit -- this counts every real fetchImpl invocation made while
  // resolving THIS fixture, purely for observability (never changes what gets requested).
  const countedFetch = callTracker ? (async (...args) => { callTracker.set(key, (callTracker.get(key) || 0) + 1); return fetchImpl(...args); }) : fetchImpl;
  const shared = await fetchSharedFixtureEvidence(opportunity, env, countedFetch, teamCache, coalesceStats);
  if (kv && typeof kv.put === 'function') {
    const ttlSeconds = Math.max(KV_EVIDENCE_MIN_TTL_SECONDS, finite(env.BETPRO_PROVIDER_FRESHNESS_SECONDS) || 900);
    try { await kv.put(kvKey, JSON.stringify(shared), { expirationTtl: ttlSeconds }); } catch (_) { /* caching is best-effort, never blocks the real result */ }
  }
  return shared;
}
// 2026-08-14 CEO diagnostic directive: after enrichWithBet365's own real bottleneck was fixed
// (#1054/#1055), a killed production run's last recorded stage boundary was still
// enrichWithBet365's own completion with no later stage ever completing -- meaning the ~150s
// remaining before the platform kill went somewhere AFTER Bet365 join, and this is the next
// real per-candidate serialized external-I/O loop in the pipeline (one real fixture-evidence
// fetch per distinct fixture: team resolution, H2H, recent form, standings, injuries). onSubStage
// exposes real per-opportunity progress through this loop so a killed run reveals whether THIS
// is the actual bottleneck, without changing what evidence gets gathered or any gate.
// 2026-08-14 CEO architecture directive: never cap the NUMBER of eligible candidates with a
// global top-K -- instead measure and reduce WASTED real evidence requests. requestedEvidenceCalls
// is what a naive per-opportunity (per-market/selection) implementation would have made;
// uniqueEvidenceCalls is what real fetchImpl calls were actually made (fixture-level dedup via
// the existing `cache` Map, now also KV-cache-hit-aware); coalescedCalls is how many team-ID
// resolutions were avoided because an earlier fixture in the same cycle already resolved the
// same team; callsPerFixture exposes the real per-fixture cost for production diagnosis.
async function joinIntelligenceEvidence(opportunities = [], env = {}, fetchImpl = fetch, onSubStage) { if (!text(env.BETPRO_API_FOOTBALL_KEY)) return { opportunities, metrics: { requested: false, joined: 0, failed: opportunities.length, errors: ['API_FOOTBALL_NOT_CONFIGURED'] } }; const emit = async (name, detail) => { if (typeof onSubStage === 'function') await onSubStage(name, detail); }; const cache = new Map(), errors = [], output = []; const cacheStats = { hits: 0, misses: 0 }; const teamCache = new Map(), coalesceStats = { coalesced: 0 }, callTracker = new Map(); let joined = 0, deduplicated = 0; await emit('intelligenceEvidenceStarting', { opportunities: opportunities.length }); let index = 0; for (const opportunity of opportunities) { index += 1; const key = [canonicalTeam(opportunity.homeTeam), canonicalTeam(opportunity.awayTeam), text(opportunity.kickoff || opportunity.startTime)].join('|'); const cacheHit = cache.has(key); if (!cacheHit) cache.set(key, cachedSharedFixtureEvidence(key, opportunity, env, fetchImpl, cacheStats, teamCache, callTracker, coalesceStats)); else deduplicated++; try { const shared = await cache.get(key); output.push({ ...opportunity, ...selectionEvidence(opportunity, shared) }); joined++; await emit('intelligenceEvidenceProgress', { index, total: opportunities.length, eventId: opportunity.eventId || null, cacheHit, ok: true }); } catch (error) { const message = text(error?.message || error), diagnostics = error?.diagnostics || null; errors.push({ eventId: opportunity.eventId || null, error: message, diagnostics }); output.push({ ...opportunity, intelligenceEvidence: { model: 'intelligence-evidence-join-v4', source: 'api-football', joined: false, error: message, diagnostics, fetchedAt: new Date().toISOString() } }); await emit('intelligenceEvidenceProgress', { index, total: opportunities.length, eventId: opportunity.eventId || null, cacheHit, ok: false, error: message }); } } const callsPerFixture = [...callTracker.entries()].map(([fixtureKey, calls]) => ({ key: fixtureKey, calls })), uniqueEvidenceCalls = callsPerFixture.reduce((sum, row) => sum + row.calls, 0); await emit('intelligenceEvidenceCompleted', { joined, failed: output.length - joined, uniqueFixtures: cache.size, uniqueEvidenceCalls, coalescedCalls: coalesceStats.coalesced }); return { opportunities: output, metrics: { requested: true, joined, failed: output.length - joined, uniqueFixtures: cache.size, deduplicated, cacheHits: cacheStats.hits, cacheMisses: cacheStats.misses, requestedEvidenceCalls: opportunities.length, uniqueEvidenceCalls, coalescedCalls: coalesceStats.coalesced, callsPerFixture, errors } }; }
module.exports = { DEFAULT_API_BASE, MAX_KICKOFF_SKEW_MS, RECENT_MATCH_LIMIT, HISTORICAL_DEPTH_LIMIT, H2H_LIMIT, RECENCY_DECAY, OFF_VENUE_WEIGHT_MULTIPLIER, VERIFIED_TEAM_ALIASES, VERIFIED_TEAM_SEARCH_TERMS, repairMojibake, normalizedTeamText, canonicalTeam, compatibleTeam, matchingFixture, utcDateWithOffset, fixtureRowsAroundKickoff, teamSearchTerms, resolveTeamCandidates, fixtureRowsForTeamCandidates, fixtureDiagnostics, resolveFixture, recentRowsForTeam, seasonRowsForTeam, summarizeForm, weightedFormProfile, summarizeH2h, knockoutStageContext, deriveFirstLegContext, restDaysContext, calendarCongestionContext, fetchConfirmedAbsences, fetchStandingsContext, stadiumContextKey, fetchVenueContext, refereeFixturesDirectoryKey, fixtureDetailWarehouseKey, refereeCardTally, refereeCardTallyBySide, fixtureDirectoryEntityKey, fetchRefereeContext, fetchWeatherContext, canonicalWarehouseTeamId, haversineDistanceKm, fetchTravelFatigueContext, venueHeadToHeadTeamHistoryKey, fetchVenueHeadToHeadContext, teamSeasonStatisticsKey, fetchTeamSeasonStatisticsContext, fetchTeamStatisticalTendencyContext, statisticalTendencyClause, marketAnalysis, fetchSharedFixtureEvidence, cachedSharedFixtureEvidence, selectionEvidence, fetchEvidenceForFixture, joinIntelligenceEvidence, buildThesis, buildRisks };
