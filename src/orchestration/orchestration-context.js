const SECRET_KEYS = new Set([
  'token','secret','authorization','apikey','password','credential','cookie','telegramtoken','cloudflaretoken','privatekey'
]);
const ALLOWED_INPUT_KEYS = ['event','match','odds','market','signals','rules','radar','opportunity','decision','timeline','metadata'];

function cloneJson(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!isPlainObject(value)) return value;
  return Object.keys(value).sort().reduce((acc, key) => {
    acc[key] = sortKeys(value[key]);
    return acc;
  }, {});
}

function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (!isPlainObject(value)) return value;
  return Object.keys(value).sort().reduce((acc, key) => {
    if (SECRET_KEYS.has(String(key).toLowerCase())) acc[key] = '[REDACTED]';
    else acc[key] = sanitize(value[key]);
    return acc;
  }, {});
}

function summarize(value) {
  if (value === undefined) return { type: 'undefined' };
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) return { type: 'array', length: value.length };
  if (isPlainObject(value)) return { type: 'object', keys: Object.keys(value).sort() };
  return { type: typeof value };
}

function createOrchestrationContext(input, dependencies) {
  const clock = dependencies && dependencies.clock;
  const idFactory = dependencies && dependencies.idFactory;
  if (!clock || typeof clock.now !== 'function') throw new Error('clock.now dependency is required');
  if (!idFactory || typeof idFactory.create !== 'function') throw new Error('idFactory.create dependency is required');
  const orchestrationId = idFactory.create('orchestration');
  const startedAt = clock.now();
  return { clock, idFactory, orchestrationId, startedAt, dependencies: dependencies || {}, warnings: [], errors: [], reasonCodes: [], trace: [], input: cloneJson(input) };
}

function normalizeInput(input) {
  if (!isPlainObject(input)) {
    const error = new Error('Input must be a plain object');
    error.reasonCode = 'INVALID_INPUT';
    throw error;
  }
  const normalized = {};
  for (const key of ALLOWED_INPUT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(input, key)) normalized[key] = cloneJson(input[key]);
  }
  normalized.metadata = isPlainObject(normalized.metadata) ? normalized.metadata : {};
  normalized.metadata.safety = {
    requiresHumanApproval: true,
    realBettingEnabled: false,
    autoPublishEnabled: false,
    telegramAutoSend: false,
    automaticPaymentsEnabled: false
  };
  return sanitize(sortKeys(normalized));
}

module.exports = { ALLOWED_INPUT_KEYS, cloneJson, sanitize, summarize, createOrchestrationContext, normalizeInput, sortKeys };
