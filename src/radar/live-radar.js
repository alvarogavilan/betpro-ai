const { RadarEngine } = require('./radar-engine');
const { RADAR_STATES } = require('./radar-result');

async function runLiveRadar(matches, options) {
  const engine = options && options.engine ? options.engine : new RadarEngine(options || {});
  const input = Array.isArray(matches) ? matches : [];
  const requestId = options && options.requestId;
  const results = [];

  for (const match of input) {
    results.push(await engine.classify(match, { requestId }));
  }

  return {
    ok: true,
    count: results.length,
    states: RADAR_STATES,
    requiresHumanApproval: true,
    results
  };
}

module.exports = { runLiveRadar, RadarEngine, RADAR_STATES };
