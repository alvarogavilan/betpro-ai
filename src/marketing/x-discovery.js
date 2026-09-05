// Real X follower-growth "acquire" layer: search for real, relevant public posts, score and
// safety-filter them, draft short generic-but-relevant replies into the EXISTING human-reviewed
// REPLY queue (kind:'REPLY' already forces PENDING_HUMAN_REVIEW in x-marketing-os.js -- this file
// never touches that gate), and surface a bounded list of relevant accounts as follow
// RECOMMENDATIONS for a human to act on manually. No network call in this file is ever made
// outside a caller-supplied `fetchImpl` in tests; production callers pass none and get real fetch.
//
// 2026-09-05 (owner directive, PR #1335 review): X's platform automation rules prohibit automated
// proactive/bulk/indiscriminate following, even a low bounded daily cap -- that risk applies
// regardless of how relevant or safety-filtered the candidate is. Automatic execution of a follow
// was therefore removed from every code path in this file. `followAccount` below still performs a
// real, signed follow call, but it is intentionally never invoked by `runXGrowthCycle` or any
// cron-triggered orchestration -- it exists only as a primitive a human could trigger explicitly
// and manually, outside the automatic pipeline. The orchestrator instead builds a
// PENDING_HUMAN_REVIEW recommendation list with zero external effect (see
// `buildFollowRecommendations` / `listFollowRecommendations`).
import { buildOAuth1Authorization, PROHIBITED_CLAIMS, percentEncode, requiredOAuthSecrets, safeXApiError } from './x-controlled-publisher.js';
import { MULTIBOOK_LANGUAGE, enqueueMarketingPost, madridParts } from './x-marketing-os.js';

const SEARCH_URL = 'https://api.x.com/2/tweets/search/recent';
const FOLLOWING_URL = (userId) => `https://api.x.com/2/users/${encodeURIComponent(userId)}/following`;

const CYCLE_STATE_KEY = 'betpro:marketing:x:discovery:cycle-state:v1';
const ENGAGED_POSTS_KEY = 'betpro:marketing:x:discovery:engaged-posts:v1';
const FOLLOW_RECOMMENDATIONS_KEY = 'betpro:marketing:x:discovery:follow-recommendations:v1';
const ENGAGED_POSTS_RETAINED = 500;
const FOLLOW_RECOMMENDATIONS_RETAINED = 1000;

const text = (value) => String(value ?? '').trim();
const enabled = (value) => value === true || text(value).toLowerCase() === 'true';
function boundedNumber(value, fallback, min, max) { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; }

// A real, curated set of Spanish-language football-betting-analysis search terms this account can
// credibly and safely engage around. Not a guess at "trending" topics (no such signal is
// available here) -- these are stable, evergreen hashtags/phrases for the account's own niche.
export const DISCOVERY_SEARCH_TERMS = Object.freeze([
  '#ApuestasDeportivas',
  '#FutbolEnDirecto',
  '#PronosticosFutbol',
  'pronósticos fútbol',
  'análisis fútbol',
  'value bet fútbol',
  '#TipsFutbol',
  '#AnalisisDeportivo'
]);

function oauthReady(env = {}) {
  const credentials = requiredOAuthSecrets(env);
  return Boolean(credentials.consumerKey && credentials.consumerSecret && credentials.accessToken && credentials.accessTokenSecret);
}
function kvStore(env = {}) { return env.MARKETING_KV || env.LIVE_KV; }
async function readJson(kv, key, fallback) { if (!kv || typeof kv.get !== 'function') return fallback; const raw = await kv.get(key); if (!raw) return fallback; try { return JSON.parse(raw); } catch { return fallback; } }
async function writeJson(kv, key, value) { if (!kv || typeof kv.put !== 'function') throw new Error('MARKETING_KV_REQUIRED'); await kv.put(key, JSON.stringify(value)); }
function sameMadridDay(value, date) { try { return madridParts(value).date === date; } catch { return false; } }

function buildQueryString(params) {
  return Object.entries(params).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${percentEncode(key)}=${percentEncode(String(value))}`).join('&');
}

// Deterministic hourly rotation through DISCOVERY_SEARCH_TERMS -- never random, never a claim of
// observed "trending" topics, just even coverage of the curated list over time.
export function pickSearchTerm(now, terms = DISCOVERY_SEARCH_TERMS) {
  const parsed = Date.parse(now);
  const hoursSinceEpoch = Math.floor((Number.isFinite(parsed) ? parsed : Date.now()) / 3600000);
  return terms[Math.abs(hoursSinceEpoch) % terms.length];
}
export function buildDiscoveryQuery(term) { return `${term} lang:es -is:retweet -is:reply`; }

// -- 1. Real X API v2 recent-search, real OAuth 1.0a user-context signing (same mechanism, same
// credentials, as the existing publish call) -- returns real, structured candidates only.
export async function searchRecentPosts(env = {}, options = {}) {
  const credentials = requiredOAuthSecrets(env);
  const blockers = [];
  if (!credentials.consumerKey) blockers.push('X_CONSUMER_KEY_REQUIRED');
  if (!credentials.consumerSecret) blockers.push('X_CONSUMER_SECRET_REQUIRED');
  if (!credentials.accessToken) blockers.push('X_ACCESS_TOKEN_REQUIRED');
  if (!credentials.accessTokenSecret) blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  if (blockers.length) return { ok: false, blockers };

  const term = text(options.term) || pickSearchTerm(text(options.now) || new Date().toISOString());
  const query = buildDiscoveryQuery(term);
  const maxResults = String(boundedNumber(options.maxResults, 10, 10, 25));
  const params = { query, max_results: maxResults, 'tweet.fields': 'public_metrics,created_at,author_id,lang', expansions: 'author_id', 'user.fields': 'username,name' };
  const url = `${SEARCH_URL}?${buildQueryString(params)}`;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const authorization = buildOAuth1Authorization('GET', SEARCH_URL, credentials, { ...options, queryParams: params });
  const response = await fetchImpl(url, { method: 'GET', headers: { authorization } });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok) {
    const apiError = safeXApiError(payload);
    console.error('BETPRO_X_DISCOVERY_SEARCH_REJECTED', JSON.stringify({ httpStatus: response.status, ...apiError }));
    return { ok: false, blockers: ['X_API_REJECTED_SEARCH'], httpStatus: response.status, apiError };
  }
  const usersById = new Map((Array.isArray(payload?.includes?.users) ? payload.includes.users : []).map((user) => [text(user.id), user]));
  const candidates = (Array.isArray(payload?.data) ? payload.data : [])
    .map((tweet) => {
      const postId = text(tweet.id);
      const authorId = text(tweet.author_id);
      const author = usersById.get(authorId);
      return {
        postId,
        text: text(tweet.text),
        authorId,
        authorUsername: text(author?.username) || null,
        createdAt: text(tweet.created_at) || null,
        likeCount: Number(tweet?.public_metrics?.like_count || 0),
        replyCount: Number(tweet?.public_metrics?.reply_count || 0),
        retweetCount: Number(tweet?.public_metrics?.retweet_count || 0),
        matchedTerm: term
      };
    })
    .filter((candidate) => candidate.postId && candidate.text);
  return { ok: true, term, query, candidates, resultCount: candidates.length };
}

// -- 2. Relevance scoring (real keyword match + recency + engagement, no fabricated signals).
const RELEVANCE_KEYWORDS = Object.freeze([
  { pattern: /\bvalue\b|\bev\b/i, weight: 3 },
  { pattern: /pron[oó]stico/i, weight: 2 },
  { pattern: /an[aá]lisis/i, weight: 2 },
  { pattern: /probabilidad|estad[ií]stica/i, weight: 2 },
  { pattern: /cuota/i, weight: 1 },
  { pattern: /apuesta/i, weight: 1 },
  { pattern: /f[uú]tbol/i, weight: 1 }
]);
export function scoreDiscoveredPost(candidate = {}, options = {}) {
  const content = text(candidate.text).toLowerCase();
  let keywordScore = 0;
  for (const { pattern, weight } of RELEVANCE_KEYWORDS) if (pattern.test(content)) keywordScore += weight;
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const createdMs = Date.parse(candidate.createdAt || '');
  const ageHours = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 3600000) : 48;
  const recencyScore = Math.max(0, 6 - Math.min(6, ageHours / 4));
  const engagementScore = Math.min(5, Math.log2(1 + Number(candidate.likeCount || 0) + Number(candidate.replyCount || 0)));
  // Recency and engagement only ever modulate a real topical match -- a post with zero keyword
  // relevance never scores highly just for being recent or briefly popular.
  const score = keywordScore > 0 ? Number((keywordScore * 10 + recencyScore * 5 + engagementScore * 3).toFixed(2)) : 0;
  return { ...candidate, relevance: { keywordScore, recencyScore: Number(recencyScore.toFixed(2)), engagementScore: Number(engagementScore.toFixed(2)), score } };
}

// -- 2b. Safety filtering of the DISCOVERED (source) content -- distinct from, and in addition
// to, the existing MULTIBOOK_LANGUAGE/PROHIBITED_CLAIMS checks that already guard what BetPro
// itself publishes. This guards what BetPro would be amplifying by replying to it.
// Deliberately excludes bet365: BetPro's own governed pipeline is Bet365-only-priced, so mentions
// of Bet365 in a candidate post are expected and relevant, not a competitor signal.
export const COMPETITOR_BOOKMAKER_NAMES = /\b(?:bwin|william\s*hill|betfair|codere|marathonbet|1xbet|betsson|sportium|luckia|pinnacle|888\s*sport|unibet|paf|kirolbet|winamax|betway)\b/i;
export const SPAM_SIGNALS = /(?:sigue\s*y\s*gana|link\s+en\s+bio|enlace\s+en\s+bio|100\s*%\s*seguro|dinero\s+r[aá]pido|clic\s+aqu[ií]|dm\s+para\s+pron[oó]stico|grupo\s+vip|telegram\s+vip\s+gratis|gana\s+dinero\s+f[aá]cil)/i;
export function safetyFilterCandidate(candidate = {}) {
  const content = text(candidate.text);
  const handle = text(candidate.authorUsername);
  const reasons = [];
  if (COMPETITOR_BOOKMAKER_NAMES.test(content) || COMPETITOR_BOOKMAKER_NAMES.test(handle)) reasons.push('COMPETITOR_BOOKMAKER_MENTIONED');
  if (MULTIBOOK_LANGUAGE.test(content)) reasons.push('MULTIBOOK_LANGUAGE');
  if (SPAM_SIGNALS.test(content)) reasons.push('SPAM_SIGNAL');
  if (PROHIBITED_CLAIMS.test(content)) reasons.push('PROHIBITED_CLAIM_SOURCE');
  if (!candidate.postId || !content) reasons.push('CANDIDATE_INCOMPLETE');
  return { safe: reasons.length === 0, reasons };
}

// -- 3. Reply drafting: short, generic-but-relevant, disciplined-voice templates -- never a claim
// that BetPro "read" or "wrote this for" the target post, just a real, on-topic contribution.
const REPLY_TEMPLATES = Object.freeze([
  { pattern: /value|\bev\b/i, content: 'El Value real exige comparar precio y probabilidad estimada con evidencia, no solo intuición.', reason: 'DISCUSSION_ABOUT_VALUE_BETTING' },
  { pattern: /pron[oó]stico|predicci[oó]n/i, content: 'Un buen pronóstico separa proceso de resultado: evidencia, precio justo y disciplina antes de publicar.', reason: 'DISCUSSION_ABOUT_PREDICTIONS' },
  { pattern: /cuota|precio/i, content: 'La cuota informa el precio; la probabilidad real sale de un modelo independiente y evidencia verificada.', reason: 'DISCUSSION_ABOUT_ODDS' },
  { pattern: /estad[ií]stica|dato|modelo/i, content: 'Los datos ayudan solo con contexto: muestra suficiente, rivales comparables y una tesis clara detrás.', reason: 'DISCUSSION_ABOUT_STATS' },
  { pattern: /.*/, content: 'El método importa más que el ruido: evidencia verificada, precio justo y disciplina antes de cada decisión.', reason: 'GENERIC_METHOD_DISCUSSION' }
]);
export function draftReplyForCandidate(candidate = {}) {
  const content = text(candidate.text).toLowerCase();
  const template = REPLY_TEMPLATES.find((entry) => entry.pattern.test(content)) || REPLY_TEMPLATES[REPLY_TEMPLATES.length - 1];
  return {
    content: template.content,
    interactionReason: template.reason,
    evidenceReference: `betpro-discovery:reply:${template.reason.toLowerCase().replaceAll('_', '-')}:v1`
  };
}
function sourceUrlFor(candidate) {
  const handle = text(candidate.authorUsername) || text(candidate.authorId) || 'i';
  return `https://x.com/${handle}/status/${text(candidate.postId)}`;
}
export async function queueDiscoveredReplyCandidates(env = {}, candidates = [], options = {}) {
  const results = [];
  for (const candidate of candidates) {
    const draft = draftReplyForCandidate(candidate);
    const queued = await enqueueMarketingPost(env, {
      kind: 'REPLY',
      content: draft.content,
      replyToPostId: candidate.postId,
      sourcePostUrl: sourceUrlFor(candidate),
      sourceAuthor: text(candidate.authorUsername) || text(candidate.authorId),
      interactionReason: draft.interactionReason,
      evidenceReference: draft.evidenceReference
    }, options);
    results.push({ postId: candidate.postId, ok: queued.ok === true, state: queued.queued?.state || null, blockers: queued.blockers || [] });
  }
  return results;
}

// -- 4. Follow primitive: a real, signed POST to the X follow endpoint. NEVER called
// automatically anywhere in this file (see the file-level comment above) -- it is kept only as an
// explicit, human-triggered manual primitive outside the automatic cron pipeline. If this is ever
// wired into an automatic path in the future, that would need its own explicit owner
// authorization, since it is exactly the behavior X's platform rules prohibit.
export async function followAccount(env = {}, targetUserId, options = {}) {
  const credentials = requiredOAuthSecrets(env);
  const accountUserId = text(env.BETPRO_X_ACCOUNT_USER_ID);
  const blockers = [];
  if (!credentials.consumerKey) blockers.push('X_CONSUMER_KEY_REQUIRED');
  if (!credentials.consumerSecret) blockers.push('X_CONSUMER_SECRET_REQUIRED');
  if (!credentials.accessToken) blockers.push('X_ACCESS_TOKEN_REQUIRED');
  if (!credentials.accessTokenSecret) blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  if (!accountUserId) blockers.push('X_ACCOUNT_USER_ID_REQUIRED');
  if (!text(targetUserId)) blockers.push('X_FOLLOW_TARGET_USER_ID_REQUIRED');
  if (blockers.length) return { ok: false, blockers, externalEffectsExecuted: false };

  const url = FOLLOWING_URL(accountUserId);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { authorization: buildOAuth1Authorization('POST', url, credentials, options), 'content-type': 'application/json' },
    body: JSON.stringify({ target_user_id: text(targetUserId) })
  });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok) {
    const apiError = safeXApiError(payload);
    console.error('BETPRO_X_DISCOVERY_FOLLOW_REJECTED', JSON.stringify({ httpStatus: response.status, ...apiError }));
    return { ok: false, blockers: ['X_API_REJECTED_FOLLOW'], httpStatus: response.status, apiError, externalEffectsExecuted: false };
  }
  return { ok: true, targetUserId: text(targetUserId), following: payload?.data?.following === true, pendingFollow: payload?.data?.pending_follow === true, externalEffectsExecuted: true };
}

// -- 5. Follow RECOMMENDATIONS: a bounded, deduplicated, human-review-only list of relevant
// accounts. This performs no network call and no external effect whatsoever -- it only reads and
// writes the local recommendation log so the same account is not recommended again every cycle. A
// human reviews `listFollowRecommendations` output and decides, manually, whether to follow any of
// them from the real X app/account -- this code never does it for them.
export function followRecommendationDailyLimit(env = {}) { return boundedNumber(env.BETPRO_X_FOLLOW_RECOMMENDATION_DAILY_LIMIT, 5, 1, 20); }
export async function listFollowRecommendations(env = {}) {
  const recommendations = await readJson(kvStore(env), FOLLOW_RECOMMENDATIONS_KEY, []);
  return { ok: true, recommendations };
}
async function buildFollowRecommendations(env, candidates, options) {
  const kv = options.kv;
  const now = options.now;
  // Deliberately does NOT require BETPRO_X_ACCOUNT_USER_ID (owner directive, 2026-09-05
  // follow-up): that id is only ever needed to call the real follow endpoint as this account, and
  // this function never does that -- it only ever reads/writes a local recommendation log. Search
  // and reply discovery must never be gated on it either.
  const log = await readJson(kv, FOLLOW_RECOMMENDATIONS_KEY, []);
  const alreadyRecommended = new Set(log.map((entry) => entry.userId));
  const dailyLimit = followRecommendationDailyLimit(env);
  const todayDate = madridParts(now).date;
  const recommendedToday = log.filter((entry) => sameMadridDay(entry.recommendedAt, todayDate)).length;
  const remaining = Math.max(0, dailyLimit - recommendedToday);
  if (remaining <= 0) return { recommended: 0, skipped: candidates.length, blockers: ['X_FOLLOW_RECOMMENDATION_DAILY_LIMIT_REACHED'], entries: [] };

  const uniqueTargets = new Map();
  for (const candidate of candidates) {
    if (!candidate.authorId || alreadyRecommended.has(candidate.authorId) || uniqueTargets.has(candidate.authorId)) continue;
    uniqueTargets.set(candidate.authorId, candidate);
  }
  const targets = [...uniqueTargets.values()].slice(0, remaining);
  const entries = targets.map((candidate) => ({
    userId: candidate.authorId,
    username: candidate.authorUsername || null,
    matchedPostId: candidate.postId,
    relevanceScore: candidate.relevance?.score ?? null,
    state: 'PENDING_HUMAN_REVIEW',
    externalEffectsExecuted: false,
    recommendedAt: now
  }));
  if (entries.length > 0) await writeJson(kv, FOLLOW_RECOMMENDATIONS_KEY, [...log, ...entries].slice(-FOLLOW_RECOMMENDATIONS_RETAINED));
  return { recommended: entries.length, skipped: candidates.length - targets.length, blockers: [], entries };
}

// -- 6. Orchestration entrypoint: one bounded discovery+scoring+reply-drafting+follow pass. Fails
// closed (no search, no follow, no queueing) unless automatic publishing is explicitly enabled and
// OAuth is fully configured, exactly like the rest of the automatic-policy surface. Runs at most
// once per BETPRO_X_GROWTH_CYCLE_INTERVAL_MINUTES even if invoked every cron tick.
export async function runXGrowthCycle(env = {}, options = {}) {
  const now = text(options.now) || new Date().toISOString();
  const nowMs = Date.parse(now); const resolvedNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const empty = { candidatesFound: 0, safetyFiltered: 0, duplicatesSkipped: 0, eligibleForReview: 0, repliesQueued: 0, followRecommendations: [], followRecommendationsSkipped: 0 };

  const blockers = [];
  if (!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)) blockers.push('X_AUTOMATIC_POLICY_DISABLED');
  if (!oauthReady(env)) blockers.push('X_OAUTH_CREDENTIALS_INCOMPLETE');
  const kv = kvStore(env);
  if (!kv?.get || !kv?.put) blockers.push('MARKETING_KV_REQUIRED');
  if (blockers.length) return { ok: false, ran: false, blockers: [...new Set(blockers)], ...empty };

  const state = await readJson(kv, CYCLE_STATE_KEY, {});
  const intervalMs = boundedNumber(env.BETPRO_X_GROWTH_CYCLE_INTERVAL_MINUTES, 60, 30, 360) * 60000;
  const lastRunMs = Date.parse(state.lastRunAt || '');
  if (options.force !== true && Number.isFinite(lastRunMs) && resolvedNowMs - lastRunMs < intervalMs) {
    return { ok: true, ran: false, skipped: 'X_GROWTH_CYCLE_NOT_DUE', nextRunAt: new Date(lastRunMs + intervalMs).toISOString(), ...empty };
  }

  const term = text(options.term) || pickSearchTerm(now);
  const search = await searchRecentPosts(env, { ...options, now, term });
  if (!search.ok) {
    await writeJson(kv, CYCLE_STATE_KEY, { ...state, lastRunAt: now, lastResult: 'SEARCH_FAILED' });
    return { ok: false, ran: true, term, blockers: search.blockers || ['X_DISCOVERY_SEARCH_FAILED'], apiError: search.apiError || null, ...empty };
  }

  const engagedList = await readJson(kv, ENGAGED_POSTS_KEY, []);
  const engaged = new Set(engagedList);
  let safetyFiltered = 0; let duplicatesSkipped = 0;
  const eligible = [];
  for (const raw of search.candidates) {
    if (engaged.has(raw.postId)) { duplicatesSkipped += 1; continue; }
    const safety = safetyFilterCandidate(raw);
    if (!safety.safe) { safetyFiltered += 1; continue; }
    eligible.push(scoreDiscoveredPost(raw, { nowMs: resolvedNowMs }));
  }
  eligible.sort((a, b) => b.relevance.score - a.relevance.score);

  const maxReplies = boundedNumber(options.maxReplyCandidates, 3, 1, 5);
  const relevanceThreshold = Number.isFinite(options.minRelevanceScore) ? options.minRelevanceScore : 8;
  const replyCandidates = eligible.filter((candidate) => candidate.relevance.score >= relevanceThreshold).slice(0, maxReplies);

  const replyResults = await queueDiscoveredReplyCandidates(env, replyCandidates, { ...options, now });
  const successfullyQueued = replyResults.filter((result) => result.ok);
  if (successfullyQueued.length) {
    const updatedEngaged = [...engagedList, ...successfullyQueued.map((result) => result.postId)];
    await writeJson(kv, ENGAGED_POSTS_KEY, updatedEngaged.slice(-ENGAGED_POSTS_RETAINED));
  }

  // Recommendation-only: builds a PENDING_HUMAN_REVIEW list with zero external effect. This never
  // calls followAccount and never issues a network request -- see the file-level comment above.
  const followOutcome = await buildFollowRecommendations(env, eligible, { ...options, now, kv });

  await writeJson(kv, CYCLE_STATE_KEY, { lastRunAt: now, lastResult: 'OK', candidatesFound: search.candidates.length });

  return {
    ok: true,
    ran: true,
    term,
    query: search.query,
    candidatesFound: search.candidates.length,
    safetyFiltered,
    duplicatesSkipped,
    eligibleForReview: eligible.length,
    repliesQueued: successfullyQueued.length,
    replyBlockers: replyResults.filter((result) => !result.ok).map((result) => ({ postId: result.postId, blockers: result.blockers })),
    followRecommendations: followOutcome.entries,
    followRecommendationsSkipped: followOutcome.skipped,
    followRecommendationBlockers: followOutcome.blockers
  };
}

export { CYCLE_STATE_KEY, ENGAGED_POSTS_KEY, FOLLOW_RECOMMENDATIONS_KEY };
export default { searchRecentPosts, scoreDiscoveredPost, safetyFilterCandidate, draftReplyForCandidate, queueDiscoveredReplyCandidates, followAccount, listFollowRecommendations, runXGrowthCycle };
