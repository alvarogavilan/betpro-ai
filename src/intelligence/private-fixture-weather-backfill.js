import { memoryStore } from '../services/memory-service.js';
import { ingestFixtureWeather, readFixtureDetail, readSeasonFixturePartition, PRIVATE_FOOTBALL_WAREHOUSE } from './private-football-warehouse.js';
import { getPrivateStadiumContext } from './private-stadium-context.js';
import { CATALOG_KEY } from './private-football-warehouse-backfill.js';
import { flatCatalogTargets } from './private-venue-altitude-backfill.js';

const MODEL = 'private-fixture-weather-backfill-v1';
const STATE_KEY = `${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}fixture-weather-backfill:state`;
const DEFAULT_MAX_REQUESTS_PER_CYCLE = 5;
const MAX_MAX_REQUESTS_PER_CYCLE = 10;
// How many already-known league/season targets get scanned per cycle for fixtures newly inside
// the weather-relevant window. Zero real HTTP cost (readSeasonFixturePartition is a plain KV
// read of data the season-fixtures lane already ingested for free) -- bounded purely to keep a
// single cron tick's CPU/latency small, matching private-venue-altitude-backfill.js's own
// DISCOVERY_BATCH.
const DISCOVERY_BATCH = 15;
// Weather is only meaningfully forecastable/observable close to kickoff -- unlike venue
// altitude (a fixed physical property, discovered once ever), a fixture 6 months away has no
// real weather to report yet, and Open-Meteo's free forecast endpoint itself only covers roughly
// two weeks ahead. WINDOW_BEFORE_MS also lets a fixture that only just finished (and has not yet
// been converted from a pre-match forecast to the real post-match historical reading) get picked
// back up by discovery.
const WINDOW_BEFORE_MS = 3 * 24 * 3600 * 1000;
const WINDOW_AFTER_MS = 5 * 24 * 3600 * 1000;
// Once a fixture's kickoff (plus this grace period, for a match that overran) is in the past,
// its real weather is a historical fact -- fetched once from the archive endpoint and never
// refetched (the real reading cannot change). Before that, only a forecast exists, which gets
// more accurate the closer to kickoff it is fetched, so it is allowed to refresh on this cadence
// until the match is actually over.
const PAST_GRACE_MS = 3 * 3600 * 1000;
const FORECAST_REFRESH_MS = 6 * 3600 * 1000;
const FORECAST_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
// Open-Meteo's separate historical/archive endpoint (ERA5 reanalysis) -- the documented,
// real path for a date that has already occurred, distinct from the forecast endpoint above
// which only covers upcoming/current dates.
const ARCHIVE_BASE_URL = 'https://archive-api.open-meteo.com/v1/archive';
// temperature_2m/precipitation/wind_speed_10m/wind_direction_10m are Open-Meteo's own documented
// hourly variable names (https://open-meteo.com/en/docs, https://open-meteo.com/en/docs/historical-weather-api).
// This sandbox's outbound network policy blocks open-meteo.com entirely (confirmed via the agent
// proxy's own status endpoint: "gateway answered 403 to CONNECT" for api.open-meteo.com), so
// these exact field names could NOT be re-verified against a live response from here -- flagged
// explicitly in the PR description, same honesty this repo already applies to
// api.open-elevation.com in private-venue-altitude-backfill.js. Defaults to km/h for wind speed
// and Celsius for temperature (Open-Meteo's own defaults when no unit override is requested),
// matching this warehouse's own ingestFixtureWeather test fixture field names (temperatureC,
// windKph, precipitationMm).
const HOURLY_VARIABLES = 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m';
const FORECAST_TIMEOUT_MS = 6000;
const ARCHIVE_TIMEOUT_MS = 8000;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function numeric(value) { const n = Number(value); return Number.isFinite(n) ? n : null; }
function bool(value) { return text(value).toLowerCase() === 'true'; }
function enabled(env = {}) { return bool(env.BETPRO_PRIVATE_FIXTURE_WEATHER_BACKFILL_ENABLED); }
function boundedBudget(value, fallback = DEFAULT_MAX_REQUESTS_PER_CYCLE) { const n = Math.floor(Number(value)); return Math.max(1, Math.min(MAX_MAX_REQUESTS_PER_CYCLE, Number.isFinite(n) ? n : fallback)); }
function maxRequests(env = {}) { return boundedBudget(env.BETPRO_PRIVATE_FIXTURE_WEATHER_BACKFILL_MAX_REQUESTS_PER_CYCLE, DEFAULT_MAX_REQUESTS_PER_CYCLE); }
async function readJson(store, keyValue, fallback = null) { if (!store?.get) return fallback; try { const raw = await store.get(keyValue); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
async function writeJson(store, keyValue, value) { if (!store?.put) return false; await store.put(keyValue, JSON.stringify(value)); return true; }
function initialState() { return { model: MODEL, discoveryCursor: 0, queue: [], completed: 0, totalRequests: 0, lastRunAt: null, lastError: null }; }

// Real, keyless, free public HTTP API -- never a provider requiring a key/budget of our own.
// Defensive: bounded timeout and any failure (network, timeout, malformed body) resolves to
// null rather than throwing, exactly like private-venue-altitude-backfill.js's own
// fetchJsonExternal -- a flaky third-party service degrades this fixture's weather to
// "not available" instead of breaking the whole backfill cycle.
async function fetchJsonExternal(url, options = {}, timeoutMs = FORECAST_TIMEOUT_MS) {
  const fetchImpl = options.fetchImpl || fetch;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchImpl(url, controller ? { headers: { accept: 'application/json' }, signal: controller.signal } : { headers: { accept: 'application/json' } });
    if (!response?.ok) throw new Error(`http_${response?.status || 'unknown'}`);
    return await response.json();
  } finally { if (timer) clearTimeout(timer); }
}

async function fetchOpenMeteoHourly(lat, lon, dateStr, useArchive, options = {}) {
  const base = useArchive ? ARCHIVE_BASE_URL : FORECAST_BASE_URL;
  const url = new URL(base);
  url.searchParams.set('latitude', lat);
  url.searchParams.set('longitude', lon);
  url.searchParams.set('start_date', dateStr);
  url.searchParams.set('end_date', dateStr);
  url.searchParams.set('hourly', HOURLY_VARIABLES);
  url.searchParams.set('timezone', 'UTC');
  try { return await fetchJsonExternal(url.toString(), options, useArchive ? ARCHIVE_TIMEOUT_MS : FORECAST_TIMEOUT_MS); }
  catch (_) { return null; }
}

// Picks the single real hourly reading closest to kickoff -- never interpolated/averaged/
// invented. Returns null (never a partially-fabricated reading) when the response carries no
// usable time series at all.
function nearestHourlyReading(hourly, kickoffMs) {
  const times = list(hourly?.time);
  if (!times.length) return null;
  let bestIndex = -1, bestDiffMs = Infinity;
  times.forEach((value, index) => {
    const ms = Date.parse(text(value));
    if (!Number.isFinite(ms)) return;
    const diff = Math.abs(ms - kickoffMs);
    if (diff < bestDiffMs) { bestDiffMs = diff; bestIndex = index; }
  });
  if (bestIndex < 0) return null;
  return {
    observedAt: times[bestIndex],
    temperatureC: numeric(hourly?.temperature_2m?.[bestIndex]),
    precipitationMm: numeric(hourly?.precipitation?.[bestIndex]),
    windKph: numeric(hourly?.wind_speed_10m?.[bestIndex]),
    windDirectionDeg: numeric(hourly?.wind_direction_10m?.[bestIndex])
  };
}

// Zero-cost discovery (pure KV read of an already-ingested season-fixtures partition): every
// real fixture in this partition whose real kickoff date falls inside the weather-relevant
// window and which has a real venue id already attached by the warehouse's own fixture
// ingestion. Never invents a kickoff or venue -- a fixture missing either is simply skipped.
function discoverWeatherTargetsFromPartition(partition, nowMs, windowBeforeMs = WINDOW_BEFORE_MS, windowAfterMs = WINDOW_AFTER_MS) {
  const targets = [];
  for (const item of list(partition?.items)) {
    if (!item?.canonicalId || !item?.venueId || !item?.date) continue;
    const kickoffMs = Date.parse(item.date);
    if (!Number.isFinite(kickoffMs)) continue;
    if (kickoffMs < nowMs - windowBeforeMs || kickoffMs > nowMs + windowAfterMs) continue;
    targets.push({ fixtureId: item.canonicalId, venueId: item.venueId, kickoffIso: item.date, kickoffMs });
  }
  return targets;
}

// Whether this fixture's currently-stored weather (if any) still needs a real (re)fetch.
// A historical (post-match, archive-sourced) reading is a fixed real fact and never refetched.
// A forecast is allowed to refresh (getting more accurate as kickoff approaches) until the match
// should be over, at which point it is refetched ONE more time from the archive endpoint to
// replace the pre-match estimate with the real observed conditions.
function needsWeatherFetch(weather, kickoffMs, nowMs) {
  if (!weather || typeof weather !== 'object' || !Object.keys(weather).length) return true;
  if (weather.mode === 'historical') return false;
  if (kickoffMs + PAST_GRACE_MS < nowMs) return true;
  const fetchedAtMs = Date.parse(text(weather.fetchedAt));
  if (!Number.isFinite(fetchedAtMs)) return true;
  return nowMs - fetchedAtMs >= FORECAST_REFRESH_MS;
}

export async function runPrivateFixtureWeatherBackfillStep(env = {}, options = {}) {
  if (!enabled(env)) return { ok: true, skipped: true, reason: 'PRIVATE_FIXTURE_WEATHER_BACKFILL_DISABLED', requests: 0 };
  const store = memoryStore(env); if (!store?.get || !store?.put) return { ok: false, skipped: true, reason: 'WAREHOUSE_KV_MISSING', requests: 0 };
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const budget = options.maxRequests === undefined ? maxRequests(env) : boundedBudget(options.maxRequests, DEFAULT_MAX_REQUESTS_PER_CYCLE);
  const catalog = await readJson(store, CATALOG_KEY, null);
  if (!catalog) return { ok: true, skipped: true, reason: 'WAREHOUSE_CATALOG_NOT_READY', requests: 0 };
  const targets = flatCatalogTargets(catalog);
  const state = { ...initialState(), ...await readJson(store, STATE_KEY, {}) };
  const queue = list(state.queue);
  let requests = 0;

  if (targets.length) {
    let cursor = Math.max(0, Math.floor(Number(state.discoveryCursor)) || 0) % targets.length;
    const batch = Math.max(1, Math.min(DISCOVERY_BATCH, targets.length));
    const queuedFixtureIds = new Set(queue.map(item => item.fixtureId));
    for (let i = 0; i < batch; i += 1) {
      const target = targets[cursor];
      const partition = await readSeasonFixturePartition(env, target.leagueId, target.season);
      for (const candidate of discoverWeatherTargetsFromPartition(partition, nowMs)) {
        if (queuedFixtureIds.has(candidate.fixtureId)) continue;
        const existing = await readFixtureDetail(env, candidate.fixtureId);
        if (!needsWeatherFetch(existing?.weather, candidate.kickoffMs, nowMs)) continue;
        queuedFixtureIds.add(candidate.fixtureId);
        queue.push(candidate);
      }
      cursor = (cursor + 1) % targets.length;
    }
    state.discoveryCursor = cursor;
  }

  const completedFixtures = [];
  while (requests < budget && queue.length) {
    const task = queue[0];
    try {
      const venue = await getPrivateStadiumContext(env, task.venueId);
      const coordinates = venue?.coordinates;
      if (!coordinates || coordinates.lat === null || coordinates.lon === null || coordinates.lat === undefined || coordinates.lon === undefined) {
        // No real coordinates for this venue yet (private-venue-altitude-backfill.js has not
        // resolved it, or resolution failed) -- never a request spent guessing a location.
        queue.shift();
        completedFixtures.push({ fixtureId: task.fixtureId, outcome: 'VENUE_COORDINATES_UNAVAILABLE' });
        continue;
      }
      const useArchive = task.kickoffMs + PAST_GRACE_MS < nowMs;
      const dateStr = new Date(task.kickoffMs).toISOString().slice(0, 10);
      const payload = await fetchOpenMeteoHourly(coordinates.lat, coordinates.lon, dateStr, useArchive, options);
      requests += 1;
      const reading = nearestHourlyReading(payload?.hourly, task.kickoffMs);
      if (!reading) {
        queue.shift();
        completedFixtures.push({ fixtureId: task.fixtureId, outcome: 'WEATHER_LOOKUP_FAILED' });
        continue;
      }
      await ingestFixtureWeather(env, task.fixtureId, {
        ...reading,
        mode: useArchive ? 'historical' : 'forecast',
        provider: useArchive ? 'archive-api.open-meteo.com' : 'api.open-meteo.com',
        venueId: task.venueId,
        kickoff: new Date(task.kickoffMs).toISOString(),
        fetchedAt: new Date(nowMs).toISOString()
      }, { source: 'open-meteo', fetchedAt: new Date(nowMs).toISOString() });
      queue.shift();
      completedFixtures.push({ fixtureId: task.fixtureId, outcome: useArchive ? 'HISTORICAL_WEATHER_RESOLVED' : 'FORECAST_WEATHER_RESOLVED' });
    } catch (error) {
      requests += 1;
      queue.push(queue.shift());
      state.lastError = { message: text(error?.message || error), fixtureId: task.fixtureId, at: new Date(nowMs).toISOString() };
      if (error?.rateLimited || /rate.?limit|quota|cooldown/i.test(text(error?.message))) break;
    }
  }

  const next = { model: MODEL, discoveryCursor: state.discoveryCursor, queue, completed: Number(state.completed || 0) + completedFixtures.length, totalRequests: Number(state.totalRequests || 0) + requests, lastRunAt: new Date(nowMs).toISOString(), lastError: state.lastError || null };
  await writeJson(store, STATE_KEY, next);
  return { ok: true, model: MODEL, requests, budget, pendingFixtures: queue.length, completedFixtures, discoveryCursor: next.discoveryCursor, totalCompleted: next.completed };
}

export async function getPrivateFixtureWeatherBackfillState(env = {}) { const store = memoryStore(env); if (!store) return { model: MODEL, available: false }; return readJson(store, STATE_KEY, { model: MODEL, available: true, ...initialState() }); }

export { MODEL, STATE_KEY, DEFAULT_MAX_REQUESTS_PER_CYCLE, MAX_MAX_REQUESTS_PER_CYCLE, DISCOVERY_BATCH, WINDOW_BEFORE_MS, WINDOW_AFTER_MS, PAST_GRACE_MS, FORECAST_REFRESH_MS, HOURLY_VARIABLES, enabled, maxRequests, boundedBudget, discoverWeatherTargetsFromPartition, needsWeatherFetch, nearestHourlyReading, fetchOpenMeteoHourly };
export default { runPrivateFixtureWeatherBackfillStep, getPrivateFixtureWeatherBackfillState };
