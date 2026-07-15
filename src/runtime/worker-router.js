// Enterprise Phase 5 — safe Worker shell modularization.
// This module owns only the Cloudflare Worker adapter/routing boundary.
// Legacy Core and product handlers are injected unchanged from worker.js.

import { handleHistoricalBackfillAdmin } from '../operations/historical-backfill-admin.js';
import { handleInternalPickAdmin } from '../operations/internal-pick-admin.js';
import { handleOddsApiIoVerifyAdmin } from '../operations/odds-api-io-verify-admin.js';
import { handleLiveRadarAdmin } from '../operations/live-radar-admin.js';
import { readinessConsoleResponse } from './readiness-console.js';
import { oddsApiIoVerifyConsoleResponse } from './odds-api-io-verify-console.js';

function enabledFlag(value) {
  return value === true || String(value || '').toLowerCase() === 'true';
}

function explicitConfirmation(value) {
  return value === true || value === 1 || String(value ?? '').trim().toLowerCase() === 'true';
}

function normalizedField(body, expectedName) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const expected = String(expectedName).replace(/[^a-z0-9]/gi, '').toLowerCase();
  for (const [key, value] of Object.entries(body)) {
    const normalized = String(key).replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (normalized === expected) return value;
  }
  return undefined;
}

async function normalizeReadinessRequest(request) {
  if (request.method !== 'POST') return request;
  let body = {};
  try { body = await request.clone().json(); } catch (_) {}
  const bodyConfirmation = normalizedField(body, 'confirmRemote');
  const headerConfirmation = request.headers.get('x-confirm-remote');
  const confirmRemote = explicitConfirmation(bodyConfirmation) || explicitConfirmation(headerConfirmation);
  const headers = new Headers(request.headers);
  headers.set('content-type', 'application/json');
  return new Request(request.url, {
    method: request.method,
    headers,
    body: JSON.stringify({ ...body, confirmRemote })
  });
}

export function createBetProWorker({
  legacyWorker,
  newWorker,
  normalizeRuntimeEnv,
  scheduledMarketingBrief,
  scheduledOperationalLaunch,
  scheduledFeedOrchestrator
}) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const p = url.pathname;

      // Historical intelligence administration is deliberately isolated from
      // publishing and betting paths. Every route requires BETPRO_ADMIN_TOKEN.
      if (p.startsWith('/api/admin/history/')) {
        return handleHistoricalBackfillAdmin(request, env);
      }

      // Internal pick proposals are read-only decision artifacts. The handler
      // can only build a PENDING_HUMAN_REVIEW response and never executes effects.
      if (p.startsWith('/api/admin/picks/')) {
        return handleInternalPickAdmin(request, env);
      }

      // Protected, read-only verification of the Bet365 reference provider.
      // It never builds picks or invokes publishing, payments or betting paths.
      if (p === '/api/admin/providers/odds-api-io/verify') {
        return handleOddsApiIoVerifyAdmin(request, env);
      }

      // Protected API-Football live scan. It only returns radar diagnostics and
      // candidate markets for human review; it cannot publish or place bets.
      if (p === '/api/admin/live/radar/scan') {
        return handleLiveRadarAdmin(request, env);
      }

      // Normalize explicit remote confirmation at the HTTP boundary. iOS
      // Shortcuts can serialize field names/values inconsistently; only an
      // explicit true/"true"/1 in the body or x-confirm-remote header is accepted.
      if (p === '/api/operations/readiness/run') {
        return newWorker.fetch(await normalizeReadinessRequest(request), env, ctx);
      }

      // Same-origin iPhone console. It keeps the token out of URLs and invokes
      // only the protected readiness dry-run endpoint.
      if (p === '/live/readiness-console') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        return readinessConsoleResponse();
      }

      // Same-origin Bet365 capability console. It keeps all credentials out of
      // URLs and calls only the protected, read-only verification endpoint.
      if (p === '/live/bet365-verify-console') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        return oddsApiIoVerifyConsoleResponse();
      }

      // Browser-safe administrative readiness bridge. It reuses the existing
      // protected POST endpoint and always forces a dry run with no external effects.
      if (p === '/live/readiness') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        const token = url.searchParams.get('token') || url.searchParams.get('admin_token') || url.searchParams.get('adminToken') || '';
        const target = new URL(request.url);
        target.pathname = '/api/operations/readiness/run';
        target.search = '';
        const headers = new Headers(request.headers);
        if (token) headers.set('x-admin-token', token);
        headers.set('content-type', 'application/json');
        const body = {
          source: url.searchParams.get('source') || (enabledFlag(url.searchParams.get('confirmRemote')) ? 'remote' : 'fixture'),
          provider: url.searchParams.get('provider') || undefined,
          confirmRemote: enabledFlag(url.searchParams.get('confirmRemote')),
          dryRun: true,
          publish: false,
          autopublish: false,
          telegramSend: false,
          xPublish: false
        };
        return newWorker.fetch(new Request(target.toString(), {
          method:'POST',
          headers,
          body:JSON.stringify(body)
        }), env, ctx);
      }

      // Expose the original Live API unchanged inside the new company Worker.
      if (p.startsWith('/live/')) {
        return legacyWorker.fetch(request, env, ctx);
      }
      // The new UI consumes /api/live/*; map these calls directly to the integrated v84 core.
      if (p.startsWith('/api/live/') && !['/api/live/client-config','/api/live/bridge/status'].includes(p)) {
        const mapped = new URL(request.url);
        mapped.pathname = p.replace(/^\/api/, '');
        return legacyWorker.fetch(new Request(mapped.toString(), request), env, ctx);
      }
      return newWorker.fetch(request, env, ctx);
    },
    async scheduled(controller, env, ctx) {
      normalizeRuntimeEnv(env);
      const jobs=[];
      if (enabledFlag(env.BETPRO_LEGACY_CRON_ENABLED) && typeof legacyWorker.scheduled === 'function') {
        jobs.push(Promise.resolve(legacyWorker.scheduled(controller, env, ctx)));
      }
      if (enabledFlag(env.BETPRO_MARKETING_CRON_ENABLED)) {
        jobs.push(scheduledMarketingBrief(env));
      }
      if (enabledFlag(env.BETPRO_OPERATIONAL_CRON_ENABLED)) {
        jobs.push(scheduledOperationalLaunch(env));
      }
      if (typeof scheduledFeedOrchestrator === 'function') jobs.push(scheduledFeedOrchestrator({ env, controller }));
      return Promise.allSettled(jobs);
    }
  };
}
