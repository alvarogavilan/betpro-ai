// Real shadow-observation ledger for shots/SoT (total and team-scoped) independent-model
// predictions. Every shots-family market is forced SHADOW_ONLY (see
// sporting-probability-model-v3.js) -- nothing here is ever published or promoted. This exists
// so the real predictions the model already computes are not thrown away: each one is persisted
// with its exact Bet365 quote, line, probability, EV and evidence snapshot at prediction time,
// then later joined against the real settled outcome (final shots/SoT actually recorded for that
// fixture) once the match completes -- giving shots-model-calibration.js (and any future
// analysis) a genuine, growing record of model-vs-outcome pairs to measure hit rate, EV
// realized-vs-expected, and calibration against, without any fabricated data.
const sporting = require('./sporting-probability-model.js');
const { readFixtureDetail } = require('./private-football-warehouse.js');

const INDEX_KEY = 'intelligence:shots-shadow-observations:index:v1';
const RECORD_PREFIX = 'intelligence:shots-shadow-observations:record:v1:';
const MAX_INDEX_ROWS = 5000;
const TTL_SECONDS = 180 * 24 * 60 * 60;
const SHOTS_FAMILIES = new Set(['total_shots', 'shots_on_target', 'team_shots', 'team_shots_on_target']);
const STAT_LABEL_BY_FAMILY = { total_shots: 'Total Shots', shots_on_target: 'Shots on Goal', team_shots: 'Total Shots', team_shots_on_target: 'Shots on Goal' };

function text(value) { return String(value ?? '').trim(); }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function safeId(value) { return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g, '-').replace(/^-+|-+$/g, ''); }
function store(env) { return env?.LIVE_KV || null; }
async function readJson(kv, key) { try { const raw = await kv?.get?.(key); return raw ? JSON.parse(raw) : null; } catch { return null; } }
async function putJson(kv, key, value) { if (!kv?.put) return false; await kv.put(key, JSON.stringify(value), { expirationTtl: TTL_SECONDS }); return true; }

function recordIdFor(event = {}) {
  return safeId([text(event.eventId), text(event.family), text(event.team), text(event.selection), text(event.line), text(event.period || 'full_match')].join('|'));
}

// Called from a real async pipeline stage (runFeedPickPipeline, which has env) with the raw
// post-model event objects orchestratePickPipeline now exposes via rawEvents. Only ever persists
// an event this session's own model actually computed a real probability for
// (shadowOnly===true implies applyIndependentModel ran successfully) -- never a fabricated row.
async function persistShotsShadowObservation(env = {}, event = {}, nowMs = Date.now()) {
  const kv = store(env); if (!kv?.put) return { ok: false, reason: 'SHOTS_SHADOW_STORE_UNAVAILABLE' };
  const family = text(event.family); if (!SHOTS_FAMILIES.has(family) || event.shadowOnly !== true) return { ok: false, reason: 'NOT_A_SHOTS_SHADOW_EVENT' };
  const eventId = text(event.eventId); if (!eventId) return { ok: false, reason: 'EVENT_ID_REQUIRED' };
  const recordId = recordIdFor(event); if (!recordId) return { ok: false, reason: 'RECORD_ID_REQUIRED' };
  const key = `${RECORD_PREFIX}${recordId}`;
  const existing = await readJson(kv, key);
  if (existing?.settlement) return { ok: true, recordId, persisted: false, alreadySettled: true };
  const model = event?.consensusTrace?.independentModel || null;
  const bet365Odd = finite(event?.bet365Reference?.decimalOdd) || finite((Array.isArray(event.availableOdds) ? event.availableOdds : []).find(item => text(item?.bookmaker).toLowerCase() === 'bet365')?.decimalOdd);
  const record = {
    schemaVersion: 1, recordId, eventId, family, team: text(event.team) || null, selection: text(event.selection), line: finite(event.line), period: text(event.period || 'full_match'),
    competition: text(event.competition) || null, homeTeam: text(event.homeTeam) || null, awayTeam: text(event.awayTeam) || null, kickoff: text(event.kickoff || event.startTime) || null,
    predictedAt: existing?.predictedAt || new Date(nowMs).toISOString(), lastObservedAt: new Date(nowMs).toISOString(),
    bet365Odd, modelProbabilityPct: finite(event.modelProbabilityPct), fairOdd: finite(event.fairOdd), expectedValue: finite(event.expectedValue), expectedEdge: finite(event.expectedEdge),
    modelVersion: 'sporting-probability-model-v3', modelState: sporting.SHOTS_MODEL_STATE,
    evidenceSnapshot: model ? { modelKind: model.modelKind, opponentAdjusted: model.opponentAdjusted === true, homeEffectiveSampleSize: model.homeEffectiveSampleSize ?? null, awayEffectiveSampleSize: model.awayEffectiveSampleSize ?? null, sportingPointProbabilityPct: model.sportingPointProbabilityPct ?? null, calibrationReservePct: model.calibrationReservePct ?? null } : null,
    settlement: existing?.settlement || null
  };
  await putJson(kv, key, record);
  const index = await readJson(kv, INDEX_KEY), rows = Array.isArray(index?.rows) ? index.rows : [];
  const nextRows = [{ recordId, eventId, family, settled: false, predictedAt: record.predictedAt }, ...rows.filter(row => row.recordId !== recordId)].slice(0, MAX_INDEX_ROWS);
  await putJson(kv, INDEX_KEY, { schemaVersion: 1, updatedAt: new Date(nowMs).toISOString(), rows: nextRows });
  return { ok: true, recordId, persisted: true };
}

async function findTeamBlock(statisticsRows, teamNameOrId) {
  const target = text(teamNameOrId).toLowerCase();
  return (Array.isArray(statisticsRows) ? statisticsRows : []).find(block => text(block?.team?.name).toLowerCase() === target) || null;
}
function statValue(block, label) { if (!block) return null; const entry = (Array.isArray(block?.statistics) ? block.statistics : []).find(item => text(item?.type).toLowerCase() === label.toLowerCase()); return entry ? finite(entry.value) : null; }

// Joins each not-yet-settled shadow observation against the real settled fixture outcome (final
// Total Shots / Shots on Goal for both teams, already ingested by the normal warehouse/mirror
// pipeline) -- never invents a result; a fixture whose real statistics aren't ingested yet is
// simply left unsettled for the next run.
async function settleShotsShadowObservations(env = {}, { maxRecords = 200, nowMs = Date.now() } = {}) {
  const kv = store(env); if (!kv?.get) return { ok: false, reason: 'SHOTS_SHADOW_STORE_UNAVAILABLE', settledThisRun: 0 };
  const index = await readJson(kv, INDEX_KEY), rows = Array.isArray(index?.rows) ? index.rows.filter(row => !row.settled) : [];
  let settledThisRun = 0;
  const updatedRows = Array.isArray(index?.rows) ? [...index.rows] : [];
  for (const row of rows.slice(0, Math.max(1, Math.min(1000, Number(maxRecords) || 200)))) {
    const key = `${RECORD_PREFIX}${row.recordId}`, record = await readJson(kv, key); if (!record || record.settlement) continue;
    const detail = await readFixtureDetail(env, record.eventId).catch(() => null);
    const statLabel = STAT_LABEL_BY_FAMILY[record.family] || 'Total Shots';
    const isTeamFamily = record.family === 'team_shots' || record.family === 'team_shots_on_target';
    let actualValue = null;
    if (isTeamFamily) {
      const teamBlock = await findTeamBlock(detail?.statistics, record.team);
      actualValue = statValue(teamBlock, statLabel);
    } else {
      const homeBlock = await findTeamBlock(detail?.statistics, record.homeTeam), awayBlock = await findTeamBlock(detail?.statistics, record.awayTeam);
      const homeValue = statValue(homeBlock, statLabel), awayValue = statValue(awayBlock, statLabel);
      actualValue = (homeValue !== null && awayValue !== null) ? homeValue + awayValue : null;
    }
    if (actualValue === null || record.line === null) continue;
    const outcomeOver = actualValue > record.line ? 'over' : actualValue < record.line ? 'under' : 'push';
    const hit = outcomeOver === 'push' ? null : (outcomeOver === record.selection);
    const settlement = { settledAt: new Date(nowMs).toISOString(), actualValue, outcomeOver, hit, realizedReturn: hit === null ? 0 : hit ? (record.bet365Odd || 0) - 1 : -1 };
    await putJson(kv, key, { ...record, settlement });
    const rowIndex = updatedRows.findIndex(item => item.recordId === row.recordId);
    if (rowIndex >= 0) updatedRows[rowIndex] = { ...updatedRows[rowIndex], settled: true, settledAt: settlement.settledAt };
    settledThisRun += 1;
  }
  if (settledThisRun > 0) await putJson(kv, INDEX_KEY, { schemaVersion: 1, updatedAt: new Date(nowMs).toISOString(), rows: updatedRows });
  return { ok: true, settledThisRun, remainingUnsettled: rows.length - settledThisRun };
}

async function readShotsShadowSummary(env = {}) {
  const kv = store(env); if (!kv?.get) return null;
  const index = await readJson(kv, INDEX_KEY), rows = Array.isArray(index?.rows) ? index.rows : [];
  const records = await Promise.all(rows.map(row => readJson(kv, `${RECORD_PREFIX}${row.recordId}`)));
  const byFamily = {};
  for (const family of SHOTS_FAMILIES) {
    const familyRecords = records.filter(record => record?.family === family);
    const settled = familyRecords.filter(record => record?.settlement && record.settlement.hit !== null);
    const wins = settled.filter(record => record.settlement.hit === true).length;
    const expectedEvSum = familyRecords.reduce((sum, record) => sum + (finite(record.expectedValue) || 0), 0);
    const realizedReturnSum = settled.reduce((sum, record) => sum + (finite(record.settlement.realizedReturn) || 0), 0);
    byFamily[family] = { generated: familyRecords.length, settled: settled.length, hitRate: settled.length ? Number((wins / settled.length).toFixed(4)) : null, expectedEvAvgPct: familyRecords.length ? Number((expectedEvSum / familyRecords.length).toFixed(3)) : null, realizedRoi: settled.length ? Number((realizedReturnSum / settled.length).toFixed(4)) : null };
  }
  return { schemaVersion: 1, generatedAt: new Date().toISOString(), totalGenerated: records.length, totalSettled: records.filter(record => record?.settlement).length, byFamily };
}

module.exports = { INDEX_KEY, RECORD_PREFIX, SHOTS_FAMILIES, persistShotsShadowObservation, settleShotsShadowObservations, readShotsShadowSummary };
