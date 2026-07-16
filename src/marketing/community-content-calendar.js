const WINDOWS = Object.freeze([
  { id: 'MORNING', startHour: 8, endHour: 11, objective: 'EDUCATE', topic: 'FOOTBALL_DATA' },
  { id: 'MIDDAY', startHour: 12, endHour: 16, objective: 'ENGAGE', topic: 'COMMUNITY_QUESTION' },
  { id: 'EVENING', startHour: 17, endHour: 21, objective: 'BUILD_TRUST', topic: 'BUILDING_IN_PUBLIC' }
]);

function hourFrom(value) {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  return Number.isNaN(date.getTime()) ? null : date.getUTCHours();
}

function activeWindow(hour) {
  return WINDOWS.find((window) => hour >= window.startHour && hour <= window.endHour) || null;
}

export function planCommunityContent(input = {}) {
  const blockers = [];
  const hour = hourFrom(input.now);
  if (hour === null) blockers.push('VALID_TIME_REQUIRED');
  if (input.publish === true || input.xPublish === true || input.telegramSend === true) {
    blockers.push('PUBLISHING_DISABLED');
  }

  const window = hour === null ? null : activeWindow(hour);
  if (!window) blockers.push('NO_ACTIVE_CONTENT_WINDOW');

  return {
    ok: blockers.length === 0,
    state: blockers.length === 0 ? 'DRAFT_SLOT_READY' : 'BLOCKED',
    slot: window ? {
      ...window,
      channels: {
        x: { enabled: false, maxCharacters: 280 },
        telegramFree: { enabled: false }
      },
      humanReviewRequired: true
    } : null,
    blockers,
    safety: {
      draftOnly: true,
      canPublish: false,
      canSendTelegram: false,
      canPostX: false,
      humanReviewRequired: true
    }
  };
}

export { WINDOWS };
export default { planCommunityContent, WINDOWS };
