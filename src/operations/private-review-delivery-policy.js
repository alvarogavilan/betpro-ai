function text(value){ return String(value??'').trim(); }
function canonical(value){ return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9.-]+/g,'-').replace(/^-+|-+$/g,''); }
function decimal(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed.toFixed(3):'unknown'; }
function dateMs(value){ const parsed=Date.parse(text(value)); return Number.isFinite(parsed)?parsed:null; }
function list(value){ return value&&typeof value==='object'&&!Array.isArray(value)?value:{}; }
function nowMs(options={}){ return Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(); }
function nowIso(options={}){ return new Date(nowMs(options)).toISOString(); }
function boundedLeaseSeconds(value){ const parsed=Number(value); return Math.max(30,Math.min(900,Number.isFinite(parsed)?parsed:180)); }
function boundedTtlSeconds(value){ const parsed=Number(value); return Math.max(900,Math.min(604800,Number.isFinite(parsed)?parsed:86400)); }
function reservationId(record={},options={}){ return `${text(record.recordId)||'review'}:${nowMs(options)}:${Math.random().toString(36).slice(2,10)}`; }
function parseStored(raw){ if(!raw)return null; try{ const parsed=JSON.parse(raw); return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null; }catch{return null;} }
function receiptFromStored(stored={}){
  const messageId=stored.messageId??stored.reviewMessageId??null;
  const chatId=stored.chatId??stored.reviewChatId??null;
  const delivered=stored.deliveryConfirmed===true&&messageId!==null&&messageId!==undefined&&text(chatId);
  return delivered?{messageId,chatId:String(chatId),reviewId:stored.reviewId??null,deliveredAt:stored.deliveredAt??null}:null;
}

// Deliberately excludes odds: this identifies the *opportunity* (same fixture, market,
// selection, line) for review-notification dedup, not the exact quote observed at any one
// evaluation cycle. A live quote moving slightly between two governed cycles for the same
// underlying pick (e.g. 3.70 -> 3.75) must never be treated as a "different" candidate --
// that previously produced a duplicate private-review Telegram send for what a human would
// recognize as the same recommendation, re-notified over a trivial price tick.
export function privateReviewFingerprint(record={},publication={}){
  const event=publication.eventId||publication.fixtureId||record.fixtureId||record.eventId||[publication.homeTeam,publication.awayTeam,publication.kickoff].filter(Boolean).join('|');
  return [
    canonical(event),
    canonical(publication.market||record.market),
    canonical(publication.selection||record.selection),
    canonical(publication.line??record.line??'none'),
    publication.live===true?'live':'prematch'
  ].join(':');
}

export function privateReviewNotificationKey(record={},publication={}){
  return `betpro:telegram:review-notified:${privateReviewFingerprint(record,publication)}`;
}

export function privateReviewNotificationKeyFromFingerprint(fingerprint){
  return `betpro:telegram:review-notified:${text(fingerprint)}`;
}

export function privateReviewTemporalGate(record={},publication={},options={}){
  const live=publication.live===true||text(publication.status).toLowerCase().includes('live');
  if(live)return {ok:true,live:true,reason:null};
  const kickoff=publication.kickoff||publication.startTime||publication.commenceTime||publication.fixtureDate||record.kickoff||record.startTime||record.commenceTime||record.fixtureDate;
  const kickoffMs=dateMs(kickoff),currentMs=nowMs(options);
  if(kickoffMs===null)return {ok:false,live:false,reason:'PREMATCH_KICKOFF_REQUIRED',kickoff:null};
  const deltaMs=kickoffMs-currentMs;
  if(deltaMs<=0)return {ok:false,live:false,reason:'PREMATCH_EVENT_ALREADY_STARTED',kickoff:new Date(kickoffMs).toISOString(),deltaMs};
  const maxWindowMs=Math.max(1,Number(options.maxWindowHours)||24)*60*60*1000;
  if(deltaMs>maxWindowMs)return {ok:false,live:false,reason:'PREMATCH_OUTSIDE_24H_WINDOW',kickoff:new Date(kickoffMs).toISOString(),deltaMs};
  return {ok:true,live:false,reason:null,kickoff:new Date(kickoffMs).toISOString(),deltaMs};
}

function isRealReviewNotification(record={},publication={}){
  return text(record?.state)==='SHADOW_PENDING_HUMAN_REVIEW'
    && Boolean(text(publication.homeTeam))
    && Boolean(text(publication.awayTeam));
}

export async function readPrivateReviewNotificationReceipt(env,fingerprint){
  if(!env?.LIVE_KV?.get||!text(fingerprint))return null;
  const stored=parseStored(await env.LIVE_KV.get(privateReviewNotificationKeyFromFingerprint(fingerprint)));
  return stored?receiptFromStored(stored):null;
}

export async function reservePrivateReviewNotification(env,record,publication,options={}){
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return {ok:false,error:'LIVE_KV_REQUIRED'};
  const temporal=privateReviewTemporalGate(record,publication,options);
  const fingerprint=privateReviewFingerprint(record,publication),key=privateReviewNotificationKeyFromFingerprint(fingerprint);
  if(!temporal.ok){
    return {ok:true,duplicate:true,expired:true,key,fingerprint,reason:temporal.reason,temporal};
  }
  const currentMs=nowMs(options),leaseSeconds=boundedLeaseSeconds(options.leaseSeconds),ttlSeconds=boundedTtlSeconds(options.ttlSeconds);
  const existing=parseStored(await env.LIVE_KV.get(key));
  if(existing){
    const receipt=receiptFromStored(existing);
    if(receipt)return {ok:true,duplicate:true,delivered:true,key,fingerprint,...receipt};
    const reservedAtMs=dateMs(existing.reservedAt),leaseUntilMs=dateMs(existing.leaseUntil)??(reservedAtMs===null?null:reservedAtMs+leaseSeconds*1000);
    if(leaseUntilMs!==null&&leaseUntilMs>currentMs){
      return {ok:false,error:'REVIEW_NOTIFICATION_IN_PROGRESS',inProgress:true,key,fingerprint,leaseUntil:new Date(leaseUntilMs).toISOString()};
    }
  }
  const id=reservationId(record,options),reservedAt=nowIso(options),leaseUntil=new Date(currentMs+leaseSeconds*1000).toISOString();
  await env.LIVE_KV.put(key,JSON.stringify({status:'RESERVED',recordId:record.recordId||null,reservationId:id,reservedAt,leaseUntil,deliveryConfirmed:false,realReview:isRealReviewNotification(record,publication),kickoff:temporal.kickoff||null}),{expirationTtl:ttlSeconds});
  return {ok:true,duplicate:false,retry:Boolean(existing),key,fingerprint,reservationId:id,leaseUntil,leaseSeconds,ttlSeconds,temporal};
}

export async function confirmPrivateReviewNotification(env,reservation,receipt={},options={}){
  if(!reservation?.key||!env?.LIVE_KV?.put)return {ok:false,error:'LIVE_KV_REQUIRED'};
  const messageId=receipt.messageId??receipt.reviewMessageId??null,chatId=receipt.chatId??receipt.reviewChatId??null;
  if(messageId===null||messageId===undefined||!text(chatId))return {ok:false,error:'TELEGRAM_RECEIPT_REQUIRED'};
  const current=parseStored(await env.LIVE_KV.get?.(reservation.key))||{};
  const deliveredAt=nowIso(options),ttlSeconds=boundedTtlSeconds(options.ttlSeconds??reservation.ttlSeconds);
  const confirmed={...list(current),status:'DELIVERED',recordId:current.recordId??reservation.recordId??null,reservationId:current.reservationId??reservation.reservationId??null,deliveryConfirmed:true,messageId,chatId:String(chatId),reviewId:receipt.reviewId??null,deliveredAt};
  await env.LIVE_KV.put(reservation.key,JSON.stringify(confirmed),{expirationTtl:ttlSeconds});
  return {ok:true,...receiptFromStored(confirmed),key:reservation.key,fingerprint:reservation.fingerprint??null};
}

export async function releasePrivateReviewNotification(env,reservation){
  if(!reservation?.key||!env?.LIVE_KV?.delete)return;
  if(env?.LIVE_KV?.get&&reservation.reservationId){
    const current=parseStored(await env.LIVE_KV.get(reservation.key));
    if(current?.deliveryConfirmed===true||text(current?.reservationId)!==text(reservation.reservationId))return;
  }
  await env.LIVE_KV.delete(reservation.key);
}

export default {privateReviewFingerprint,privateReviewNotificationKey,privateReviewNotificationKeyFromFingerprint,privateReviewTemporalGate,readPrivateReviewNotificationReceipt,reservePrivateReviewNotification,confirmPrivateReviewNotification,releasePrivateReviewNotification};