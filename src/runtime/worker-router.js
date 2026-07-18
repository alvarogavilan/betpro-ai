// Enterprise Phase 5 — safe Worker shell modularization.
// This module owns only the Cloudflare Worker adapter/routing boundary.
// Legacy Core and product handlers are injected unchanged from worker.js.

import { handleHistoricalBackfillAdmin } from '../operations/historical-backfill-admin.js';
import { handleInternalPickAdmin } from '../operations/internal-pick-admin.js';
import { handleOddsApiIoVerifyAdmin } from '../operations/odds-api-io-verify-admin.js';
import { handleLiveRadarAdmin } from '../operations/live-radar-admin.js';
import { handleVerifiedLiveRadarAdmin } from '../operations/live-radar-verified-admin.js';
import { handleShadowPickLedgerAdmin } from '../operations/shadow-pick-ledger-admin.js';
import { handlePrivateTelegramPickAdmin } from '../operations/private-telegram-pick-admin.js';
import { handleKnowledgeExplorerAdmin } from '../explorer/knowledge-explorer-admin.js';
import { handleInteractiveBibleAdmin } from '../intelligence/interactive-bible-admin.js';
import { readinessConsoleResponse } from './readiness-console.js';
import { oddsApiIoVerifyConsoleResponse } from './odds-api-io-verify-console.js';
import { liveRadarConsoleResponse } from './live-radar-console.js';
import { interactiveBibleConsoleResponse } from './interactive-bible-console.js';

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

      if (p.startsWith('/api/admin/history/')) {
        return handleHistoricalBackfillAdmin(request, env);
      }

      if (p === '/api/admin/picks/shadow-ledger') {
        return handleShadowPickLedgerAdmin(request, env);
      }

      if (p === '/api/admin/picks/review/latest' || p === '/api/admin/picks/review-and-send' || p === '/api/admin/picks/review/reject' || p === '/api/admin/picks/settle') {
        return handlePrivateTelegramPickAdmin(request, env);
      }

      if (p.startsWith('/api/admin/picks/')) {
        return handleInternalPickAdmin(request, env);
      }

      if (p === '/api/admin/explorer/knowledge') {
        return handleKnowledgeExplorerAdmin(request, env);
      }

      if (p === '/api/admin/bible/query') {
        return handleInteractiveBibleAdmin(request, env);
      }

      if (p === '/api/admin/providers/odds-api-io/verify') {
        return handleOddsApiIoVerifyAdmin(request, env);
      }

      if (p === '/api/admin/live/radar/scan') {
        return handleLiveRadarAdmin(request, env);
      }

      if (p === '/api/admin/live/radar/verified-scan') {
        return handleVerifiedLiveRadarAdmin(request, env);
      }

      if (p === '/api/operations/readiness/run') {
        return newWorker.fetch(await normalizeReadinessRequest(request), env, ctx);
      }

      if (p === '/live/readiness-console') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        return readinessConsoleResponse();
      }

      if (p === '/live/bet365-verify-console') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        return oddsApiIoVerifyConsoleResponse();
      }

      if (p === '/live/radar-console') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        return liveRadarConsoleResponse();
      }

      if (p === '/live/bible-console') {
        if (request.method !== 'GET') {
          return new Response(JSON.stringify({ ok:false, error:'method_not_allowed' }), {
            status:405,
            headers:{ 'content-type':'application/json; charset=utf-8' }
          });
        }
        return interactiveBibleConsoleResponse();
      }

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

      if (p.startsWith('/live/')) {
        return legacyWorker.fetch(request, env, ctx);
      }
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
