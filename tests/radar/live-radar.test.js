const test = require('node:test');
const assert = require('node:assert/strict');

const { runLiveRadar, RadarEngine, RADAR_STATES } = require('../../src/radar/live-radar');
const { canTransition } = require('../../src/radar/radar-engine');

class MemoryKv {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.has(key) ? this.map.get(key) : null; }
  async put(key, value) { this.map.set(key, value); }
}

function engine(kv = new MemoryKv()) {
  return new RadarEngine({
    kv,
    clock: () => new Date('2026-07-12T12:00:00.000Z')
  });
}

test('state machine allows only documented transitions', () => {
  assert.equal(canTransition(null, RADAR_STATES.IGNORED), true);
  assert.equal(canTransition(RADAR_STATES.IGNORED, RADAR_STATES.WATCH), true);
  assert.equal(canTransition(RADAR_STATES.WATCH, RADAR_STATES.ANALYZE), true);
  assert.equal(canTransition(RADAR_STATES.ANALYZE, RADAR_STATES.OPPORTUNITY), true);
  assert.equal(canTransition(RADAR_STATES.OPPORTUNITY, RADAR_STATES.WATCH), true);
  assert.equal(canTransition(RADAR_STATES.WATCH, RADAR_STATES.IGNORED), true);
});

test('state machine rejects illegal jumps', () => {
  assert.equal(canTransition(RADAR_STATES.IGNORED, RADAR_STATES.ANALYZE), false);
  assert.equal(canTransition(RADAR_STATES.IGNORED, RADAR_STATES.OPPORTUNITY), false);
  assert.equal(canTransition(RADAR_STATES.WATCH, RADAR_STATES.OPPORTUNITY), false);
  assert.equal(canTransition(RADAR_STATES.OPPORTUNITY, RADAR_STATES.IGNORED), false);
});

test('classifier uses existing match signals and never publishes', async () => {
  const kv = new MemoryKv();
  const radar = engine(kv);
  const result = await radar.classify({ eventId: 101, live: true, confidence: 20 }, { requestId: 'req-1' });

  assert.equal(result.eventId, '101');
  assert.equal(result.currentState, RADAR_STATES.WATCH);
  assert.equal(result.previousState, null);
  assert.deepEqual(result.reasonCodes, ['EXISTING_LIVE_MATCH_SIGNAL']);
  assert.equal(result.updatedAt, '2026-07-12T12:00:00.000Z');
  assert.equal(result.confidence, 20);
  assert.equal(result.risk, 'UNKNOWN');
  assert.equal(result.requiresHumanApproval, true);
});

test('engine persists state and transition history with requestId', async () => {
  const kv = new MemoryKv();
  const radar = engine(kv);

  await radar.classify({ eventId: 'persist-1', live: true }, { requestId: 'req-a' });
  const state = await radar.getState('persist-1');
  const transitions = await radar.getTransitions('persist-1');

  assert.equal(state.currentState, RADAR_STATES.WATCH);
  assert.equal(transitions.length, 1);
  assert.deepEqual(transitions[0], {
    eventId: 'persist-1',
    previousState: null,
    newState: RADAR_STATES.WATCH,
    reasonCodes: ['EXISTING_LIVE_MATCH_SIGNAL'],
    timestamp: '2026-07-12T12:00:00.000Z',
    requestId: 'req-a'
  });
});

test('engine prevents persisted illegal transitions', async () => {
  const kv = new MemoryKv();
  const radar = engine(kv);

  await radar.applyClassification({ eventId: 'illegal-1', currentState: RADAR_STATES.IGNORED, reasonCodes: ['NO_EXISTING_SIGNAL'] });
  await assert.rejects(
    () => radar.applyClassification({ eventId: 'illegal-1', currentState: RADAR_STATES.OPPORTUNITY, reasonCodes: ['EXISTING_OPPORTUNITY_SIGNAL'] }),
    /Illegal radar transition: IGNORED -> OPPORTUNITY/
  );
});

test('regression: OPPORTUNITY always requires human approval', async () => {
  const kv = new MemoryKv();
  const radar = engine(kv);

  await radar.applyClassification({ eventId: 'opp-1', currentState: RADAR_STATES.WATCH, reasonCodes: ['EXISTING_LIVE_MATCH_SIGNAL'] });
  await radar.applyClassification({ eventId: 'opp-1', currentState: RADAR_STATES.ANALYZE, reasonCodes: ['EXISTING_ANALYZE_SIGNAL'], confidence: 60 });
  const result = await radar.applyClassification({ eventId: 'opp-1', currentState: RADAR_STATES.OPPORTUNITY, reasonCodes: ['EXISTING_OPPORTUNITY_SIGNAL'], confidence: 90, risk: 'LOW' });

  assert.equal(result.currentState, RADAR_STATES.OPPORTUNITY);
  assert.equal(result.requiresHumanApproval, true);
});

test('compatibility: runLiveRadar accepts existing score and id fields', async () => {
  const kv = new MemoryKv();
  const radar = engine(kv);
  const output = await runLiveRadar([{ id: 7, score: 10 }], { engine: radar, requestId: 'req-compat' });

  assert.equal(output.ok, true);
  assert.equal(output.count, 1);
  assert.equal(output.results[0].eventId, '7');
  assert.equal(output.results[0].currentState, RADAR_STATES.WATCH);
});
