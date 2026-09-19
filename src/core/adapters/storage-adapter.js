// StorageAdapter - the ONE contract BetPro Core is allowed to depend on
// for persistence. Anything implementing this shape (Cloudflare
// KVNamespace, SqliteKVNamespace, a future PostgresAdapter, ...) can back
// env.LIVE_KV without the Core knowing or caring which one it is.
//
// This file defines the contract and a runtime conformance check. It does
// NOT reimplement storage - src/storage/sqlite-kv-namespace.js already
// satisfies this shape (proven in test/core/adapter-contracts.test.js) and
// is not touched here.
'use strict';

/**
 * @typedef {Object} StorageAdapter
 * @property {(key: string, options?: 'json'|{type?:'text'|'json'}) => Promise<any>} get
 * @property {(key: string, value: string, options?: {expirationTtl?: number, expiration?: number}) => Promise<void>} put
 * @property {(key: string) => Promise<void>} delete
 * @property {(options?: {prefix?: string, limit?: number, cursor?: string}) => Promise<{keys: Array<{name:string, expiration?:number}>, list_complete: boolean, cursor?: string}>} list
 */

const REQUIRED_METHODS = Object.freeze(['get', 'put', 'delete', 'list']);

/**
 * Throws a descriptive error if `candidate` does not satisfy the
 * StorageAdapter shape. Used at startup (defensive) and in tests (proof).
 * @param {any} candidate
 * @param {string} [label]
 */
function assertStorageAdapter(candidate, label = 'candidate') {
  if (!candidate || typeof candidate !== 'object') {
    throw new TypeError(`${label} is not a StorageAdapter: not an object`);
  }
  for (const method of REQUIRED_METHODS) {
    if (typeof candidate[method] !== 'function') {
      throw new TypeError(`${label} is not a StorageAdapter: missing method "${method}"`);
    }
  }
}

function isStorageAdapter(candidate) {
  try {
    assertStorageAdapter(candidate);
    return true;
  } catch {
    return false;
  }
}

export { REQUIRED_METHODS as STORAGE_ADAPTER_METHODS, assertStorageAdapter, isStorageAdapter };
