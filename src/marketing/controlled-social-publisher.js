const text = (value) => String(value ?? '').trim();

function telegramCredentials(env = {}, destination = 'FREE') {
  const normalizedDestination = text(destination).toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'FREE';
  const chatId = normalizedDestination === 'PRIVATE'
    ? text(env.BETPRO_TELEGRAM_PRIVATE_GROUP_ID || env.BETPRO_TELEGRAM_PRIVATE_CHANNEL_ID)
    : text(env.BETPRO_TELEGRAM_FREE_CHANNEL_ID || env.TELEGRAM_CHAT_ID || env.BETPRO_ALERT_CHAT_ID);

  return {
    token: text(env.BETPRO_TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN || env.BETPRO_ALERT_BOT_TOKEN),
    chatId,
    destination: normalizedDestination
  };
}

export function validateApprovedPublication(input = {}, env = {}) {
  const blockers = [];
  const channels = Array.isArray(input.channels) ? input.channels.map((item) => text(item).toUpperCase()) : [];
  const content = text(input.content);
  const state = text(input.state).toUpperCase();

  if (state !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (input.humanReviewApproved !== true) blockers.push('HUMAN_APPROVAL_REQUIRED');
  if (!text(input.approvedBy)) blockers.push('APPROVER_REQUIRED');
  if (!text(input.approvalReference)) blockers.push('APPROVAL_REFERENCE_REQUIRED');
  if (!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if (!content) blockers.push('CONTENT_REQUIRED');
  if (input.externalEffectsExecuted === true) blockers.push('EXTERNAL_EFFECT_ALREADY_EXECUTED');
  if (channels.length === 0) blockers.push('CHANNEL_REQUIRED');
  if (channels.some((channel) => !['X', 'TELEGRAM', 'TELEGRAM_PRIVATE'].includes(channel))) blockers.push('UNSUPPORTED_CHANNEL');
  if (channels.includes('X') && content.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');

  if (channels.includes('X')) {
    if (!text(env.BETPRO_X_CONSUMER_KEY)) blockers.push('X_CONSUMER_KEY_REQUIRED');
    if (!text(env.BETPRO_X_CONSUMER_SECRET)) blockers.push('X_CONSUMER_SECRET_REQUIRED');
    if (!text(env.BETPRO_X_ACCESS_TOKEN)) blockers.push('X_ACCESS_TOKEN_REQUIRED');
    if (!text(env.BETPRO_X_ACCESS_TOKEN_SECRET)) blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  }

  if (channels.includes('TELEGRAM')) {
    const credentials = telegramCredentials(env, 'FREE');
    if (!credentials.token) blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
    if (!credentials.chatId) blockers.push('TELEGRAM_FREE_CHANNEL_ID_REQUIRED');
  }

  if (channels.includes('TELEGRAM_PRIVATE')) {
    const credentials = telegramCredentials(env, 'PRIVATE');
    if (!credentials.token) blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
    if (!credentials.chatId) blockers.push('TELEGRAM_PRIVATE_GROUP_ID_REQUIRED');
  }

  return {
    ok: blockers.length === 0,
    blockers,
    request: {
      channels,
      content,
      state,
      approvedBy: text(input.approvedBy),
      approvalReference: text(input.approvalReference),
      evidenceReference: text(input.evidenceReference)
    }
  };
}

async function publishApprovedTelegramDestination(input = {}, env = {}, options = {}, destination = 'FREE') {
  const channel = destination === 'PRIVATE' ? 'TELEGRAM_PRIVATE' : 'TELEGRAM';
  const validation = validateApprovedPublication({ ...input, channels: [channel] }, env);
  if (!validation.ok) return { ok: false, channel, blockers: validation.blockers, externalEffectsExecuted: false };

  const credentials = telegramCredentials(env, destination);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const response = await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: credentials.chatId, text: validation.request.content, disable_web_page_preview: true })
  });
  let payload = {};
  try { payload = await response.json(); } catch {}
  if (!response.ok || payload?.ok !== true) {
    return { ok: false, channel, blockers: ['TELEGRAM_API_REJECTED_PUBLICATION'], httpStatus: response.status, externalEffectsExecuted: false };
  }
  return { ok: true, channel, destination: credentials.destination, messageId: payload?.result?.message_id ?? null, externalEffectsExecuted: true };
}

export async function publishApprovedToTelegram(input = {}, env = {}, options = {}) {
  return publishApprovedTelegramDestination(input, env, options, 'FREE');
}

export async function publishApprovedToPrivateTelegram(input = {}, env = {}, options = {}) {
  return publishApprovedTelegramDestination(input, env, options, 'PRIVATE');
}

export default { validateApprovedPublication, publishApprovedToTelegram, publishApprovedToPrivateTelegram };