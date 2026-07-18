import { publishApprovedXPost } from './x-controlled-publisher.js';

const QUEUE_KEY = 'betpro:marketing:multichannel:queue:v1';
const ERROR_KEY = 'betpro:marketing:multichannel:errors:v1';
const CHANNELS = new Set(['X', 'TELEGRAM_FREE', 'TELEGRAM_PREMIUM']);
const TELEGRAM_CHANNELS = new Set(['TELEGRAM_FREE', 'TELEGRAM_PREMIUM']);
const text = (value) => String(value ?? '').trim();

function nowIso(options = {}) { return text(options.now) || new Date().toISOString(); }
function id(prefix = 'mc') { return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
async function readJson(kv, key, fallback) { if (!kv?.get) return fallback; const raw = await kv.get(key); if (!raw) return fallback; try { return JSON.parse(raw); } catch { return fallback; } }
async function writeJson(kv, key, value) { if (!kv?.put) throw new Error('MARKETING_KV_REQUIRED'); await kv.put(key, JSON.stringify(value)); }

function channelCredentials(env, channel) {
  if (channel === 'TELEGRAM_FREE') return { token:text(env.TELEGRAM_BOT_TOKEN), chatId:text(env.BETPRO_TELEGRAM_FREE_CHAT_ID) };
  if (channel === 'TELEGRAM_PREMIUM') return { token:text(env.TELEGRAM_BOT_TOKEN), chatId:text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID) };
  return null;
}

function governedTelegramApproval(input = {}) {
  const blockers = [];
  if (input.governanceApproved !== true) blockers.push('GOVERNANCE_APPROVAL_REQUIRED');
  if (input.bet365Verified !== true) blockers.push('BET365_VERIFICATION_REQUIRED');
  if (input.committeeApproved !== true) blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if (input.evidenceComplete !== true) blockers.push('COMPLETE_EVIDENCE_REQUIRED');
  if (input.professionalDescriptionApproved !== true) blockers.push('PROFESSIONAL_DESCRIPTION_REQUIRED');
  if (!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if (!text(input.approvalReference)) blockers.push('GOVERNANCE_REFERENCE_REQUIRED');
  return { ok:blockers.length === 0, blockers };
}

export function buildMultichannelCampaign(input = {}, options = {}) {
  const channels = Array.isArray(input.channels) ? [...new Set(input.channels.map((value) => text(value).toUpperCase()).filter(Boolean))] : [];
  const content = input.content && typeof input.content === 'object' && !Array.isArray(input.content) ? input.content : {};
  const blockers = [];
  if (channels.length === 0) blockers.push('MARKETING_CHANNEL_REQUIRED');
  for (const channel of channels) if (!CHANNELS.has(channel)) blockers.push(`UNSUPPORTED_CHANNEL_${channel}`);
  for (const channel of channels) {
    if (!text(content[channel])) blockers.push(`CONTENT_REQUIRED_${channel}`);
    if (channel === 'X' && text(content[channel]).length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  }
  const telegramRequested = channels.some((channel) => TELEGRAM_CHANNELS.has(channel));
  const governance = governedTelegramApproval(input);
  if (telegramRequested) blockers.push(...governance.blockers);
  if (channels.includes('X') && input.humanReviewApproved !== true) blockers.push('X_HUMAN_REVIEW_REQUIRED');
  const createdAt = nowIso(options);
  const campaignId = text(input.id) || id('campaign');
  return {
    ok:blockers.length === 0,
    blockers:[...new Set(blockers)],
    campaign:{
      id:campaignId,
      evidenceReference:text(input.evidenceReference),
      approvalReference:text(input.approvalReference) || null,
      approvedBy:text(input.approvedBy) || (telegramRequested ? 'BETPRO_GOVERNED_PIPELINE' : null),
      governanceApproved:input.governanceApproved === true,
      bet365Verified:input.bet365Verified === true,
      committeeApproved:input.committeeApproved === true,
      evidenceComplete:input.evidenceComplete === true,
      professionalDescriptionApproved:input.professionalDescriptionApproved === true,
      humanReviewApproved:input.humanReviewApproved === true,
      createdAt,
      updatedAt:createdAt,
      jobs:channels.map((channel) => ({
        id:id(channel.toLowerCase()),
        campaignId,
        channel,
        content:text(content[channel]),
        state:TELEGRAM_CHANNELS.has(channel) ? 'GOVERNED_QUEUED' : 'APPROVED_QUEUED',
        attempts:0,
        maxAttempts:Math.max(1,Number(input.maxAttempts || 3)),
        scheduledFor:text(input.scheduledFor) || createdAt,
        externalEffectsExecuted:false
      }))
    }
  };
}

export async function enqueueMultichannelCampaign(env = {}, input = {}, options = {}) {
  const built = buildMultichannelCampaign(input, options);
  if (!built.ok) return built;
  const kv = env.MARKETING_KV || env.LIVE_KV;
  const queue = await readJson(kv, QUEUE_KEY, []);
  queue.push(built.campaign);
  await writeJson(kv, QUEUE_KEY, queue);
  return { ok:true, campaign:built.campaign, campaignDepth:queue.length };
}

export async function listMultichannelCampaigns(env = {}) { const queue = await readJson(env.MARKETING_KV || env.LIVE_KV, QUEUE_KEY, []); return { ok:true, campaigns:queue, campaignDepth:queue.length }; }
export async function listMultichannelErrors(env = {}) { const errors = await readJson(env.MARKETING_KV || env.LIVE_KV, ERROR_KEY, []); return { ok:true, errors }; }
async function appendError(env, entry) { const kv = env.MARKETING_KV || env.LIVE_KV; const errors = await readJson(kv, ERROR_KEY, []); errors.push(entry); await writeJson(kv, ERROR_KEY, errors.slice(-200)); }

async function publishTelegram(job, env, options = {}) {
  const credentials = channelCredentials(env, job.channel);
  if (!credentials?.token) return { ok:false, blockers:['TELEGRAM_BOT_TOKEN_REQUIRED'], externalEffectsExecuted:false };
  if (!credentials.chatId) return { ok:false, blockers:[`${job.channel}_CHAT_ID_REQUIRED`], externalEffectsExecuted:false };
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const response = await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`, { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ chat_id:credentials.chatId, text:job.content, disable_web_page_preview:true }) });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok || payload?.ok !== true) return { ok:false, blockers:['TELEGRAM_API_REJECTED_PUBLICATION'], httpStatus:response.status, externalEffectsExecuted:false };
  return { ok:true, channel:job.channel, messageId:payload?.result?.message_id ?? null, chatId:String(payload?.result?.chat?.id ?? credentials.chatId), externalEffectsExecuted:true };
}

async function publishJob(campaign, job, env, options = {}) {
  if (job.channel === 'X') return publishApprovedXPost({ channel:'X', state:'PENDING_HUMAN_REVIEW', content:job.content, humanReviewApproved:campaign.humanReviewApproved, approvedBy:campaign.approvedBy, approvalReference:campaign.approvalReference, evidenceReference:campaign.evidenceReference, externalEffectsExecuted:false }, env, options);
  return publishTelegram(job, env, options);
}

export async function processNextMultichannelJob(env = {}, options = {}) {
  const kv = env.MARKETING_KV || env.LIVE_KV;
  const campaigns = await readJson(kv, QUEUE_KEY, []);
  const now = new Date(nowIso(options)).getTime();
  let selectedCampaign = -1, selectedJob = -1;
  for (let campaignIndex = 0; campaignIndex < campaigns.length; campaignIndex += 1) {
    const jobIndex = campaigns[campaignIndex].jobs.findIndex((job) => ['GOVERNED_QUEUED','APPROVED_QUEUED'].includes(job.state) && new Date(job.scheduledFor).getTime() <= now);
    if (jobIndex >= 0) { selectedCampaign = campaignIndex; selectedJob = jobIndex; break; }
  }
  if (selectedCampaign < 0) return { ok:true, processed:false, campaignDepth:campaigns.length };
  const campaign = campaigns[selectedCampaign], job = campaign.jobs[selectedJob];
  job.state = 'PUBLISHING'; job.attempts += 1; campaign.updatedAt = nowIso(options); await writeJson(kv, QUEUE_KEY, campaigns);
  let result; try { result = await publishJob(campaign, job, env, options); } catch (error) { result = { ok:false, blockers:['MULTICHANNEL_UNHANDLED_ERROR'], detail:text(error?.message || error), externalEffectsExecuted:false }; }
  campaign.updatedAt = nowIso(options);
  if (result.ok) { job.state = 'PUBLISHED'; job.externalEffectsExecuted = true; job.publishedAt = nowIso(options); job.result = result; }
  else { job.state = job.attempts >= job.maxAttempts ? 'FAILED' : (TELEGRAM_CHANNELS.has(job.channel) ? 'GOVERNED_QUEUED' : 'APPROVED_QUEUED'); job.lastError = result; await appendError(env,{ campaignId:campaign.id, jobId:job.id, channel:job.channel, attempt:job.attempts, occurredAt:nowIso(options), result }); }
  campaign.jobs[selectedJob] = job; campaigns[selectedCampaign] = campaign; await writeJson(kv, QUEUE_KEY, campaigns);
  return { ok:result.ok, processed:true, campaign, job, result, campaignDepth:campaigns.length };
}

export default { buildMultichannelCampaign, enqueueMultichannelCampaign, listMultichannelCampaigns, listMultichannelErrors, processNextMultichannelJob };
