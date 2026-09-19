// NotificationAdapter - Telegram/X are OPTIONAL outputs, never a
// requirement for BetPro Core to function. A pick reaching
// PENDING_HUMAN_REVIEW is a complete, durable outcome on its own (stored
// in Shadow Ledger via StorageAdapter) - notification is a best-effort
// side channel layered on top, never a gate.
'use strict';

/**
 * @typedef {Object} NotificationResult
 * @property {boolean} ok
 * @property {boolean} skipped
 * @property {string|null} reason
 */

/**
 * @typedef {Object} NotificationAdapter
 * @property {string} name
 * @property {boolean} configured
 * @property {(message: {title: string, body: string, meta?: object}) => Promise<NotificationResult>} send
 */

/**
 * A notification adapter that always reports "not configured, skipped" -
 * used when no real adapter is wired, or as the safe fallback if the real
 * one throws. Never lets a notification failure propagate into the
 * caller's success/failure state.
 * @param {string} name
 * @returns {NotificationAdapter}
 */
export function nullNotificationAdapter(name = 'none') {
  return {
    name,
    configured: false,
    async send() {
      return { ok: false, skipped: true, reason: 'notification_adapter_not_configured' };
    },
  };
}

/**
 * Wraps any send function so a thrown error or rejected promise never
 * escapes - notification is always best-effort, never a gate on the core
 * pick lifecycle (a Telegram outage must never make a pick "disappear").
 * @param {string} name
 * @param {(message: object) => Promise<NotificationResult>} sendFn
 * @returns {NotificationAdapter}
 */
export function safeNotificationAdapter(name, sendFn) {
  return {
    name,
    configured: true,
    async send(message) {
      try {
        return await sendFn(message);
      } catch (err) {
        return { ok: false, skipped: false, reason: `notification_failed: ${err?.message || err}` };
      }
    },
  };
}
