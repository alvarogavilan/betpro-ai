const { RADAR_STATES, createRadarResult } = require('./radar-result');
const { classifyMatch } = require('./radar-classifier');

const ALLOWED_TRANSITIONS = Object.freeze({
  [RADAR_STATES.IGNORED]: new Set([RADAR_STATES.WATCH]),
  [RADAR_STATES.WATCH]: new Set([RADAR_STATES.ANALYZE, RADAR_STATES.IGNORED]),
  [RADAR_STATES.ANALYZE]: new Set([RADAR_STATES.OPPORTUNITY]),
  [RADAR_STATES.OPPORTUNITY]: new Set([RADAR_STATES.WATCH])
});

function isValidState(state) {
  return Object.prototype.hasOwnProperty.call(RADAR_STATES, state);
}

function canTransition(previousState, nextState) {
  if (!previousState || previousState === nextState) return true;
  return Boolean(ALLOWED_TRANSITIONS[previousState] && ALLOWED_TRANSITIONS[previousState].has(nextState));
}

function kvKey(eventId) {
  return `radar:event:${eventId}`;
}

function historyKey(eventId) {
  return `radar:event:${eventId}:transitions`;
}

async function readJson(kv, key, fallback) {
  if (!kv) return fallback;
  const raw = await kv.get(key);
  return raw ? JSON.parse(raw) : fallback;
}

async function writeJson(kv, key, value) {
  if (!kv) return;
  await kv.put(key, JSON.stringify(value));
}

class RadarEngine {
  constructor(options) {
    this.kv = options && options.kv;
    this.clock = options && options.clock ? options.clock : () => new Date();
    this.logger = options && options.logger ? options.logger : null;
  }

  async classify(match, context) {
    const classified = classifyMatch(match);
    return this.applyClassification(classified, context || {});
  }

  async applyClassification(classified, context) {
    context = context || {};
    if (!classified || !classified.eventId) throw new Error('eventId is required');
    if (!isValidState(classified.currentState)) throw new Error(`Invalid radar state: ${classified.currentState}`);

    const previous = await readJson(this.kv, kvKey(classified.eventId), null);
    const previousState = previous ? previous.currentState : null;
    if (!canTransition(previousState, classified.currentState)) {
      throw new Error(`Illegal radar transition: ${previousState} -> ${classified.currentState}`);
    }

    const updatedAt = this.clock().toISOString();
    const result = createRadarResult({ ...classified, previousState, updatedAt });
    await writeJson(this.kv, kvKey(result.eventId), result);

    if (previousState !== result.currentState) {
      const transition = {
        eventId: result.eventId,
        previousState,
        newState: result.currentState,
        reasonCodes: result.reasonCodes,
        timestamp: updatedAt,
        requestId: context.requestId || null
      };
      const history = await readJson(this.kv, historyKey(result.eventId), []);
      history.push(transition);
      await writeJson(this.kv, historyKey(result.eventId), history);
      if (this.logger && typeof this.logger.info === 'function') this.logger.info('radar.transition', transition);
    }

    return result;
  }

  async getState(eventId) {
    return readJson(this.kv, kvKey(eventId), null);
  }

  async getTransitions(eventId) {
    return readJson(this.kv, historyKey(eventId), []);
  }
}

module.exports = { RadarEngine, ALLOWED_TRANSITIONS, canTransition, kvKey, historyKey };
