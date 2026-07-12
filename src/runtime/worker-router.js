// Enterprise Phase 5 — safe Worker shell modularization.
// This module owns only the Cloudflare Worker adapter/routing boundary.
// Legacy Core and product handlers are injected unchanged from worker.js.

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
