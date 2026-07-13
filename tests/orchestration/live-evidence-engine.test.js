const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateLiveEvidence } = require('../../src/orchestration/live-evidence-engine');
const { publishabilityGate } = require('../../src/orchestration/pick-pipeline-orchestrator');

function baseEvent(overrides = {}) {
  const now = Date.now();
  return {
    eventId: 'live-1',
    homeTeam: 'Real Madrid',
    awayTeam: 'Sevilla',
    status: 'IN_PROGRESS',
    minute: 63,
    market: 'match_winner',
    selection: 'home',
    metricsSource: { mode: 'market_consensus_v1' },
    availableOdds: [
      { bookmaker: 'Bet365', decimalOdd: 2.05, quoteTimestamp: new Date(now - 30_000).toISOString() }
    ],
    liveStats: {
      timestamp: new Date(now - 20_000).toISOString(),
      home: { shots: 18, shotsOnTarget: 7, dangerousAttacks: 46, corners: 8, possession: 64, xg: 2.1 },
      away: { shots: 5, shotsOnTarget: 2, dangerousAttacks: 18, corners: 2, possession: 36, xg: 0.5 }
    },
    ...overrides
  };
}

function opportunity(overrides = {}) {
  return {
    selection: 'home',
    expectedValue: 5,
    expectedEdge: 2,
    ...overrides
  };
}

test('approves a live candidate only with fresh multi-signal dominance and no veto', () => {
  const result = evaluateLiveEvidence(baseEvent(), opportunity());
  assert.equal(result.allowed, true);
  assert.equal(result.committee.vetoes, 0);
  assert.ok(result.committee.approvals >= 3);
  assert.ok(result.facts.some(fact => fact.includes('tiros a puerta')));
});

test('devils advocate vetoes a candidate contradicted by live evidence', () => {
  const event = baseEvent({
    liveStats: {
      timestamp: new Date(Date.now() - 20_000).toISOString(),
      home: { shots: 4, shotsOnTarget: 1, dangerousAttacks: 12, corners: 1, xg: 0.3 },
      away: { shots: 16, shotsOnTarget: 6, dangerousAttacks: 41, corners: 7, xg: 1.9 }
    }
  });
  const result = evaluateLiveEvidence(event, opportunity());
  assert.equal(result.allowed, false);
  assert.ok(result.blockers.includes('LIVE_COMMITTEE_VETO'));
});

test('rejects stale live statistics even when headline numbers look strong', () => {
  const event = baseEvent();
  event.liveStats.timestamp = new Date(Date.now() - 10 * 60_000).toISOString();
  const result = evaluateLiveEvidence(event, opportunity());
  assert.equal(result.allowed, false);
  assert.ok(result.blockers.includes('LIVE_STATS_STALE'));
});

test('rejects live candidates with fewer than three observable statistical signals', () => {
  const event = baseEvent({
    liveStats: {
      timestamp: new Date(Date.now() - 20_000).toISOString(),
      home: { shots: 12 },
      away: { shots: 4 }
    }
  });
  const result = evaluateLiveEvidence(event, opportunity());
  assert.equal(result.allowed, false);
  assert.ok(result.blockers.includes('LIVE_EVIDENCE_INSUFFICIENT'));
});

test('publishability gate includes the auditable committee result', () => {
  const gate = publishabilityGate(baseEvent(), opportunity());
  assert.equal(gate.allowed, true);
  assert.equal(gate.liveEvidence.committee.members.length, 4);
  assert.equal(gate.liveEvidence.committee.members[3].id, 'devils-advocate');
});
