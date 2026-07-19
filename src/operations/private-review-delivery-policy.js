function text(value){ return String(value??'').trim(); }
function canonical(value){ return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9.-]+/g,'-').replace(/^-+|-+$/g,''); }
function decimal(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed.toFixed(3):'unknown'; }

export function privateReviewFingerprint(record={},publication={}){
  const event=publication.eventId||publication.fixtureId||record.fixtureId||record.eventId||[publication.homeTeam,publication.awayTeam,publication.kickoff].filter(Boolean).join('|');
  return [
    canonical(event),
    canonical(publication.market||record.market),
    canonical(publication.selection||record.selection),
    canonical(publication.line??record.line??'none'),
    decimal(publication.odds??record.odds),
    publication.live===true?'live':'prematch'
  ].join(':');
}

export function privateReviewNotificationKey(record={},publication={}){
  return `betpro:telegram:review-notified:${privateReviewFingerprint(record,publication)}`;
}

function isRealReviewNotification(record={},publication={}){
  return text(record?.state)==='SHADOW_PENDING_HUMAN_REVIEW'
    && Boolean(text(publication.homeTeam))
    && Boolean(text(publication.awayTeam));
}

export async function reservePrivateReviewNotification(env,record,publication,options={}){
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return {ok:false,error:'LIVE_KV_REQUIRED'};
  if(isRealReviewNotification(record,publication)){
    return {
      ok:false,
      error:'REVIEW_NOTIFICATIONS_EMERGENCY_DISABLED',
      blockers:['EMERGENCY_REVIEW_NOTIFICATIONS_DISABLED']
    };
  }
  const key=privateReviewNotificationKey(record,publication);
  const existing=await env.LIVE_KV.get(key);
  if(existing)return {ok:true,duplicate:true,key,fingerprint:privateReviewFingerprint(record,publication)};
  const ttlSeconds=Math.max(900,Math.min(604800,Number(options.ttlSeconds)||86400));
  await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,reservedAt:new Date().toISOString()}),{expirationTtl:ttlSeconds});
  return {ok:true,duplicate:false,key,fingerprint:privateReviewFingerprint(record,publication),ttlSeconds};
}

export async function releasePrivateReviewNotification(env,reservation){
  if(!reservation?.key||!env?.LIVE_KV?.delete)return;
  await env.LIVE_KV.delete(reservation.key);
}

export default {privateReviewFingerprint,privateReviewNotificationKey,reservePrivateReviewNotification,releasePrivateReviewNotification};
