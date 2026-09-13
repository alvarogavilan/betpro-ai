import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';

function text(value){return String(value??'').trim();}
async function hmac(secret,payload){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(text(secret)),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));return[...new Uint8Array(signature)].map(byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,12);}

export function friendlyManualCallbackText(value=''){
  const raw=text(value),lower=raw.toLowerCase();
  if(!lower.startsWith('no publicado:'))return raw;
  if(lower.includes('minimum odds 1 40 required'))return'No publicado · la cuota Bet365 actual está por debajo de 1.40. Candidato no válido.';
  if(lower.includes('exact fresh bet365 quote required'))return'No publicado · Bet365 ya no ofrece una cuota exacta y fresca para esa misma línea.';
  if(lower.includes('minimum live edge required'))return'No publicado · con la cuota Bet365 actual ya no existe el edge mínimo exigido.';
  if(lower.includes('minimum live expected value required'))return'No publicado · con la cuota Bet365 actual el EV ya no alcanza el mínimo exigido.';
  if(lower.includes('live score changed'))return'No publicado · el marcador cambió desde el dossier. Revalida el candidato.';
  if(lower.includes('live fixture no longer live'))return'No publicado · el partido ya no está en un estado LIVE válido.';
  if(lower.includes('live state revalidation required'))return'No publicado · no se pudo confirmar el estado LIVE actual. Revalida antes de decidir.';
  if(lower.includes('odds api io rate limited')||/bet365 revalidation http 429/.test(lower))return'No publicado · Bet365 no pudo revalidarse ahora por límite temporal del proveedor. Reintenta REVALIDAR.';
  if(lower.includes('bet365 fixture identity required'))return'No publicado · faltan datos del partido (equipos/fixture) para localizar el evento en Bet365.';
  if(lower.includes('bet365 live event not found'))return'No publicado · Bet365 ya no tiene ese partido disponible en el catálogo LIVE.';
  if(lower.includes('bet365 event id recovery failed'))return'No publicado · fallo al recuperar el evento Bet365 (proveedor). Reintenta REVALIDAR.';
  if(lower.includes('bet365 provider not configured'))return'No publicado · el proveedor de cuotas Bet365 no está configurado en el sistema.';
  if(lower.includes('model probability required'))return'No publicado · falta la probabilidad del modelo para este candidato.';
  if(lower.includes('instant revalidated candidate not eligible'))return'No publicado · el candidato revalidado ya no cumple los mínimos (cuota, frescura o datos) para publicarse.';
  if(/bet365 revalidation http \d+/.test(lower))return`No publicado · Bet365 devolvió un error al revalidar (${lower.match(/bet365 revalidation http (\d+)/)[1]}). Reintenta REVALIDAR.`;
  if(lower.includes('bet365 revalidation failed'))return'No publicado · falló la comprobación fresca de Bet365. No se ha publicado nada.';
  return`No publicado · la revalidación LIVE ya no cumple el estándar (${raw.slice('no publicado:'.length).trim().replace(/\.$/,'')}). Pulsa REVALIDAR para comprobar de nuevo.`;
}

export function wrapManualCallbackFetch(fetchImpl=fetch){
  return async(url,init={})=>{
    if(String(url).includes('/answerCallbackQuery')&&init?.body){
      try{const payload=JSON.parse(init.body);payload.text=friendlyManualCallbackText(payload.text);return fetchImpl(url,{...init,body:JSON.stringify(payload)});}catch{}
    }
    return fetchImpl(url,init);
  };
}

function callbackParts(payload={}){const raw=text(payload?.callback_query?.data),parts=raw.split(':');return parts.length===4&&parts[0]==='ceopub'?{action:parts[1],id:parts[2]}:null;}
function credentialFor(env={},payload={}){const chatId=text(payload?.callback_query?.message?.chat?.id);return privateReviewTelegramCredentialPairs(env).find(pair=>text(pair.chatId)===chatId)||null;}
async function reviewOnlyKeyboard(secret,id){const d=await hmac(secret,`d:${id}`),r=await hmac(secret,`r:${id}`);return{inline_keyboard:[[{text:'❌ DESCARTAR',callback_data:`ceopub:d:${id}:${d}`}],[{text:'🔄 REVALIDAR AHORA',callback_data:`ceopub:r:${id}:${r}`}]]};}
async function editReplyMarkup(fetchImpl,credential,query,replyMarkup){if(!credential?.token||!query?.message?.message_id)return;await fetchImpl(`https://api.telegram.org/bot${credential.token}/editMessageReplyMarkup`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:credential.chatId,message_id:query.message.message_id,reply_markup:replyMarkup})}).catch(()=>null);}

export async function reconcileManualCallbackKeyboard(env={},payload={},responseBody={},fetchImpl=fetch){
  const parts=callbackParts(payload),query=payload?.callback_query,credential=credentialFor(env,payload);if(!parts||!query||!credential)return{ok:false,skipped:true,reason:'CALLBACK_UX_CONTEXT_MISSING'};
  if(responseBody?.blocked===true){await editReplyMarkup(fetchImpl,credential,query,await reviewOnlyKeyboard(env.BETPRO_ADMIN_TOKEN,parts.id));return{ok:true,mode:'REVALIDATE_OR_DISCARD_ONLY'};}
  if(responseBody?.discarded===true||(responseBody?.ok===true&&parts.action!=='r'&&responseBody?.externalEffectsExecuted===true)){await editReplyMarkup(fetchImpl,credential,query,{inline_keyboard:[]});return{ok:true,mode:'CLOSED'};}
  return{ok:true,skipped:true,reason:'KEYBOARD_UNCHANGED'};
}

export default{friendlyManualCallbackText,wrapManualCallbackFetch,reconcileManualCallbackKeyboard};
