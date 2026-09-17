import { buildBet365WebSocketUrl } from '../ingestion/odds-api-io-bet365-websocket-capability.js';
import { persistStreamMessage } from '../operations/bet365-websocket-proxy.js';

// EMERGENCY COST QUARANTINE — 2026-09-17 / Cloudflare case #02331941
// This Durable Object previously persisted status on every websocket message and scheduled
// recurring alarms. During the billing investigation it MUST fail closed even if a stale
// deployment/config accidentally exposes a binding or calls /start. Re-enabling requires BOTH
// an explicit code change here and a reviewed deployment; an environment variable alone cannot
// bypass this guard.
const EMERGENCY_DURABLE_OBJECT_QUARANTINE = true;

const RECONNECT_BASE_DELAY_MS = 5000;
const RECONNECT_MAX_DELAY_MS = 5 * 60 * 1000;
const RECONNECT_MAX_ATTEMPTS_FOR_BACKOFF = 6;
const ALARM_INTERVAL_MS = 30 * 1000;
const STATUS_KEY = 'durable_object:bet365-live-stream:status:v1';

function text(value) { return String(value ?? '').trim(); }

function reconnectDelayMs(attempts) {
  const bounded = Math.max(0, Math.min(RECONNECT_MAX_ATTEMPTS_FOR_BACKOFF, Number(attempts) || 0));
  return Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_BASE_DELAY_MS * (2 ** bounded));
}

class Bet365LiveStreamDurableObject {
  constructor(state, env, options = {}) {
    this.state = state;
    this.env = env;
    this.createSocket = options.createSocket || (url => new WebSocket(url));
    this.persistMessage = options.persistMessage || persistStreamMessage;
    this.knownUpstreamRateLimit = options.knownUpstreamRateLimit || null;
    this.socket = null;
    this.connectionState = EMERGENCY_DURABLE_OBJECT_QUARANTINE ? 'QUARANTINED' : 'IDLE';
    this.reconnectAttempts = 0;
    this.messages = 0;
    this.bet365Messages = 0;
    this.lastSeq = null;
    this.lastMessageAt = null;
    this.lastCloseCode = null;
    this.lastError = EMERGENCY_DURABLE_OBJECT_QUARANTINE ? 'EMERGENCY_COST_QUARANTINE' : null;
  }

  quarantineResponse() {
    return new Response(JSON.stringify({
      ok: false,
      quarantined: true,
      error: 'EMERGENCY_COST_QUARANTINE',
      case: '02331941',
      writesDisabled: true,
      alarmsDisabled: true,
      websocketDisabled: true
    }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }

  async fetch(request) {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return this.quarantineResponse();
    const url = new URL(request.url);
    if (url.pathname === '/status') return this.statusResponse();
    if (url.pathname === '/start') { await this.ensureConnected(); return this.statusResponse(); }
    if (url.pathname === '/stop') { this.disconnect('manual_stop'); await this.persistStatus(); return this.statusResponse(); }
    return new Response(JSON.stringify({ ok: false, error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
  }

  async alarm() {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return;
    await this.ensureConnected();
  }

  isOpen() { return Number(this.socket?.readyState) === 1; }

  async ensureConnected(nowMs = Date.now()) {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return { ok: false, quarantined: true, reason: 'EMERGENCY_COST_QUARANTINE' };
    if (this.socket && this.isOpen()) return { ok: true, alreadyOpen: true };
    if (this.knownUpstreamRateLimit) {
      const cooldown = await this.knownUpstreamRateLimit(this.env, nowMs).catch(() => null);
      if (cooldown) {
        this.connectionState = 'RATE_LIMIT_COOLDOWN';
        await this.persistStatus();
        await this.scheduleAlarm(Math.max(ALARM_INTERVAL_MS, Number(cooldown.remainingMs) || ALARM_INTERVAL_MS));
        return { ok: false, reason: 'KNOWN_UPSTREAM_RATE_LIMIT', cooldown };
      }
    }
    try {
      const { url } = buildBet365WebSocketUrl(this.env, { status: 'live' });
      const socket = this.createSocket(url);
      this.wireSocket(socket);
      this.socket = socket;
      this.connectionState = 'CONNECTING';
      this.lastError = null;
    } catch (error) {
      this.connectionState = 'ERROR';
      this.lastError = text(error?.message || error) || 'DURABLE_OBJECT_SOCKET_CONSTRUCTOR_ERROR';
      await this.persistStatus();
      await this.scheduleReconnect();
      return { ok: false, reason: this.lastError };
    }
    await this.persistStatus();
    await this.scheduleAlarm(ALARM_INTERVAL_MS);
    return { ok: true, connecting: true };
  }

  wireSocket(socket) {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return;
    socket.addEventListener('open', () => {
      this.connectionState = 'OPEN';
      this.reconnectAttempts = 0;
      this.persistStatus().catch(() => {});
    });
    socket.addEventListener('message', event => {
      this.messages += 1;
      this.lastMessageAt = new Date().toISOString();
      let msg = null;
      try { msg = JSON.parse(String(event?.data ?? '')); } catch { this.persistStatus().catch(() => {}); return; }
      if (msg && Number.isFinite(Number(msg.seq))) this.lastSeq = Number(msg.seq);
      const isBet365 = Boolean(msg) && text(msg.bookie).toLowerCase() === 'bet365';
      if (isBet365) {
        this.bet365Messages += 1;
        if (['updated', 'created'].includes(text(msg.type))) {
          this.persistMessage(this.env, msg, Date.now()).catch(() => null);
        }
      }
      this.persistStatus().catch(() => {});
    });
    socket.addEventListener('close', event => {
      this.connectionState = 'CLOSED';
      this.lastCloseCode = Number(event?.code) || 0;
      this.socket = null;
      this.persistStatus().catch(() => {});
      this.scheduleReconnect().catch(() => {});
    });
    socket.addEventListener('error', () => {
      this.connectionState = 'ERROR';
      this.persistStatus().catch(() => {});
    });
  }

  disconnect(reason = 'stopped') {
    try { this.socket?.close?.(1000, reason); } catch { /* best-effort close */ }
    this.socket = null;
    this.connectionState = EMERGENCY_DURABLE_OBJECT_QUARANTINE ? 'QUARANTINED' : 'STOPPED';
  }

  async scheduleReconnect() {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return;
    this.reconnectAttempts += 1;
    await this.scheduleAlarm(reconnectDelayMs(this.reconnectAttempts));
  }

  async scheduleAlarm(delayMs) {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return;
    if (!this.state?.storage?.setAlarm) return;
    try { await this.state.storage.setAlarm(Date.now() + Math.max(1000, Number(delayMs) || ALARM_INTERVAL_MS)); } catch { /* best-effort scheduling */ }
  }

  async persistStatus() {
    const status = {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      mode: EMERGENCY_DURABLE_OBJECT_QUARANTINE ? 'EMERGENCY_COST_QUARANTINE' : 'BET365_DURABLE_LIVE_STREAM',
      bookmaker: 'Bet365',
      connectionState: this.connectionState,
      reconnectAttempts: this.reconnectAttempts,
      messages: this.messages,
      bet365Messages: this.bet365Messages,
      lastSeq: this.lastSeq,
      lastMessageAt: this.lastMessageAt,
      lastCloseCode: this.lastCloseCode,
      lastError: this.lastError,
      safety: { bet365Only: true, noFabricatedOdds: true, humanReviewRequired: true, noAutoBetting: true, emergencyWritesDisabled: EMERGENCY_DURABLE_OBJECT_QUARANTINE }
    };
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return status;
    if (this.state?.storage?.put) { try { await this.state.storage.put(STATUS_KEY, status); } catch { /* best-effort */ } }
    if (this.env?.LIVE_KV?.put) { try { await this.env.LIVE_KV.put(STATUS_KEY, JSON.stringify(status), { expirationTtl: 24 * 60 * 60 }); } catch { /* best-effort */ } }
    return status;
  }

  async statusResponse() {
    if (EMERGENCY_DURABLE_OBJECT_QUARANTINE) return this.quarantineResponse();
    let status = null;
    if (this.state?.storage?.get) { try { status = await this.state.storage.get(STATUS_KEY); } catch { status = null; } }
    if (!status) status = { connectionState: this.connectionState, messages: this.messages, bet365Messages: this.bet365Messages };
    return new Response(JSON.stringify({ ok: true, status }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
}

export { Bet365LiveStreamDurableObject, STATUS_KEY, reconnectDelayMs, RECONNECT_BASE_DELAY_MS, RECONNECT_MAX_DELAY_MS, ALARM_INTERVAL_MS, EMERGENCY_DURABLE_OBJECT_QUARANTINE };
export default Bet365LiveStreamDurableObject;
