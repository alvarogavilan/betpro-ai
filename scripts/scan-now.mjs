#!/usr/bin/env node
// The standalone server deliberately has NO internal scheduler (see
// src/standalone/server.js's own top comment: scan-now is only ever
// triggered externally, on purpose, so a runaway internal loop can never
// repeat the Cloudflare Durable Object cost incident). This script IS that
// external trigger, meant to be called on a schedule by the host's own OS
// (systemd timer or plain cron - see deploy/systemd/), never by GitHub
// Actions and never by Cloudflare.
//
// Usage: node scripts/scan-now.mjs
// Required env: BETPRO_ADMIN_TOKEN (never logged, never printed)
// Optional env: BETPRO_STANDALONE_HOST/PORT (defaults match the server's
// own defaults), BETPRO_SCAN_NOW_TIMEOUT_MS.
'use strict';

function text(value) { return String(value ?? '').trim(); }

function buildUrl() {
  const host = text(process.env.BETPRO_STANDALONE_HOST) || '127.0.0.1';
  // The server itself defaults to binding 0.0.0.0 for external reachability,
  // but a same-host caller must always target loopback, never 0.0.0.0 - that
  // is not a valid destination address to connect to.
  const connectHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  const port = Number(process.env.BETPRO_STANDALONE_PORT) || 8787;
  return `http://${connectHost}:${port}/api/admin/picks/scan-now`;
}

async function scanNow({ fetchImpl = fetch, now = Date.now() } = {}) {
  const token = text(process.env.BETPRO_ADMIN_TOKEN);
  if (!token) return { ok: false, error: 'BETPRO_ADMIN_TOKEN_NOT_SET' };
  const url = buildUrl();
  const timeoutMs = Number(process.env.BETPRO_SCAN_NOW_TIMEOUT_MS) || 120_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'x-admin-token': token, 'content-type': 'application/json' },
      signal: controller.signal,
    });
    let body = {};
    try { body = await response.json(); } catch { /* non-JSON response - status code still tells the story */ }
    return { ok: response.ok, status: response.status, body, at: new Date(now).toISOString() };
  } catch (error) {
    const aborted = error?.name === 'AbortError';
    return { ok: false, error: aborted ? 'TIMEOUT' : text(error?.message || error), at: new Date(now).toISOString() };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const result = await scanNow();
  // The response body is the server's own operational summary (counts, blockers) - safe to log in
  // full. The one thing that must never appear here is the admin token itself, which this only
  // ever sends as a request header, never included in anything printed below.
  console.log(`[scan-now] ${JSON.stringify(result)}`);
  if (!result.ok) process.exitCode = 1;
}

const isMainModule = process.argv[1] && new URL(import.meta.url).pathname === process.argv[1];
if (isMainModule) {
  main().catch((err) => {
    console.error('[scan-now] FAILED:', text(err?.message || err));
    process.exitCode = 1;
  });
}

export { scanNow, buildUrl };
