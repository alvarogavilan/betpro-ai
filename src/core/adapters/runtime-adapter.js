// RuntimeAdapter - the one place the Core is allowed to ask "what host am
// I running under" for purely informational purposes (observability,
// packaging). It never gates behavior on the answer - the Core's logic
// must be identical whether this reports "node" or "cloudflare-worker".
'use strict';

const FORBIDDEN_GLOBAL_NAMES = Object.freeze(['DurableObjectState', 'KVNamespace', 'caches']);

/**
 * @typedef {Object} RuntimeAdapter
 * @property {string} name - 'node' | 'cloudflare-worker' | 'unknown'
 * @property {string} nodeVersion
 * @property {boolean} isCloudflareWorker
 */

/** @returns {RuntimeAdapter} */
export function detectRuntime() {
  const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
  const isCloudflareWorker = FORBIDDEN_GLOBAL_NAMES.some((name) => typeof globalThis[name] !== 'undefined');
  return {
    name: isNode ? 'node' : isCloudflareWorker ? 'cloudflare-worker' : 'unknown',
    nodeVersion: isNode ? process.versions.node : null,
    isCloudflareWorker,
  };
}
