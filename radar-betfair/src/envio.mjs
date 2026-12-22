// Envío a Telegram a prueba de fallos: limpia token y chat, reintenta (3 veces, con espera creciente, respetando
// «retry_after» de Telegram) y, si el formato HTML da error, lo manda como texto plano. Devuelve true solo si llegó.
export function credenciales(env = process.env) {
  const tok = ((env.TELEGRAM_BOT_TOKEN || '').replace(/\s+/g, '').match(/\d{6,}:[A-Za-z0-9_-]{20,}/) || [''])[0];
  const chat = ((env.TELEGRAM_CHAT_ID || '').replace(/\s+/g, '').match(/-?\d{5,}/) || [''])[0];
  return { tok, chat, ok: !!(tok && chat) };
}
/** message_id del último mensaje entregado (para responder luego al pick con su resultado). */
export let ultimoId = null;
const plano = (t) => t.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export async function enviarTelegram(texto, { env = process.env, fetchFn = globalThis.fetch, intentos = 3, espera = 2000, log = console.log, html: conHtml = true, responder = null } = {}) {
  const { tok, chat, ok } = credenciales(env);
  if (!ok) { log('Telegram: faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID'); return false; }
  let html = conHtml;
  for (let i = 1; i <= intentos + 1; i++) {
    try {
      const body = { chat_id: chat, text: html ? texto : plano(texto), disable_web_page_preview: true, ...(html ? { parse_mode: 'HTML' } : {}),
        ...(Number(responder) > 0 ? { reply_parameters: { message_id: Number(responder), allow_sending_without_reply: true } } : {}) };
      const r = await fetchFn(`https://api.telegram.org/bot${tok}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (j.ok) { ultimoId = j.result?.message_id ?? null; log(`Telegram: enviado${html ? '' : ' (texto plano)'}`); return true; }
      log(`Telegram: ERROR ${j.error_code || r.status} ${j.description || ''} (intento ${i})`);
      if (j.error_code === 400 && html && /parse|entit|tag/i.test(j.description || '')) { html = false; continue; }   // formato roto → texto plano
      if (j.error_code === 401 || j.error_code === 403 || (j.error_code === 400 && /chat not found/i.test(j.description || ''))) return false;  // token o chat malos: reintentar no sirve
      const ra = Number(j.parameters?.retry_after);
      if (i <= intentos) await new Promise((res) => setTimeout(res, Number.isFinite(ra) ? ra * 1000 : espera * i));
    } catch (e) {
      log(`Telegram: ERROR de red ${e.message} (intento ${i})`);
      if (i <= intentos) await new Promise((res) => setTimeout(res, espera * i));
    }
  }
  return false;
}
/** Parte un texto largo en trozos ≤ 3900 caracteres por párrafos (Telegram admite 4096). */
export function trocear(texto, max = 3900) {
  const out = []; let cur = '';
  for (const bl of texto.split('\n\n')) {
    if (cur && (cur + '\n\n' + bl).length > max) { out.push(cur); cur = bl; } else cur = cur ? cur + '\n\n' + bl : bl;
  }
  if (cur) out.push(cur);
  return out.flatMap((t) => (t.length <= max ? [t] : t.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g'))));
}
