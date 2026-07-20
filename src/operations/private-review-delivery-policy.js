function text(value){ return String(value??'').trim(); }
function canonical(value){ return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9.-]+/g,'-').replace(/^-+|-+$/g,''); }
function decimal(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed.toFixed(3):'unknown'; }
function dateMs(value){ const parsed=Date.parse(text(value)); return Number.isFinite(parsed)?parsed:null; }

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

export function privateReviewTemporalGate(record={},publication={},options={}){
  const live=publication.live===true||text(publication.status).toLowerCase().includes('live');
  if(live)return {ok:true,live:true,reason:null};
  const kickoff=publication.kickoff||publication.startTime||publication.commenceTime||publication.fixtureDate||record.kickoff||record.startTime||record.commenceTime||record.fixtureDate;
  const kickoffMs=dateMs(kickoff),nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  if(kickoffMs===null)return {ok:false,live:false,reason:'PREMATCH_KICKOFF_REQUIRED',kickoff:null};
  const deltaMs=kickoffMs-nowMs;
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

export async function reservePrivateReviewNotification(env,record,publication,options={}){
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return {ok:false,error:'LIVE_KV_REQUIRED'};
  const temporal=privateReviewTemporalGate(record,publication,options);
  const key=privateReviewNotificationKey(record,publication);
  if(!temporal.ok){
    return {ok:true,duplicate:true,expired:true,key,fingerprint:privateReviewFingerprint(record,publication),reason:temporal.reason,temporal};
  }
  const existing=await env.LIVE_KV.get(key);
  if(existing)return {ok:true,duplicate:true,key,fingerprint:privateReviewFingerprint(record,publication)};
  const ttlSeconds=Math.max(900,Math.min(604800,Number(options.ttlSeconds)||86400));
  await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,reservedAt:new Date().toISOString(),realReview:isRealReviewNotification(record,publication),kickoff:temporal.kickoff||null}),{expirationTtl:ttlSeconds});
  return {ok:true,duplicate:false,key,fingerprint:privateReviewFingerprint(record,publication),ttlSeconds,temporal};
}

export async function releasePrivateReviewNotification(env,reservation){
  if(!reservation?.key||!env?.LIVE_KV?.delete)return;
  await env.LIVE_KV.delete(reservation.key);
}

export default {privateReviewFingerprint,privateReviewNotificationKey,privateReviewTemporalGate,reservePrivateReviewNotification,releasePrivateReviewNotification};
