import { buildBet365WebSocketUrl } from '../ingestion/odds-api-io-bet365-websocket-capability.js';
import { persistStreamMessage } from '../operations/bet365-websocket-proxy.js';

// P0 2026-09-11 (CEO directive: "quiero tener a Bet365 como si yo estuviera dentro siguiendo
// cualquier evento al segundo... todo por funcionamiento propio sin depender de nada"). The
// on-demand proxy in bet365-websocket-proxy.js only stays connected for as long as some external
// client keeps its own socket open -- nobody does that autonomously. A Cloudflare Durable Object
// is the one primitive that can hold a single, always-on outbound connection to odds-api.io's
// real Bet365 websocket feed (wss://api.odds-api.io/v3/ws) independent of any inbound request,
// reconnecting on its own with backoff, persisting every real Bet365 market update the instant it
// arrives via the SAME persistStreamMessage() the on-demand proxy already uses -- never a second,
// divergent persistence path. This requires BOTH odds-api.io websocket access (currently refused,
// same free-plan limitation blocking the 500-req/day REST cap) and Cloudflare's Workers Paid plan
// (Durable Objects do not exist on the free Workers plan) -- neither is active yet as of writing.
// This class is deliberately self-contained and network-free at construction time so it can be
// unit-tested in plain Node: the WebSocket constructor and the storage/alarm surface are the only
// Workers-runtime primitives it touches, both injectable via options for tests.

// P0 2026-09-17 (real CEO emergency: Cloudflare billed $27,411.91 for Aug 17 - Sep 16, 2026,
// $27,229.00 of it "Durable Objects Storage Rows Written" -- ~$2,000/day and climbing). This is
// the only class in the entire codebase that touches state.storage (grep-confirmed). Root cause:
// persistStatus() below called this.state.storage.put() unconditionally on every single websocket
// message (not just Bet365 ones, not just state transitions), for as long as this instance's
// always-on connection to odds-api.io's live feed stayed open -- a busy live feed across every
// concurrent football match produces enough messages to explain millions of row-writes a month.
// FAIL_CLOSED_COST_EMERGENCY hard-stops every write, every new connection and every alarm
// reschedule: it is the single gate every method below checks first. This does NOT delete any
// already-written data (state.storage.get / KV reads for /status still work) -- it only stops
// new writes and new connections, per explicit owner instruction to preserve evidence while
// finding and fixing the real root cause (batching/throttling persistStatus() instead of calling
// it per-message) before ever re-enabling this.
const FAIL_CLOSED_COST_EMERGENCY = true;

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
    this.connectionState = 'IDLE';
    this.reconnectAttempts = 0;
    this.messages = 0;
    this.bet365Messages = 0;
    this.lastSeq = null;
    this.lastMessageAt = null;
    this.lastCloseCode = null;
    this.lastError = null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/status') return this.statusResponse();
    if (url.pathname === '/start') { await this.ensureConnected(); return this.statusResponse(); }
    if (url.pathname === '/stop') { this.disconnect('manual_stop'); await this.persistStatus(); return this.statusResponse(); }
    return new Response(JSON.stringify({ ok: false, error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
  }

  async alarm() {
    if (FAIL_CLOSED_COST_EMERGENCY) { this.disconnect('fail_closed_cost_emergency'); return; }
    await this.ensureConnected();
  }

  isOpen() { return Number(this.socket?.readyState) === 1; }

  async ensureConnected(nowMs = Date.now()) {
    if (FAIL_CLOSED_COST_EMERGENCY) {
      this.disconnect('fail_closed_cost_emergency');
      this.connectionState = 'FAIL_CLOSED_COST_EMERGENCY';
      return { ok: false, reason: 'FAIL_CLOSED_COST_EMERGENCY' };
    }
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
        if (!FAIL_CLOSED_COST_EMERGENCY && ['updated', 'created'].includes(text(msg.type))) {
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
    this.connectionState = 'STOPPED';
  }

  async scheduleReconnect() {
    this.reconnectAttempts += 1;
    await this.scheduleAlarm(reconnectDelayMs(this.reconnectAttempts));
  }

  async scheduleAlarm(delayMs) {
    if (FAIL_CLOSED_COST_EMERGENCY) return;
    if (!this.state?.storage?.setAlarm) return;
    try { await this.state.storage.setAlarm(Date.now() + Math.max(1000, Number(delayMs) || ALARM_INTERVAL_MS)); } catch { /* best-effort scheduling */ }
  }

  async persistStatus() {
    const status = {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      mode: FAIL_CLOSED_COST_EMERGENCY ? 'FAIL_CLOSED_COST_EMERGENCY' : 'BET365_DURABLE_LIVE_STREAM',
      bookmaker: 'Bet365',
      connectionState: this.connectionState,
      reconnectAttempts: this.reconnectAttempts,
      messages: this.messages,
      bet365Messages: this.bet365Messages,
      lastSeq: this.lastSeq,
      lastMessageAt: this.lastMessageAt,
      lastCloseCode: this.lastCloseCode,
      lastError: this.lastError,
      safety: { bet365Only: true, noFabricatedOdds: true, humanReviewRequired: true, noAutoBetting: true }
    };
    if (FAIL_CLOSED_COST_EMERGENCY) return status;
    if (this.state?.storage?.put) { try { await this.state.storage.put(STATUS_KEY, status); } catch { /* best-effort */ } }
    if (this.env?.LIVE_KV?.put) { try { await this.env.LIVE_KV.put(STATUS_KEY, JSON.stringify(status), { expirationTtl: 24 * 60 * 60 }); } catch { /* best-effort */ } }
    return status;
  }

  async statusResponse() {
    let status = null;
    if (this.state?.storage?.get) { try { status = await this.state.storage.get(STATUS_KEY); } catch { status = null; } }
    if (!status) status = { connectionState: this.connectionState, messages: this.messages, bet365Messages: this.bet365Messages };
    return new Response(JSON.stringify({ ok: true, status }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
}

export { Bet365LiveStreamDurableObject, STATUS_KEY, reconnectDelayMs, RECONNECT_BASE_DELAY_MS, RECONNECT_MAX_DELAY_MS, ALARM_INTERVAL_MS };
export default Bet365LiveStreamDurableObject;
