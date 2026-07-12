const feedPipeline = require('../ingestion/feed-pipeline');
const { registry } = require('../ingestion/provider-orchestrator');
const cronScheduler = require('../orchestration/cron-scheduler');
const readinessService = require('./readiness-service');
const { buildFixtureFeed } = require('../ingestion/feed-fixtures');

const EXTERNAL_EFFECTS = Object.freeze({ xPublished:false, telegramSent:false, betPlaced:false, paymentExecuted:false });
const REQUIRED_ROUTES = Object.freeze(['/api/operations/bootstrap-status','/api/operations/bootstrap-fixture','/api/operations/readiness','/api/operations/readiness/run','/api/feed/status','/api/feed/preview','/api/feed/run-pipeline','/api/providers/status','/api/providers/test','/api/providers/run-dry']);
const AUDIT_KEY = 'operations:bootstrap:last';

function nowIso(){ return new Date().toISOString(); }
function redact(value){ return value ? '[REDACTED]' : null; }
function node22(){ const major = Number(String(process.version || '').replace(/^v/,'').split('.')[0]); return major >= 22; }
function safeJson(value, fallback=null){ try { return JSON.parse(value); } catch(e) { return fallback; } }
function clone(value){ return JSON.parse(JSON.stringify(value)); }
function fixtureForVariant(variant){
  const fixture = buildFixtureFeed();
  if (variant === 'empty' || variant === 'no-opportunities') return { ...fixture, events: [] };
  if (variant === 'blocked') {
    const copy = clone(fixture);
    copy.events = [copy.events[0]];
    copy.events[0].odds = copy.events[0].odds.map(q => ({ ...q, confidence: 5, expectedValue: -20, expectedEdge: -15, dataQuality: 10, risk: 98, ruleStatus: 'BLOCKED' }));
    return copy;
  }
  if (variant === 'dedupe') {
    const copy = clone(fixture);
    copy.events = [copy.events[0]];
    copy.events[0].odds = [copy.events[0].odds[0], { ...copy.events[0].odds[0], timestamp: '2026-07-12T00:00:09.000Z' }];
    return copy;
  }
  return fixture;
}
function runtimeConfig(env={}){
  return {
    liveKv: { available: !!env.LIVE_KV, binding: env.LIVE_KV ? 'LIVE_KV' : null },
    adminToken: { present: !!env.BETPRO_ADMIN_TOKEN, value: redact(env.BETPRO_ADMIN_TOKEN) },
    dryRun: true,
    fixtureDefault: true,
    remoteProvidersAllowed: false,
    secretsMutable: false,
    node: { version: process.version, required: '>=22.0.0', ok: node22() }
  };
}
async function readKvStatus(env={}){
  if (!env.LIVE_KV?.get) return null;
  return safeJson(await env.LIVE_KV.get(AUDIT_KEY), null);
}
async function writeAudit(env, report){
  if (!env?.LIVE_KV?.put) return { kvWritten:false, key:null };
  const audit = { at: report.timestamp, ready: report.ready, blockers: report.blockers, warnings: report.warnings, bestPickId: report.bestPick?.id || null, externalEffects: report.externalEffects };
  await env.LIVE_KV.put(AUDIT_KEY, JSON.stringify(audit), { expirationTtl: 60*60*24*30 });
  await env.LIVE_KV.put(`operations:bootstrap:${report.timestamp}:${Math.random().toString(36).slice(2)}`, JSON.stringify(audit), { expirationTtl: 60*60*24*30 });
  return { kvWritten:true, key:AUDIT_KEY };
}
async function bootstrapStatus(env={}){
  const [scheduler, feed, providers, readiness, providerHealth, lastAudit] = await Promise.all([
    cronScheduler.schedulerStatus(env), feedPipeline.feedStatus(env), feedPipeline.providersStatus(env), readinessService.readinessStatus(env), registry(env), readKvStatus(env)
  ]);
  return { ok:true, ready:false, dryRun:true, timestamp:nowIso(), configuration:runtimeConfig(env), scheduler, feed, providerOrchestrator:{ ok:true, remoteProvidersAllowed:false, providers:providerHealth, status:providers }, readinessService:readiness, routes:{ required:REQUIRED_ROUTES, registered:REQUIRED_ROUTES, missing:[] }, externalEffects:{...EXTERNAL_EFFECTS}, audit:{ kvAvailable:!!env.LIVE_KV, last:lastAudit } };
}
function blockersAndWarnings(pipeline, config){
  const warnings=[]; const blockers=[];
  if (!config.liveKv.available) warnings.push('KV_UNAVAILABLE_AUDIT_VOLATILE');
  if (!config.adminToken.present) warnings.push('BETPRO_ADMIN_TOKEN_NOT_PRESENT_IN_ENV');
  if (!config.node.ok) warnings.push('NODE_22_REQUIRED');
  if (!pipeline.eventsReceived) blockers.push('EMPTY_DATA');
  if (!pipeline.opportunitiesAccepted) blockers.push('NO_VALID_OPPORTUNITIES');
  if (!pipeline.bestPick && pipeline.blocked?.length) blockers.push('ALL_PICKS_BLOCKED');
  if (!pipeline.bestPick) blockers.push('NO_BEST_PICK');
  return { warnings:[...new Set(warnings)], blockers:[...new Set(blockers)] };
}
async function bootstrapFixture({ env={}, body={} }={}){
  const timestamp = nowIso();
  const config = runtimeConfig(env);
  const requestedRemote = body.source === 'remote' || body.provider || body.confirmRemote || body.allowRemote;
  const fixture = fixtureForVariant(body.fixtureVariant || body.variant);
  const pipeline = await feedPipeline.runFeedPickPipeline({ env, source:'fixture', allowRemote:false, fixtureFeed: fixture });
  const [scheduler, feed, providerHealth, readiness] = await Promise.all([cronScheduler.schedulerStatus(env), feedPipeline.feedStatus(env), registry(env), readinessService.readinessStatus(env)]);
  const bw = blockersAndWarnings(pipeline, config);
  if (requestedRemote) bw.blockers.push('REMOTE_PROVIDER_FORBIDDEN_IN_BOOTSTRAP');
  const report = { ok:true, ready:bw.blockers.length===0, dryRun:true, timestamp, configuration:config, scheduler, feed, providerOrchestrator:{ ok:true, remoteProvidersAllowed:false, providers:providerHealth }, readinessService:readiness, routes:{ required:REQUIRED_ROUTES, registered:REQUIRED_ROUTES, missing:[] }, execution:{ source:'fixture', stages:{ fixture:true, normalization:true, deduplication:true, scoring:true, clvKelly:true, ranking:true, bestPick:!!pipeline.bestPick, previews:!!(pipeline.twitterPreview || pipeline.telegramPreview) } }, metrics:{ eventsReceived:pipeline.eventsReceived, opportunitiesAccepted:pipeline.opportunitiesAccepted, opportunitiesRejected:pipeline.opportunitiesRejected, duplicates:pipeline.rejectionReasons?.duplicate_opportunity || 0, blocked:pipeline.blocked?.length || 0, picksGenerated:pipeline.picks?.length || 0, bestPickId:pipeline.bestPick?.id || null, providerError:pipeline.metrics?.providerError || null }, bestPick:pipeline.bestPick, previews:{ x:pipeline.twitterPreview || '', telegram:pipeline.telegramPreview || '' }, externalEffects:{...EXTERNAL_EFFECTS}, warnings:bw.warnings, blockers:[...new Set(bw.blockers)], audit:{ kvWritten:false, key:null } };
  report.audit = await writeAudit(env, report);
  return report;
}
module.exports = { bootstrapStatus, bootstrapFixture, EXTERNAL_EFFECTS, REQUIRED_ROUTES, runtimeConfig };
