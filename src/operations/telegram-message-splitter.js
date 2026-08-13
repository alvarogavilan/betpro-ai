// 2026-08-13 real production incident (issue #616): real, fully-qualified pending-review and
// approved-pick dossiers can legitimately exceed Telegram's hard 4096-character sendMessage
// limit, and every real send failed outright with HTTP 400 "Bad Request: message is too long".
// Splitting only ever happens on '\n' line boundaries: every line callers build wraps its own
// HTML tags (each escape call wraps a single field), so no line ever contains an unbalanced
// tag, which guarantees a split can never break Telegram's HTML parsing of an individual chunk.
export const TELEGRAM_TEXT_LIMIT = 4096;

export function splitTelegramMessage(message, limit = TELEGRAM_TEXT_LIMIT) {
  const lines = String(message ?? '').split('\n');
  const chunks = [];
  let current = '';
  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= limit) { current = candidate; continue; }
    if (current) { chunks.push(current); current = ''; }
    if (line.length <= limit) { current = line; continue; }
    for (let i = 0; i < line.length; i += limit) chunks.push(line.slice(i, i + limit));
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [''];
}

export default { splitTelegramMessage, TELEGRAM_TEXT_LIMIT };
