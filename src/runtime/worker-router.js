// Enterprise Phase 5 — safe Worker shell modularization.
// This module owns only the Cloudflare Worker adapter/routing boundary.
// Legacy Core and product handlers are injected unchanged from worker.js.

import { handleHistoricalBackfillAdmin } from '../operations/historical-backfill-admin.js';
import { handleInternalPickProposalAdmin } from '../operations/internal-pick-proposal-admin.js';

function enabledFlag(value) {
  return value === true || String(value || '').toLowerCase() === 'true';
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

      // Internal pick proposals are protected, non-persistent and incapable of
      // publishing or execution. Human review remains mandatory.
      if (p.startsWith('/api/admin/picks/')) {
        return handleInternalPickProposalAdmin(request, env);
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
