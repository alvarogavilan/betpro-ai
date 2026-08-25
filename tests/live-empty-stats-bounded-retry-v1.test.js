const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function loadModule() {
  sequence += 1;
  return import(`../src/operations/live-radar-verified-scan.js?empty-stats-retry=${sequence}`);
}

function response(data) {
  return new Response(JSON.stringify({ response: data, errors: {} }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });
}

function rateLimitedResponse() {
  return new Response(JSON.stringify({ response: [], errors: { rateLimit: 'Too many requests.' } }), {
    status: 200,
    headers: { 'content-type': 'application/json', 'retry-after': '60' }
  });
}

async function directRequestRows({ url, headers, fetchImpl, onResponse }) {
  const providerResponse = await fetchImpl(url, { headers });
  if (typeof onResponse === 'function') onResponse(providerResponse);
  const payload = await providerResponse.json();
  if (!providerResponse.ok || (payload?.errors && Object.keys(payload.errors).length)) {
    const detail = JSON.stringify(payload?.errors || {});
    const error = new Error(`api_football_error_${detail}`);
    error.rateLimited = providerResponse.status === 429 || /too many requests|rate.?limit|requests per minute/i.test(detail);
    throw error;
  }
  return Array.isArray(payload?.response) ? payload.response : [];
}

function stats() {
  return [
    { team: { id: 1, name: 'Alpha' }, statistics: [{ type: 'Shots on Goal', value: 6 }, { type: 'Total Shots', value: 13 }, { type: 'Corner Kicks', value: 7 }] },
    { team: { id: 2, name: 'Beta' }, statistics: [{ type: 'Shots on Goal', value: 2 }, { type: 'Total Shots', value: 5 }, { type: 'Corner Kicks', value: 2 }] }
  ];
}

function baseEvent(fixtureId = 1212) {
  return {
    events: [{
      fixtureId,
      homeTeamId: 1,
      homeTeam: 'Alpha',
      awayTeamId: 2,
      awayTeam: 'Beta',
      scoreline: '0-0',
      status: '2H',
      minute: 61,
      statisticsError: 'LIVE_STATS_EMPTY',
      radar: { blockers: ['LIVE_STATS_MISSING'], recommendedMarkets: [] }
    }]
  };
}

test('retries exactly once when an eligible Bet365 fixture has one transient empty statistics response', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  let calls = 0;
  const fetchImpl = async url => {
    assert.match(url, /fixtures\/statistics\?fixture=1212/);
    calls += 1;
    return calls === 1 ? response([]) : response(stats());
  };

  const result = await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY: 'bounded-retry-key' },
    baseEvent(),
    { 1212: { eventId: 'bet365-event' } },
    { fetchImpl, requestRows: directRequestRows, requireBet365Match: true, statisticsRecoveryLimit: 1, emptyStatisticsAttempts: 2 }
  );

  assert.equal(calls, 2);
  assert.equal(result.diagnostics.emptyStatisticsAttemptsPerFixture, 2);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries, [{ fixtureId: 1212, fromAttempt: 1, toAttempt: 2, reason: 'LIVE_STATS_EMPTY' }]);
  assert.deepEqual(result.diagnostics.failed, []);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds, [1212]);
  assert.equal(result.events[0].statisticsError, null);
});

test('fails closed after two empty responses and never exceeds the hard cap', async () => {
  const { recoverMatchedFixtureStatistics, emptyStatisticsAttempts } = await loadModule();
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return response([]); };

  const result = await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY: 'bounded-empty-key' },
    baseEvent(),
    { 1212: { eventId: 'bet365-event' } },
    { fetchImpl, requestRows: directRequestRows, requireBet365Match: true, statisticsRecoveryLimit: 1, emptyStatisticsAttempts: 99 }
  );

  assert.equal(emptyStatisticsAttempts({ emptyStatisticsAttempts: 99 }), 2);
  assert.equal(calls, 2);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries, [{ fixtureId: 1212, fromAttempt: 1, toAttempt: 2, reason: 'LIVE_STATS_EMPTY' }]);
  assert.deepEqual(result.diagnostics.failed, [{ fixtureId: 1212, stage: 'statistics', attempt: 2, error: 'LIVE_STATS_EMPTY' }]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds, []);
  assert.equal(result.events[0].statisticsError, 'LIVE_STATS_EMPTY');
});

test('does not retry after a provider rate limit', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return rateLimitedResponse(); };

  const result = await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY: 'bounded-rate-limit-key' },
    baseEvent(),
    { 1212: { eventId: 'bet365-event' } },
    { fetchImpl, requestRows: directRequestRows, requireBet365Match: true, statisticsRecoveryLimit: 1, emptyStatisticsAttempts: 2 }
  );

  assert.equal(calls, 1);
  assert.equal(result.diagnostics.stoppedAfterRateLimit, true);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries, []);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds, []);
});
