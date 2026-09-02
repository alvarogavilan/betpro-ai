import { readFixtureDetail } from './private-football-warehouse.js';

const MODEL = 'private-fixture-weather-context-v1';

function text(value) { return String(value ?? '').trim(); }
function canonicalFixtureId(value) { const raw = text(value); return raw.startsWith('api-football:fixture:') ? raw : `api-football:fixture:${raw}`; }
function hasContent(value) { return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0; }

// Real, per-fixture weather context -- read-only, mirrors getPrivateRefereeContext's/
// getPrivateStadiumContext's own honest-degradation contract. Weather is written ONLY by
// private-fixture-weather-backfill.js's real Open-Meteo (forecast or historical/archive) calls
// via private-football-warehouse.js's ingestFixtureWeather()/mergeFixtureDetail(); this function
// never calls a provider itself and never fabricates a value -- a fixture whose weather has not
// yet been backfilled (no coordinates known for its venue yet, outside the backfill lane's
// relevant time window, or a real Open-Meteo lookup that has not run/succeeded yet) simply
// returns available:false with an honest reason, same as every other context module here.
export async function getPrivateFixtureWeatherContext(env, rawFixtureId) {
  const id = text(rawFixtureId);
  if (!id) return { model: MODEL, available: false, reason: 'FIXTURE_ID_REQUIRED' };
  const canonicalId = canonicalFixtureId(id);
  const detail = await readFixtureDetail(env, id);
  if (!detail) return { model: MODEL, available: false, fixtureId: canonicalId, reason: 'FIXTURE_NOT_YET_INGESTED' };
  const weather = hasContent(detail.weather) ? detail.weather : null;
  if (!weather) return { model: MODEL, available: false, fixtureId: canonicalId, reason: 'WEATHER_NOT_YET_AVAILABLE' };
  return { model: MODEL, available: true, fixtureId: canonicalId, ...weather };
}

export { MODEL };
export default { getPrivateFixtureWeatherContext };
