import fs from 'node:fs';

function text(value) {
  return String(value ?? '').trim();
}

function required(name) {
  const value = text(process.env[name]);
  if (!value) throw new Error(`${name}_REQUIRED`);
  return value;
}

function compact(value, max = 900) {
  const normalized = text(value);
  return normalized.length <= max ? normalized : `${normalized.slice(0, max - 1)}…`;
}

function pickMessage(payload = {}) {
  const proposal = payload.proposal || payload.record?.proposal || {};
  const candidate = proposal.candidate || payload.candidate || {};
  const risks = Array.isArray(proposal.risks) ? proposal.risks : [];
  return [
    '🚨 BETPRO AI · PICK PARA REVISIÓN',
    '',
    `⚽ ${text(candidate.homeTeam)} vs ${text(candidate.awayTeam)}`,
    `🎯 ${text(candidate.market)} · ${text(candidate.selection)}`,
    `💰 Cuota Bet365: ${text(candidate.odds) || 'N/D'}`,
    `🕒 Estado: PENDING_HUMAN_REVIEW`,
    '',
    `🧠 Tesis: ${compact(proposal.sportsThesis || proposal.sportingThesis, 700)}`,
    risks.length ? `⚠️ Riesgos: ${compact(risks.join(' · '), 500)}` : '⚠️ Riesgos: sin riesgos adicionales documentados',
    '',
    '🔒 No se ha publicado ni apostado. Revisión humana obligatoria.'
  ].join('\n');
}

function marketingMessage(payload = {}) {
  const x = text(payload.xCopy || payload.x || payload.content);
  const hashtags = Array.isArray(payload.hashtags) ? payload.hashtags.join(' ') : text(payload.hashtags);
  const recommendedAt = text(payload.recommendedAt || payload.recommendedWindow || payload.slot);
  const video = payload.video || {};
  return [
    '📣 BETPRO AI · PUBLICAR AHORA EN X',
    '',
    recommendedAt ? `🕒 Hora recomendada: ${recommendedAt}` : null,
    '📋 COPIA Y PEGA:',
    '',
    x,
    hashtags && !x.includes(hashtags) ? `\n${hashtags}` : null,
    '',
    video?.concept ? `🎬 Vídeo: ${compact(video.concept, 500)}` : null,
    payload.reason ? `📈 Motivo: ${compact(payload.reason, 500)}` : null,
    '',
    '✅ Publicación manual. BetPro AI no publica automáticamente.'
  ].filter(Boolean).join('\n');
}

async function main() {
  const file = process.argv[2];
  const type = text(process.argv[3] || 'MARKETING').toUpperCase();
  if (!file || !fs.existsSync(file)) throw new Error('PAYLOAD_FILE_REQUIRED');
  const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
  const token = required('BETPRO_TELEGRAM_CEO_BOT_TOKEN');
  const chatId = required('BETPRO_TELEGRAM_CEO_CHAT_ID');
  const message = type === 'PICK' ? pickMessage(payload) : marketingMessage(payload);
  if (message.length > 4096) throw new Error('TELEGRAM_MESSAGE_TOO_LONG');

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: message, disable_web_page_preview: true })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    throw new Error(`TELEGRAM_SEND_FAILED:${response.status}:${text(result.description)}`);
  }
  console.log(JSON.stringify({ ok: true, messageId: result.result?.message_id ?? null, type }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
