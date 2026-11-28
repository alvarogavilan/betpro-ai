// Avisos por Telegram. Dos tipos bien distintos: LIVE GOLES y ARBITRAJE.
export const html = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pct = (x) => `${(x * 100).toFixed(0)} %`;
const eur = (x) => `${Number(x).toFixed(2).replace('.', ',')} €`;

export function golesMessage(c, webBase) {
  return [
    '⚽ <b>LIVE GOLES</b>',
    `<b>${html(c.partido)}</b>`,
    `🏆 ${html(c.liga)}`,
    `⏱ Min ~${Math.round(c.minuto)} · Goles: ${c.goles}`,
    '',
    `🎯 <b>${html(c.mercado)}</b>: ${html(c.seleccion)}`,
    `💰 Betfair <b>@${c.cuota.toFixed(2)}</b> (hay ${eur(c.disponible)} disponibles)`,
    `📊 Probabilidad del modelo: <b>${pct(c.prob)}</b> · cuota justa ${(1 / c.prob).toFixed(2)}`,
    ...(c.stats ? [`🔥 Directo: ${c.stats.shots} remates, ${c.stats.sot} a puerta, ${c.stats.corners} córners`] : []),
    `🧮 Goles esperados en lo que queda: ${c.golesEsperados.toFixed(2)} en ~${Math.round(c.restantes)} min`,
    `💶 Importe: ${eur(c.importe)}`,
    '',
    `<a href="${html(webBase + c.marketId)}">Abrir mercado en Betfair</a>`,
    '<i>El minuto es aproximado. Si la cuota ya bajó de la indicada, no entres.</i>',
  ].join('\n');
}

export function ritmoMessage(c) {
  const b = c.biblioteca;
  const lib = b ? [`📚 Biblioteca: ${html(b.liga)} · ${b.golesLiga ?? '—'} goles/partido`
    + (b.local ? ` · ${html(b.local.nombre)} ${(b.local.gf / Math.max(1, b.local.pj)).toFixed(1)}-${(b.local.gc / Math.max(1, b.local.pj)).toFixed(1)}` : '')
    + (b.visitante ? ` · ${html(b.visitante.nombre)} ${(b.visitante.gf / Math.max(1, b.visitante.pj)).toFixed(1)}-${(b.visitante.gc / Math.max(1, b.visitante.pj)).toFixed(1)}` : '')] : [];
  return [
    '⚽ <b>LIVE GOLES · RITMO</b>',
    `<b>${html(c.partido)}</b>`,
    `🏆 ${html(c.liga)}`,
    `⏱ Min ${c.minuto} · Goles: ${c.goles}`,
    '',
    `🎯 <b>${html(c.mercado)}</b>`,
    `🔥 Directo: ${c.stats.shots} remates, ${c.stats.sot} a puerta, ${c.stats.corners} córners`,
    `📊 Probabilidad: <b>${pct(c.prob)}</b> (base: ${html(c.base)})`,
    ...lib,
    '',
    `👉 Mira Bet365: <b>entra si paga ${c.cuotaMinima.toFixed(2)} o más</b>`,
    '<i>Este partido no tiene precio en Betfair: la cuota la compruebas tú.</i>',
  ].join('\n');
}

export function arbitrageMessage(a, webBase) {
  const legs = a.legs.map((l) => `• ${html(l.nombre)} @${l.price.toFixed(2)} → <b>${eur(l.stake)}</b>`).join('\n');
  return [
    '💱 <b>ARBITRAJE</b> — <i>no es un aviso de goles</i>',
    `<b>${html(a.partido)}</b> · ${html(a.liga)}`,
    `📋 ${html(a.mercado)} · ${a.enDirecto ? 'EN DIRECTO' : 'prepartido'}`,
    `🔁 Tipo: ${html(a.type)} en Betfair`,
    '',
    legs,
    '',
    `✅ Beneficio seguro estimado: <b>${eur(a.profit)}</b> (${(a.pct * 100).toFixed(2)} %), ya descontada la comisión`,
    `<a href="${html(webBase + a.marketId)}">Abrir mercado en Betfair</a>`,
    '<i>Pon todas las patas seguidas. Si alguna cuota cambia, recalcula antes de seguir.</i>',
  ].join('\n');
}

// Envía a uno o varios destinos (TELEGRAM_CHAT_ID admite varios separados por comas: chat privado y canal).
export async function sendTelegram(cfg, text, fetchImpl = globalThis.fetch) {
  const ids = String(cfg.chatId || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!cfg.token || !ids.length) return { ok: false, error: 'telegram_no_configurado' };
  const results = [];
  for (const chatId of ids) {
    try {
      const res = await fetchImpl(`${cfg.apiBase || 'https://api.telegram.org'}/bot${cfg.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      });
      const data = await res.json().catch(() => ({}));
      results.push(data.ok ? { ok: true, messageId: data.result?.message_id } : { ok: false, error: data.description || res.status });
    } catch (e) {
      results.push({ ok: false, error: String(e.message || e) });
    }
  }
  const okOne = results.find((r) => r.ok);
  return okOne ? { ok: true, messageId: results.map((r) => (r.ok ? r.messageId : 'x')).join('/') }
    : { ok: false, error: results.map((r) => r.error).join(' | ') };
}
