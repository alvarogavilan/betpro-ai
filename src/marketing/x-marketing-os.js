import { publishApprovedXPost } from './x-controlled-publisher.js';

const QUEUE_KEY = 'betpro:marketing:x:queue:v1';
const ERROR_KEY = 'betpro:marketing:x:errors:v1';
const SUPPORTED_KINDS = new Set(['MATCH','GOAL','ODDS','PICK','THREAD','IMAGE']);
const text = (value) => String(value ?? '').trim();

function nowIso(options = {}) {
  return text(options.now) || new Date().toISOString();
}

function identifier(prefix = 'x') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function readJson(kv, key, fallback) {
  if (!kv || typeof kv.get !== 'function') return fallback;
  const raw = await kv.get(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

async function writeJson(kv, key, value) {
  if (!kv || typeof kv.put !== 'function') throw new Error('MARKETING_KV_REQUIRED');
  await kv.put(key, JSON.stringify(value));
}

export function buildMarketingPost(input = {}, options = {}) {
  const kind = text(input.kind).toUpperCase();
  const parts = Array.isArray(input.parts) ? input.parts.map(text).filter(Boolean) : [];
  const content = text(input.content);
  const blockers = [];
  if (!SUPPORTED_KINDS.has(kind)) blockers.push('X_MARKETING_KIND_UNSUPPORTED');
  if (!content && parts.length === 0) blockers.push('X_MARKETING_CONTENT_REQUIRED');
  if (kind === 'THREAD' && parts.length < 2) blockers.push('X_THREAD_REQUIRES_MULTIPLE_PARTS');
  if (kind !== 'THREAD' && content.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (parts.some((part) => part.length > 280)) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');

  return {
    ok: blockers.length === 0,
    blockers,
    post: {
      id: text(input.id) || identifier('xq'),
      kind,
      content,
      parts,
      imageUrl: text(input.imageUrl) || null,
      evidenceReference: text(input.evidenceReference),
      approvalReference: text(input.approvalReference) || null,
      approvedBy: text(input.approvedBy) || null,
      humanReviewApproved: input.humanReviewApproved === true,
      state: input.humanReviewApproved === true ? 'APPROVED_QUEUED' : 'PENDING_HUMAN_REVIEW',
      attempts: Number(input.attempts || 0),
      maxAttempts: Math.max(1, Number(input.maxAttempts || 3)),
      scheduledFor: text(input.scheduledFor) || nowIso(options),
      createdAt: nowIso(options),
      updatedAt: nowIso(options),
      externalEffectsExecuted: false
    }
  };
}

export async function enqueueMarketingPost(env = {}, input = {}, options = {}) {
  const built = buildMarketingPost(input, options);
  if (!built.ok) return built;
  const queue = await readJson(env.MARKETING_KV || env.LIVE_KV, QUEUE_KEY, []);
  queue.push(built.post);
  await writeJson(env.MARKETING_KV || env.LIVE_KV, QUEUE_KEY, queue);
  return { ok: true, queued: built.post, queueDepth: queue.length };
}

export async function listMarketingQueue(env = {}) {
  const queue = await readJson(env.MARKETING_KV || env.LIVE_KV, QUEUE_KEY, []);
  return { ok: true, queue, queueDepth: queue.length };
}

async function appendError(env, record) {
  const kv = env.MARKETING_KV || env.LIVE_KV;
  const errors = await readJson(kv, ERROR_KEY, []);
  errors.push(record);
  await writeJson(kv, ERROR_KEY, errors.slice(-100));
}

async function publishThread(post, env, options = {}) {
  const results = [];
  let replyTo = null;
  for (const part of post.parts) {
    const result = await publishApprovedXPost({
      channel: 'X',
      state: 'PENDING_HUMAN_REVIEW',
      content: part,
      humanReviewApproved: true,
      approvedBy: post.approvedBy,
      approvalReference: post.approvalReference,
      evidenceReference: post.evidenceReference,
      externalEffectsExecuted: false,
      replyToPostId: replyTo
    }, env, options);
    results.push(result);
    if (!result.ok) return { ok: false, results };
    replyTo = result.postId;
  }
  return { ok: true, results, rootPostId: results[0]?.postId || null };
}

export async function processMarketingQueue(env = {}, options = {}) {
  const kv = env.MARKETING_KV || env.LIVE_KV;
  const queue = await readJson(kv, QUEUE_KEY, []);
  const now = new Date(nowIso(options)).getTime();
  const index = queue.findIndex((post) => post.state === 'APPROVED_QUEUED' && new Date(post.scheduledFor).getTime() <= now);
  if (index < 0) return { ok: true, processed: false, queueDepth: queue.length };

  const post = queue[index];
  post.state = 'PUBLISHING';
  post.attempts += 1;
  post.updatedAt = nowIso(options);
  await writeJson(kv, QUEUE_KEY, queue);

  const request = {
    channel: 'X',
    state: 'PENDING_HUMAN_REVIEW',
    content: post.content,
    humanReviewApproved: true,
    approvedBy: post.approvedBy,
    approvalReference: post.approvalReference,
    evidenceReference: post.evidenceReference,
    externalEffectsExecuted: false
  };
  let result;
  try {
    result = post.kind === 'THREAD'
      ? await publishThread(post, env, options)
      : await publishApprovedXPost(request, env, options);
  } catch (error) {
    result = { ok: false, blockers: ['X_MARKETING_UNHANDLED_ERROR'], error: text(error?.message || error), externalEffectsExecuted: false };
  }

  post.updatedAt = nowIso(options);
  if (result.ok) {
    post.state = 'PUBLISHED';
    post.externalEffectsExecuted = true;
    post.publishedAt = nowIso(options);
    post.result = result;
  } else {
    post.state = post.attempts >= post.maxAttempts ? 'FAILED' : 'APPROVED_QUEUED';
    post.lastError = result;
    await appendError(env, { postId: post.id, attempt: post.attempts, result, occurredAt: nowIso(options) });
  }
  queue[index] = post;
  await writeJson(kv, QUEUE_KEY, queue);
  return { ok: result.ok, processed: true, post, result, queueDepth: queue.length };
}

export async function listMarketingErrors(env = {}) {
  const errors = await readJson(env.MARKETING_KV || env.LIVE_KV, ERROR_KEY, []);
  return { ok: true, errors };
}

export default { buildMarketingPost, enqueueMarketingPost, listMarketingQueue, processMarketingQueue, listMarketingErrors };
