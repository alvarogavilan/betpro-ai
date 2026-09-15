import { normalizeTelegramDestinations, telegramTokenCandidates, publicTelegramChat, recoverPublicTelegramChat } from './live-telegram-fanout.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';
import { unitStakePerformance } from './unit-stake-performance.js';
import { detectRapidSport, rapidSportEmoji } from '../editorial/rapid-sports-presentation.js';
import { outcomePresentation, originalTelegramDelivery, originalXPublication, friendlyMarket, friendlySelection } from './automatic-shadow-settlement.js';
import { dailyClosing } from '../marketing/settlement-motivational-closings.js';
import { logicalIdentity } from './duplicate-pending-pick-cleanup.js';

// 2026-09-15 (real CEO report: "al final de cada día... que aparezcan todos los picks del día,
// junto a las unidades sumadas o perdidas... y al final una frase motivadora... para... distinguir
// donde empiezan los nuevos picks del día siguiente porque todo está muy lioso"). One digest per
// Madrid calendar day, sent once (idempotent) shortly after that day rolls over, covering every
// pick that was actually shown publicly (Telegram or X) and settled with an official result --
// never ANALYSIS_ONLY records, which by design never reach a public channel in the first place.
const PREFIX = 'betpro:shadow:picks:';
const DIGEST_TTL_SECONDS = 60 * 60 * 24 * 30;
function clean(v) { return String(v ?? '').trim(); }
function enabled(v) { return v === true || clean(v).toLowerCase() === 'true'; }
function escapeHtml(value) { return clean(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function madridDate(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(nowMs));
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}
function previousMadridDate(nowMs = Date.now()) { return madridDate(nowMs - 24 * 60 * 60 * 1000); }
function madridDateOf(value) { const ms = Date.parse(value || ''); return Number.isFinite(ms) ? madridDate(ms) : null; }
function friendlyDateLabel(dateKey) {
  const ms = Date.parse(`${dateKey}T12:00:00Z`);
  if (!Number.isFinite(ms)) return dateKey;
  const label = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

async function readAll(env, prefix) {
  const kv = env?.LIVE_KV;
  if (!kv?.list || !kv?.get) return [];
  let cursor, out = [];
  do {
    const page = await kv.list({ prefix, limit: 1000, cursor });
    const keys = (page?.keys || []).filter(k => !k.name.endsWith(':latest'));
    for (let i = 0; i < keys.length; i += 50) {
      const batch = await Promise.all(keys.slice(i, i + 50).map(async k => { try { const raw = await kv.get(k.name); return raw ? JSON.parse(raw) : null; } catch { return null; } }));
      out.push(...batch.filter(Boolean));
    }
    cursor = page?.list_complete === false ? page?.cursor : undefined;
  } while (cursor);
  return out;
}
function wasPubliclyDelivered(record = {}) {
  return Boolean(originalTelegramDelivery(record, 'free') || originalTelegramDelivery(record, 'premium') || originalXPublication(record));
}
// 2026-09-15 (real CEO report: "de los cuales 3 picks es el mismo"): pre-existing duplicate shadow
// records for the same real-world fixture+market+selection (minted before the recordId dedup fix
// in duplicate-pending-pick-cleanup.js) each settle and deliver independently, so without collapsing
// them here the digest lists the same real bet multiple times. Reuses the exact same identity
// formula claimLogicalSettlement() already uses to block duplicate settlement notifications, keeping
// only the earliest-created record per identity (the original pick); a record whose identity can't
// be computed (missing fixtureId/market/selection) is kept as-is rather than silently dropped.
function dedupedByLogicalIdentity(records = []) {
  const byIdentity = new Map(), unidentifiable = [];
  for (const record of records) {
    const identity = logicalIdentity(record);
    if (!identity) { unidentifiable.push(record); continue; }
    const existing = byIdentity.get(identity);
    if (!existing || Date.parse(record.createdAt || 0) < Date.parse(existing.createdAt || 0)) byIdentity.set(identity, record);
  }
  return [...byIdentity.values(), ...unidentifiable];
}
export async function settledPicksForDay(env, dateKey) {
  const all = await readAll(env, PREFIX);
  const eligible = all.filter(record => clean(record?.state) === 'SETTLED' && record?.settlement?.settled === true && madridDateOf(record?.settlement?.settledAt) === dateKey && wasPubliclyDelivered(record));
  return dedupedByLogicalIdentity(eligible).sort((a, b) => Date.parse(a?.settlement?.settledAt || 0) - Date.parse(b?.settlement?.settledAt || 0));
}
function pickLine(record, index) {
  const pub = record.publication || {}, sport = detectRapidSport(pub), presentation = outcomePresentation(record?.settlement?.outcome);
  const odds = Number(record.odds ?? pub.odds), selection = friendlySelection(record, sport), market = friendlyMarket(pub.market || record.market, sport);
  const teams = pub.homeTeam && pub.awayTeam ? `${pub.homeTeam} vs ${pub.awayTeam}` : clean(pub.homeTeam || pub.awayTeam) || 'Evento';
  const oddsLabel = Number.isFinite(odds) ? ` @${odds.toFixed(2)}` : '';
  return `${index}. ${rapidSportEmoji(sport)} ${escapeHtml(teams)} — ${escapeHtml(market)} · ${escapeHtml(selection)}${oddsLabel} — ${presentation.icon} ${presentation.label}`;
}
export function dailyDigestTelegramText(dateKey, records = []) {
  const perf = unitStakePerformance(records);
  const won = perf.outcomes.WON || 0, lost = perf.outcomes.LOST || 0, pushVoid = (perf.outcomes.PUSH || 0) + (perf.outcomes.VOID || 0);
  const net = perf.netProfitEuros, netLabel = `${net >= 0 ? '+' : ''}${net.toFixed(2)}u`;
  const closing = dailyClosing(net, dateKey);
  const lines = records.length ? records.map((r, i) => pickLine(r, i + 1)) : ['Sin picks liquidados hoy.'];
  return [
    '📅 <b>CIERRE DEL DÍA — BETPRO AI</b>',
    `🗓 ${escapeHtml(friendlyDateLabel(dateKey))}`,
    '━━━━━━━━━━━━━━━━━━━━', '',
    ...lines, '',
    '📊 <b>RESUMEN DEL DÍA</b>',
    `✅ Ganadas: ${won}`,
    `❌ Perdidas: ${lost}`,
    `🟡 Push/Anuladas: ${pushVoid}`,
    `💰 Unidades netas: <b>${netLabel}</b>`,
    perf.roiPercent !== null ? `📈 ROI: ${perf.roiPercent.toFixed(1)}%` : null, '',
    `💬 ${escapeHtml(closing)}`, '',
    '━━━━━━━━━━━━━━━━━━━━',
    '🔚 <b>FIN DEL DÍA</b> — a partir de aquí empiezan los picks de mañana ⬇️'
  ].filter(v => v !== null).join('\n');
}
export function dailyDigestXText(dateKey, records = []) {
  const perf = unitStakePerformance(records);
  const won = perf.outcomes.WON || 0, lost = perf.outcomes.LOST || 0, pushVoid = (perf.outcomes.PUSH || 0) + (perf.outcomes.VOID || 0);
  const net = perf.netProfitEuros, netLabel = `${net >= 0 ? '+' : ''}${net.toFixed(2)}u`;
  const closing = dailyClosing(net, dateKey), tags = '#BetProAI #ResumenDiario';
  let content = ['📅 CIERRE DEL DÍA · BETPRO AI', `✅${won} ❌${lost} 🟡${pushVoid}`, `💰 Unidades: ${netLabel}${perf.roiPercent !== null ? ` · ROI ${perf.roiPercent.toFixed(1)}%` : ''}`, closing, tags].join('\n');
  if (content.length <= 280) return content;
  const compactClosing = closing.length > 60 ? `${closing.slice(0, 59).trim()}…` : closing;
  content = ['📅 CIERRE DEL DÍA · BETPRO AI', `✅${won} ❌${lost} 🟡${pushVoid}`, `💰 ${netLabel}`, compactClosing, tags].join('\n');
  if (content.length <= 280) return content;
  return `${content.slice(0, 280 - tags.length - 1).trimEnd()}\n${tags}`;
}
async function sendDigestTelegram(fetchImpl, token, chatId, message) {
  const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML', disable_web_page_preview: true }) });
  let body = {}; try { body = await response.json(); } catch {}
  return response?.ok && body?.ok === true && body?.result?.message_id !== undefined ? { ok: true, messageId: body.result.message_id } : { ok: false, status: response?.status ?? 0, error: clean(body?.description) || 'DAILY_DIGEST_TELEGRAM_SEND_FAILED' };
}
async function publishDigestTelegram(env, dateKey, message, options = {}) {
  const destinations = normalizeTelegramDestinations(['free', 'premium']), fetchImpl = options.fetchImpl || fetch, results = [];
  for (const channel of destinations) {
    const key = `betpro:daily-digest:telegram-published:${channel}:${dateKey}`, existing = await env.LIVE_KV.get(key);
    if (existing) { results.push({ channel, ok: true, duplicate: true }); continue; }
    let resolvedChat = publicTelegramChat(env, channel);
    if (!resolvedChat?.chatId) resolvedChat = await recoverPublicTelegramChat(env, channel);
    const chatId = clean(resolvedChat?.chatId);
    if (!chatId) { results.push({ channel, ok: false, error: 'PUBLIC_TELEGRAM_CHAT_REQUIRED' }); continue; }
    const credentials = telegramTokenCandidates(env, channel);
    if (!credentials.length) { results.push({ channel, ok: false, error: 'TELEGRAM_BOT_TOKEN_REQUIRED' }); continue; }
    let sent = null;
    for (const credential of credentials) { sent = await sendDigestTelegram(fetchImpl, credential.token, chatId, message); if (sent.ok) break; }
    results.push({ channel, ...sent });
    if (sent.ok) await env.LIVE_KV.put(key, JSON.stringify({ dateKey, channel, messageId: sent.messageId, publishedAt: new Date().toISOString() }), { expirationTtl: DIGEST_TTL_SECONDS });
  }
  return { ok: results.length > 0 && results.every(r => r.ok), results };
}
async function publishDigestX(env, dateKey, content, options = {}) {
  const key = `betpro:daily-digest:x-published:${dateKey}`, existing = await env.LIVE_KV.get(key);
  if (existing) return { ok: true, duplicate: true };
  const result = await publishApprovedXPost({ state: 'CEO_MANUAL_OVERRIDE', humanReviewApproved: true, approvedBy: 'CEO_MANUAL_OVERRIDE', approvalReference: `daily-digest:${dateKey}`, evidenceReference: `daily-digest:${dateKey}`, content, externalEffectsExecuted: false }, env, { fetchImpl: options.fetchImpl || fetch });
  if (result.ok) await env.LIVE_KV.put(key, JSON.stringify({ dateKey, postId: result.postId, publishedAt: new Date().toISOString() }), { expirationTtl: DIGEST_TTL_SECONDS });
  return result;
}
export async function runDailyPickDigestCycle(env = {}, options = {}) {
  if (!enabled(env.BETPRO_DAILY_DIGEST_ENABLED)) return { ok: true, skipped: true, reason: 'DAILY_DIGEST_DISABLED' };
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return { ok: false, skipped: true, reason: 'LIVE_KV_REQUIRED' };
  const nowMs = options.nowMs ?? Date.now(), dateKey = previousMadridDate(nowMs);
  const claimKey = `betpro:daily-digest:claimed:${dateKey}`;
  const alreadyClaimed = await env.LIVE_KV.get(claimKey);
  if (alreadyClaimed) return { ok: true, skipped: true, reason: 'ALREADY_PUBLISHED_FOR_DATE', dateKey };
  const records = await settledPicksForDay(env, dateKey);
  const telegramMessage = dailyDigestTelegramText(dateKey, records), xContent = dailyDigestXText(dateKey, records);
  const telegram = await publishDigestTelegram(env, dateKey, telegramMessage, options).catch(error => ({ ok: false, error: clean(error?.message || error) }));
  const x = await publishDigestX(env, dateKey, xContent, options).catch(error => ({ ok: false, error: clean(error?.message || error) }));
  if (telegram.ok || x.ok) await env.LIVE_KV.put(claimKey, JSON.stringify({ dateKey, at: new Date(nowMs).toISOString(), pickCount: records.length, telegramOk: telegram.ok === true, xOk: x.ok === true }), { expirationTtl: DIGEST_TTL_SECONDS });
  return { ok: true, dateKey, pickCount: records.length, telegram, x };
}
export async function readDailyDigestStatus(env = {}, dateKey = previousMadridDate()) {
  if (!env?.LIVE_KV?.get) return null;
  try { const raw = await env.LIVE_KV.get(`betpro:daily-digest:claimed:${dateKey}`); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export { madridDate, previousMadridDate, friendlyDateLabel };
export default { runDailyPickDigestCycle, settledPicksForDay, dailyDigestTelegramText, dailyDigestXText, readDailyDigestStatus };
