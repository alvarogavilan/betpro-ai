'use strict';

const SENSITIVE_KEYS = new Set([
  'token', 'secret', 'authorization', 'apiKey', 'password', 'credential', 'cookie',
  'telegramToken', 'cloudflareToken', 'privateKey',
].map((key) => key.toLowerCase()));

function sanitize(value, seen) {
  if (value === null || typeof value !== 'object') return value;
  const refs = seen || new WeakSet();
  if (refs.has(value)) return '[Circular]';
  refs.add(value);
  if (Array.isArray(value)) return value.map((item) => sanitize(item, refs));
  const output = {};
  Object.keys(value).forEach((key) => {
    output[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? '[REDACTED]' : sanitize(value[key], refs);
  });
  return output;
}

class MemoryHistoryRepository {
  constructor() {
    this.records = [];
    this.resultsByRequest = new Map();
  }

  findByRequestId(requestId) {
    return requestId ? this.resultsByRequest.get(requestId) || null : null;
  }

  saveAttempt(record, result) {
    this.records.push(sanitize(record));
    if (record.requestId) this.resultsByRequest.set(record.requestId, sanitize(result));
    return this.records.slice();
  }

  list() {
    return this.records.slice();
  }
}

module.exports = { MemoryHistoryRepository, sanitize };
