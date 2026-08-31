import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { buildManualPublishKeyboard, manualCandidateId, manualCandidateKey, manualPublicationBaseEligible, CANDIDATE_TTL_SECONDS } from './live-candidate-manual-publish.js';

const NOTIFIED_KEY_PREFIX='betpro:ceo:live-nearmiss:notified:v1:';
const NOTIFIED_TTL_SECONDS=60*60*4;
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function escapeHtml(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function safeKey(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,220);}
function pct(value){const n=finite(value);return n===null?'—':`${(n*100).toFixed(2)}%`;}
function price(value){const n=finite(value);return n===null?'—':n.toFixed(2);}

export function nearMissNotificationFingerprint(data={}){
  return safeKey([
    data.fixtureId||`${data.homeTeam||''}:${data.awayTeam||''}`,
    data.scoreline||'',data.blocker||'',data.market||'',data.selection||'',data.line??'',
    data.bet365?.verified?'bet365':'no-bet365',data.bet365?.verified?price(data.bet365?.price):'no-price',data.bookmakerCount??0
  ].join(':'));
}

export function buildPrivateLiveNearMissMessage(data={},manualEligible=false){
  const rows=['👁️ <b>BETPRO AI — LIVE EN OBSERVACIÓN</b>','⚠️ <b>NO APROBADO · NO APOSTAR</b>','',`⚽ <b>${escapeHtml(data.homeTeam||'Local')} vs ${escapeHtml(data.awayTeam||'Visitante')}</b>`];
  if(data.competition)rows.push(`🏆 ${escapeHtml(data.competition)}`);
  const minute=finite(data.minute),score=text(data.scoreline);
  rows.push(`⏱ <b>LIVE${minute!==null?` ${minute}'`:''}</b>${score?` · ${escapeHtml(score)}`:''}`,'');
  rows.push(`🎯 Mercado: <b>${escapeHtml(data.market||'Aún sin mercado candidato')}</b>`);
  if(data.selection)rows.push(`Selección: <b>${escapeHtml(data.selection)}${data.line!==null&&data.line!==undefined?` ${escapeHtml(data.line)}`:''}</b>`);
  rows.push(`Bet365: <b>${data.bet365?.verified?price(data.bet365.price):'todavía no exacta'}</b>${data.bet365?.ageSeconds!==null&&data.bet365?.ageSeconds!==undefined?` · ${escapeHtml(data.bet365.ageSeconds)}s`:''}`);
  rows.push(`Cuotas exactas · Bet365 obligatoria: <b>${escapeHtml(data.bookmakerCount??0)}/${escapeHtml(data.minimumBookmakersRequired??1)}</b>`);
  if(finite(data.edge)!==null||finite(data.expectedValue)!==null)rows.push(`Edge: <b>${pct(data.edge)}</b> · EV: <b>${pct(data.expectedValue)}</b>`);
  rows.push('',`🧱 Bloqueo automático: <code>${escapeHtml(data.blocker||'NO_INFORMADO')}</code>`,escapeHtml(data.blockerText||'Bloqueo no informado.'),'');
  if(manualEligible)rows.push('👤 <b>TÚ TIENES LA ÚLTIMA PALABRA.</b> Si lo ves válido, usa un botón. Antes de publicar, BetPro vuelve a exigir la misma identidad, la misma cuota Bet365 que viste y que siga fresca. Si cambia la cuota, este botón caduca y llegará una nueva observación. Tu decisión quedará auditada como <b>APROBACIÓN MANUAL CEO</b>.');
  else rows.push('🔒 Todavía no hay identidad de mercado + Bet365 fresca suficiente para habilitar publicación manual.');
  return rows.join('\n');
}

async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function telegramCall(fetchImpl,token,method,payload){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
async function telegramSend(fetchImpl,credentials,message,replyMarkup=null,env={}){
  if(replyMarkup){const publicBase=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(fetchImpl,credentials.token,'setWebhook',{url:`${publicBase}/api/telegram/pick-review-webhook`});}
  const{response,body}=await telegramCall(fetchImpl,credentials.token,'sendMessage',{chat_id:credentials.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true,...(replyMarkup?{reply_markup:replyMarkup}:{})});
  return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null,chatId:String(body?.result?.chat?.id??credentials.chatId)}:{ok:false,httpStatus:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}

export async function sendPrivateLiveNearMissTelegram(env={},options={}){
  const store=env.LIVE_KV;
  if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const snapshot=await readSnapshot(store);
  if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const data=summarizeLiveCandidateSnapshot(snapshot,env,nowMs);
  if(!data.visible)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_FIXTURE',data};
  if(data.previewGatePassed===true||data.blocker==='FULL_REVIEW_PENDING')return{ok:true,skipped:true,reason:'OFFICIAL_REVIEW_PATH_TAKES_PRIORITY',data};
  const fingerprint=nearMissNotificationFingerprint(data);
  if(!fingerprint)return{ok:true,skipped:true,reason:'LIVE_NEARMISS_FINGERPRINT_REQUIRED',data};
  const key=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;
  if(await store.get(key))return{ok:true,skipped:true,reason:'LIVE_NEARMISS_ALREADY_NOTIFIED',fingerprint,data};
  const credentials=privateReviewTelegramCredentialPairs(env);
  if(!credentials.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',fingerprint,data};
  const manualEligible=manualPublicationBaseEligible(data)&&Boolean(text(env.BETPRO_ADMIN_TOKEN));
  const candidateId=manualEligible?manualCandidateId(fingerprint):null;
  const keyboard=manualEligible?await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN,candidateId):null;
  if(manualEligible){await store.put(manualCandidateKey(candidateId),JSON.stringify({...data,id:candidateId,fingerprint,storedAt:new Date(nowMs).toISOString()}),{expirationTtl:CANDIDATE_TTL_SECONDS});}
  const message=buildPrivateLiveNearMissMessage(data,manualEligible),fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const credential of credentials){
    const sent=await telegramSend(fetchImpl,credential,message,keyboard,env);
    attempts.push({tokenSource:credential.tokenSource,chatIdSource:credential.chatIdSource,ok:sent.ok===true,httpStatus:sent.httpStatus??null,error:sent.error??null});
    if(sent.ok===true){
      await store.put(key,JSON.stringify({fingerprint,candidateId,manualPublishEnabled:manualEligible,fixtureId:data.fixtureId||null,blocker:data.blocker||null,notifiedAt:new Date(nowMs).toISOString(),messageId:sent.messageId,chatId:sent.chatId}),{expirationTtl:NOTIFIED_TTL_SECONDS});
      return{ok:true,skipped:false,fingerprint,candidateId,manualPublishEnabled:manualEligible,messageId:sent.messageId,credentialSources:{token:credential.tokenSource,chatId:credential.chatIdSource},attempts,data};
    }
  }
  return{ok:false,skipped:false,reason:'ALL_PRIVATE_TELEGRAM_DESTINATIONS_FAILED',fingerprint,candidateId,manualPublishEnabled:manualEligible,attempts,data};
}

export{NOTIFIED_KEY_PREFIX,NOTIFIED_TTL_SECONDS};
export default{sendPrivateLiveNearMissTelegram,buildPrivateLiveNearMissMessage,nearMissNotificationFingerprint};
