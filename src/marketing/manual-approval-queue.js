function text(value) {
  return String(value ?? '').trim();
}

function normalizeChannel(value) {
  const channel = text(value).toUpperCase();
  return channel === 'X' || channel === 'TELEGRAM_FREE' ? channel : '';
}

export function buildManualApprovalQueue(items = [], now = new Date().toISOString()) {
  const queue = [];
  const blocked = [];

  for (const item of items) {
    const channel = normalizeChannel(item?.channel);
    const content = text(item?.content);
    const sourcePackId = text(item?.sourcePackId);
    const blockers = [];

    if (!channel) blockers.push('SUPPORTED_CHANNEL_REQUIRED');
    if (!content) blockers.push('CONTENT_REQUIRED');
    if (!sourcePackId) blockers.push('SOURCE_PACK_REQUIRED');
    if (item?.publish === true || item?.send === true || item?.autoPublish === true) blockers.push('EXTERNAL_EFFECTS_DISABLED');

    const normalized = {
      id: text(item?.id) || `${channel || 'UNKNOWN'}-${queue.length + blocked.length + 1}`,
      channel,
      content,
      sourcePackId,
      state: blockers.length ? 'BLOCKED' : 'PENDING_HUMAN_REVIEW',
      humanReviewRequired: true,
      humanReviewApproved: false,
      externalEffectsExecuted: false,
      createdAt: now,
      blockers
    };

    if (blockers.length) blocked.push(normalized);
    else queue.push(normalized);
  }

  return {
    ok: queue.length > 0,
    state: queue.length ? 'MANUAL_MARKETING_QUEUE_READY' : 'NO_REVIEWABLE_CONTENT',
    queue,
    blocked,
    safety: {
      xAutomaticPublishing: false,
      telegramAutomaticSending: false,
      humanReviewRequired: true,
      externalEffectsAllowed: false
    }
  };
}

export default { buildManualApprovalQueue };
