import { splitTelegramMessage } from './telegram-message-splitter.js';
import { localizeKickoff } from '../editorial/kickoff-localization.js';
import { detectRapidSport, rapidSportEmoji } from '../editorial/rapid-sports-presentation.js';
import { friendlyMarketLabel, friendlySelectionLabel } from '../editorial/pick-friendly-labels.js';

function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function live(publication={}){ return publication.live===true||text(publication.status).toLowerCase().includes('live'); }
function safeKey(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }
function escapeHtml(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
// 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks... quiero
// sean lo más profesional posible, claros y concisos"): sportsThesis is an internal dossier field
// with no length cap of its own -- a public pick alert must stay short and readable regardless of
// how long that internal text happens to be, so it's compacted here rather than echoed verbatim.
function compact(value,max=240){ const raw=text(value).replace(/\s+/g,' '); return raw.length<=max?raw:`${raw.slice(0,max-1).trim()}…`; }
function immutableApproval(record={}){
  return ['SHADOW_APPROVED','HUMAN_APPROVED','HUMAN_APPROVED_TELEGRAM_SENT'].includes(text(record.state))
    && record.humanReviewApproved===true
    && record?.humanReviewDecision?.decision==='APPROVE';
}

const PUBLIC_CHAT_SOURCES=Object.freeze({
  free:[
    'BETPRO_TELEGRAM_FREE_CHAT_ID',
    'BETPRO_FREE_TELEGRAM_CHAT_ID',
    'TELEGRAM_FREE_CHAT_ID',
    'BETPRO_TELEGRAM_GRATIS_CHAT_ID',
    'BETPRO_GRATIS_CHAT_ID',
    'BETPRO_TELEGRAM_FREE_CHANNEL_ID',
    'BETPRO_FREE_CHANNEL_ID',
    'TELEGRAM_FREE_CHANNEL_ID'
  ],
  premium:[
    'BETPRO_TELEGRAM_PREMIUM_CHAT_ID',
    'BETPRO_PREMIUM_TELEGRAM_CHAT_ID',
    'TELEGRAM_PREMIUM_CHAT_ID',
    'BETPRO_PREMIUM_CHAT_ID',
    'BETPRO_TELEGRAM_VIP_CHAT_ID',
    'BETPRO_VIP_CHAT_ID',
    'BETPRO_TELEGRAM_PREMIUM_CHANNEL_ID',
    'BETPRO_PREMIUM_CHANNEL_ID',
    'BETPRO_TELEGRAM_PRIVATE_GROUP_ID',
    'BETPRO_TELEGRAM_PRIVATE_CHANNEL_ID',
    'TELEGRAM_PRIVATE_GROUP_ID',
    'TELEGRAM_PRIVATE_CHANNEL_ID'
  ]
});

const CHANNEL_TOKEN_SOURCES=Object.freeze({
  free:[
    'BETPRO_TELEGRAM_FREE_BOT_TOKEN',
    'BETPRO_FREE_TELEGRAM_BOT_TOKEN',
    'TELEGRAM_FREE_BOT_TOKEN',
    'BETPRO_TELEGRAM_GRATIS_BOT_TOKEN'
  ],
  premium:[
    'BETPRO_TELEGRAM_PREMIUM_BOT_TOKEN',
    'BETPRO_PREMIUM_TELEGRAM_BOT_TOKEN',
    'TELEGRAM_PREMIUM_BOT_TOKEN',
    'BETPRO_TELEGRAM_VIP_BOT_TOKEN'
  ]
});

const SHARED_TOKEN_SOURCES=Object.freeze([
  'BETPRO_TELEGRAM_BOT_TOKEN',
  'TELEGRAM_BOT_TOKEN',
  'BETPRO_ALERT_BOT_TOKEN',
  'BETPRO_PRIVATE_REVIEW_BOT_TOKEN',
  'BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN',
  'PRIVATE_BOT_TOKEN'
]);

export function normalizeTelegramDestinations(value){
  const raw=Array.isArray(value)?value:[value];
  const destinations=[];
  for(const item of raw){
    for(const token of text(item).toLowerCase().split(/[,+\s]+/).filter(Boolean)){
      if(['both','ambos','all','todos'].includes(token)){ destinations.push('free','premium'); continue; }
      if(['free','gratis','gratuito'].includes(token))destinations.push('free');
      if(['premium','private','privado','vip'].includes(token))destinations.push('premium');
    }
  }
  return [...new Set(destinations.length?destinations:['free','premium'])];
}

export function publicTelegramChat(env={},channel=''){
  const sources=PUBLIC_CHAT_SOURCES[channel]||[];
  for(const source of sources){
    const chatId=text(env?.[source]);
    if(chatId)return{ok:true,channel,chatId,chatIdSource:source};
  }
  return{ok:false,channel,chatId:'',chatIdSource:null,reason:channel==='free'?'FREE_TELEGRAM_CHAT_REQUIRED':'PREMIUM_TELEGRAM_CHAT_REQUIRED',searchedChatSources:[...sources]};
}

export function telegramTokenCandidates(env={},channel=''){
  const specs=[...(CHANNEL_TOKEN_SOURCES[channel]||[]),...SHARED_TOKEN_SOURCES];
  const seen=new Set(),candidates=[];
  for(const source of specs){
    const token=text(env?.[source]);
    if(!token||seen.has(token))continue;
    seen.add(token);
    candidates.push({token,source});
  }
  return candidates;
}

export async function recoverPublicTelegramChat(env={},channel=''){
  if(!env?.LIVE_KV?.get)return null;
  const boundKey=`betpro:telegram:public-chat:${channel}:v1`;
  try{const boundRaw=await env.LIVE_KV.get(boundKey);if(boundRaw){const bound=JSON.parse(boundRaw);if(text(bound?.chatId))return{ok:true,channel,chatId:text(bound.chatId),chatIdSource:'CEO_BOUND_PUBLIC_CHAT'};}}catch{}
  if(!env?.LIVE_KV?.list)return null;
  try{const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000});for(const item of (listed?.keys||[]).reverse()){if(item.name.endsWith(':latest'))continue;const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;let record;try{record=JSON.parse(raw);}catch{continue;}const pools=[record?.delivery?.publicFanout,record?.telegram?.publicFanout,record?.telegram?.deliveries,record?.publicationDelivery?.telegram];for(const entry of pools.flatMap(v=>Array.isArray(v)?v:[])){if(entry?.ok===true&&!entry?.skipped&&text(entry.channel).toLowerCase()===channel&&text(entry.chatId))return{ok:true,channel,chatId:text(entry.chatId),chatIdSource:'HISTORICAL_SHADOW_DELIVERY_RECEIPT'};}}}catch{}return null;
}

export function resolvePublicTelegramDestination(env={},channel=''){
  const chat=publicTelegramChat(env,channel);
  const credentials=telegramTokenCandidates(env,channel);
  if(!chat.ok)return{...chat,credentials:[],tokenSources:credentials.map(item=>item.source)};
  if(!credentials.length)return{...chat,ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED',credentials:[],tokenSources:[]};
  return{...chat,ok:true,credentials,tokenSources:credentials.map(item=>item.source)};
}

function madridDay(value=Date.now()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  const part=type=>parts.find(item=>item.type===type)?.value||'';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

async function bootstrapDailyPickNumbers(env={},day=''){
  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return;
  const counterKey=`betpro:picks:daily-counter:${day}`;if((number(await env.LIVE_KV.get(counterKey))||0)>0)return;
  const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000}),rows=[];
  for(const item of listed?.keys||[]){if(item.name.endsWith(':latest'))continue;try{const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;const r=JSON.parse(raw),created=Date.parse(r.createdAt||r.approvedAt||r.observedAt||'');if(!Number.isFinite(created)||madridDay(created)!==day)continue;const fanout=[...(r?.delivery?.publicFanout||[]),...(r?.publicationDelivery?.telegram||[])];const publicTelegram=fanout.some(x=>x?.ok===true&&!x?.skipped);const publicX=Boolean(r?.xPostId||r?.publication?.xPostId||r?.publicationDelivery?.x?.postId||r?.x?.postId);if(publicTelegram||publicX)rows.push({key:item.name,record:r,created});}catch{}}
  rows.sort((a,b)=>a.created-b.created);let index=0;for(const row of rows){index+=1;const rid=text(row.record.recordId);if(!rid)continue;await env.LIVE_KV.put(`betpro:picks:daily-number:${day}:${safeKey(rid)}`,String(index),{expirationTtl:172800});if(!(number(row.record.pickNumber)>0))await env.LIVE_KV.put(row.key,JSON.stringify({...row.record,pickNumber:index,pickDay:day}));}
  if(index>0)await env.LIVE_KV.put(counterKey,String(index),{expirationTtl:172800});
}

// 2026-09-16 (real CEO report: "el pick número 4 se ha repetido dos veces en el grupo premium").
// This used to be a plain get-current-counter -> increment -> put, with no compare-and-swap --
// Cloudflare KV has none. Three independent cron paths call this (qualified-prematch-auto-
// publication.js, live-direct-publication-policy.js, and the human-approved Telegram admin path),
// and this codebase already documents elsewhere that scheduled() itself can overlap its own
// previous invocation. Two of those calls can each read the same counter value and each mint the
// same "next" number for two DIFFERENT recordIds -- each send is still correctly deduplicated per
// recordId (so both really get delivered), but both display the same "PICK #N DEL DÍA", which is
// indistinguishable from a real duplicate to a subscriber. KV has no atomic increment either, so
// this cannot be made perfectly race-free without a Durable Object -- but claiming the number
// with a reverse "ticket" key and reading it back closes the vast majority of the real window:
// a genuine simultaneous winner is detected (the read-back isn't ours) and this simply retries the
// next number instead of silently handing out a shared one.
const PICK_NUMBER_CLAIM_ATTEMPTS=20;
export async function ensureDailyPickNumber(env={},record={},at=Date.now()){
  const existing=number(record?.pickNumber);
  if(existing!==null&&existing>0)return existing;
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return null;
  const recordId=text(record?.recordId||record?.fixtureId);
  if(!recordId)return null;
  const day=madridDay(at);await bootstrapDailyPickNumbers(env,day);const mapKey=`betpro:picks:daily-number:${day}:${safeKey(recordId)}`,saved=number(await env.LIVE_KV.get(mapKey));
  if(saved!==null&&saved>0)return saved;
  const counterKey=`betpro:picks:daily-counter:${day}`;
  let next=Math.max(0,number(await env.LIVE_KV.get(counterKey))||0)+1;
  for(let attempt=0;attempt<PICK_NUMBER_CLAIM_ATTEMPTS;attempt++){
    const ticketKey=`betpro:picks:daily-ticket:${day}:${next}`,priorTicket=text(await env.LIVE_KV.get(ticketKey));
    if(priorTicket&&priorTicket!==recordId){next+=1;continue;}
    await env.LIVE_KV.put(ticketKey,recordId,{expirationTtl:172800});
    const confirmedTicket=text(await env.LIVE_KV.get(ticketKey));
    if(confirmedTicket!==recordId){next+=1;continue;}
    const latestCounter=Math.max(next,Math.max(0,number(await env.LIVE_KV.get(counterKey))||0));
    await env.LIVE_KV.put(counterKey,String(latestCounter),{expirationTtl:172800});
    await env.LIVE_KV.put(mapKey,String(next),{expirationTtl:172800});
    if(record?.recordId){
      const shadowKey=`betpro:shadow:picks:${record.recordId}`;
      try{const raw=await env.LIVE_KV.get(shadowKey);if(raw){const canonical=JSON.parse(raw);if(!(number(canonical?.pickNumber)>0))await env.LIVE_KV.put(shadowKey,JSON.stringify({...canonical,pickNumber:next,pickDay:day}));}}catch{}
    }
    return next;
  }
  return next;
}

// 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks... quiero
// sean lo más profesional posible, claros y concisos y evitando dudas a la hora de leer"). These two
// builders used to show `publication.market`/`publication.selection` verbatim -- the raw internal
// code, never translated -- and a header ("PICK LIVE APROBADO" / "PICK PREPARTIDO APROBADO") that
// didn't match the wording the auto-publication paths use for the exact same kind of pick
// (qualified-prematch-auto-publication.js's "PICK PREMATCH", live-direct-publication-policy.js's
// "PICK LIVE"). A subscriber could see either wording/translation for the same kind of pick purely
// depending on whether a human clicked the Telegram approve button or the automatic policy published
// it first. Both now share the exact same header text, the same friendly market/selection dictionary,
// and the same footer, so every public pick alert -- however it got approved -- looks identical.
export function buildAutomaticLiveTelegramMessage(record={},publication={}){
  const sport=detectRapidSport(publication),minute=number(publication.minute),score=text(publication.score);
  const selection=friendlySelectionLabel(publication),market=friendlyMarketLabel(publication.market,publication);
  const odds=number(publication.odds??record.odds);
  return [
    '🚨 <b>BETPRO AI — PICK LIVE</b>','',
    `${rapidSportEmoji(sport)} <b>${escapeHtml(publication.homeTeam)} vs ${escapeHtml(publication.awayTeam)}</b>`,
    publication.competition?`🏆 ${escapeHtml(publication.competition)}`:null,
    `⏱ <b>LIVE${minute!==null?` ${minute}'`:''}</b>${score?` · ${escapeHtml(score)}`:''}`,'',
    `🎯 <b>${escapeHtml(market)}</b>`,
    `<b>Selección:</b> ${escapeHtml(selection)}`,
    `<b>Cuota Bet365:</b> ${escapeHtml(odds!==null?odds.toFixed(2):(publication.odds??record.odds))}`,
    publication.entryCondition?`✅ <b>Entrada:</b> ${escapeHtml(publication.entryCondition)}`:null,
    publication.invalidationCondition?`⛔ <b>Invalidación:</b> ${escapeHtml(publication.invalidationCondition)}`:null,'',
    publication.sportsThesis?`🧠 ${escapeHtml(compact(publication.sportsThesis))}`:null,'',
    '✅ Bet365 verificada · Comité sin vetos · Aprobación humana registrada',
    '⚠️ Ningún pronóstico garantiza el resultado. Juego responsable.'
  ].filter(value=>value!==null&&value!==undefined).join('\n');
}

export function buildApprovedTelegramMessage(record={},publication={}){
  if(live(publication))return buildAutomaticLiveTelegramMessage(record,publication);
  const sport=detectRapidSport(publication),selection=friendlySelectionLabel(publication),market=friendlyMarketLabel(publication.market,publication);
  const odds=number(publication.odds??record.odds);
  const localizedKickoff=publication.kickoff?localizeKickoff(publication.kickoff,publication.venueTimeZone):{ok:false};
  const kickoffLine=localizedKickoff.ok?`🕒 <b>${escapeHtml(localizedKickoff.madrid)} (hora España)</b>`:null;
  return [
    '🚨 <b>BETPRO AI — PICK PREMATCH</b>','',
    `${rapidSportEmoji(sport)} <b>${escapeHtml(publication.homeTeam)} vs ${escapeHtml(publication.awayTeam)}</b>`,
    publication.competition?`🏆 ${escapeHtml(publication.competition)}`:null,
    kickoffLine,'',
    `🎯 <b>${escapeHtml(market)}</b>`,
    `<b>Selección:</b> ${escapeHtml(selection)}`,
    `<b>Cuota Bet365:</b> ${escapeHtml(odds!==null?odds.toFixed(2):(publication.odds??record.odds))}`,'',
    publication.sportsThesis?`🧠 ${escapeHtml(compact(publication.sportsThesis))}`:null,'',
    '✅ Bet365 verificada · Comité sin vetos · Aprobación humana registrada',
    '⚠️ Ningún pronóstico garantiza el resultado. Juego responsable.'
  ].filter(value=>value!==null&&value!==undefined).join('\n');
}

function validate(record={},publication={},env={},destinations=[]){
  const blockers=[];
  if(!immutableApproval(record))blockers.push('IMMUTABLE_HUMAN_APPROVAL_REQUIRED');
  if(publication.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(publication.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!text(publication.homeTeam)||!text(publication.awayTeam))blockers.push('TEAMS_REQUIRED');
  if(!text(publication.market)||!text(publication.selection))blockers.push('MARKET_SELECTION_REQUIRED');
  const odds=number(publication.odds??record.odds);
  if(odds===null||odds<=1)blockers.push('VALID_ODDS_REQUIRED');
  // Destination lookup happens inside the fanout loop so legacy aliases and historical
  // Shadow delivery receipts can recover the exact public chat safely. The loop remains fail-closed.
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)blockers.push('LIVE_KV_REQUIRED');
  return [...new Set(blockers)];
}

async function telegramSendOne(fetchImpl,token,chatId,chunk){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:chunk,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={}; try{body=await response.json();}catch{}
  const errorCode=Number(body?.error_code);
  return response?.ok&&body?.ok===true&&body?.result?.message_id!==undefined
    ?{ok:true,messageId:body.result.message_id,chatId:text(body?.result?.chat?.id||chatId)}
    :{ok:false,status:response?.status??0,errorCode:Number.isFinite(errorCode)?errorCode:null,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}

async function telegramSend(fetchImpl,credentials,chatId,message){
  const chunks=splitTelegramMessage(message),attempts=[];
  for(const credential of credentials){
    let last=null,failed=null,sentChunks=0;
    for(const chunk of chunks){
      const sent=await telegramSendOne(fetchImpl,credential.token,chatId,chunk);
      if(!sent.ok){failed=sent;break;}
      sentChunks+=1;last=sent;
    }
    attempts.push({tokenSource:credential.source,ok:!failed,sentChunks,status:failed?.status??null,errorCode:failed?.errorCode??null,error:failed?.error??null});
    if(!failed&&last)return{...last,tokenSource:credential.source,sentChunks,credentialAttempts:attempts};
    if(sentChunks>0)return{ok:false,status:failed?.status??0,errorCode:failed?.errorCode??null,error:failed?.error||'TELEGRAM_PARTIAL_CHUNK_DELIVERY',sentChunks,partial:true,tokenSource:credential.source,credentialAttempts:attempts};
  }
  const lastAttempt=attempts[attempts.length-1]||{};
  return{ok:false,status:lastAttempt.status??0,errorCode:lastAttempt.errorCode??null,error:lastAttempt.error||'TELEGRAM_SEND_FAILED',sentChunks:0,credentialAttempts:attempts};
}

async function readLiveFreeCounter(env,at){
  const day=madridDay(at),key=`betpro:telegram:live-free-daily:${day}`,raw=await env.LIVE_KV.get(key);
  if(!raw)return {day,key,count:0,fingerprints:[]};
  try{ const parsed=JSON.parse(raw); return {day,key,count:Number(parsed?.count)||0,fingerprints:Array.isArray(parsed?.fingerprints)?parsed.fingerprints:[]}; }
  catch{ return {day,key,count:Number(raw)||0,fingerprints:[]}; }
}

async function reserveLiveFreePublication(env,fingerprint,at){
  const state=await readLiveFreeCounter(env,at);
  if(state.fingerprints.includes(fingerprint))return {...state,allowed:true,duplicate:true,limit:2};
  if(state.count>=2)return {...state,allowed:false,duplicate:false,limit:2};
  return {...state,allowed:true,duplicate:false,limit:2};
}

async function commitLiveFreePublication(env,reservation,fingerprint,at){
  if(reservation.duplicate)return;
  const fingerprints=[...new Set([...reservation.fingerprints,fingerprint])];
  await env.LIVE_KV.put(reservation.key,JSON.stringify({day:reservation.day,count:fingerprints.length,fingerprints,updatedAt:new Date(at??Date.now()).toISOString()}),{expirationTtl:172800});
}

export async function publishApprovedPickToPublicTelegram(env={},record={},publication={},message='',options={}){
  const destinations=normalizeTelegramDestinations(options.destinations??record?.humanReviewDecision?.destinations);
  const blockers=validate(record,publication,env,destinations);
  const pickType=live(publication)?'live':'prematch';
  if(blockers.length)return {ok:false,blocked:true,attempted:false,automaticLive:false,pickType,destinations,blockers,externalEffectsExecuted:false,results:[]};
  const fetchImpl=options.fetchImpl||fetch;
  const pickNumber=await ensureDailyPickNumber(env,record,options.at??Date.now());
  const baseRendered=text(message)||buildApprovedTelegramMessage({...record,pickNumber},{...publication,pickNumber});
  const rendered=pickNumber?`📌 <b>PICK #${pickNumber} DEL DÍA</b>\n\n${baseRendered}`:baseRendered;
  const fingerprint=safeKey(`${record.recordId||record.fixtureId}:${publication.market}:${publication.selection}:${publication.line??''}:${publication.odds}`);
  const results=[];
  for(const channel of destinations){
    let destination=resolvePublicTelegramDestination(env,channel);
    if(!destination.ok&&destination.reason!== 'TELEGRAM_BOT_TOKEN_REQUIRED'){const recovered=await recoverPublicTelegramChat(env,channel);if(recovered){const credentials=telegramTokenCandidates(env,channel);destination=credentials.length?{...recovered,credentials,tokenSources:credentials.map(x=>x.source)}:{...recovered,ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED',credentials:[]};}}
    if(!destination.ok){
      results.push({channel,ok:false,reason:destination.reason||'PUBLIC_TELEGRAM_DESTINATION_REQUIRED',chatIdSource:destination.chatIdSource||null,tokenSources:destination.tokenSources||[]});
      continue;
    }
    const {chatId,chatIdSource,credentials}=destination,key=`betpro:telegram:approved-published:${channel}:${fingerprint}`;
    const existing=await env.LIVE_KV.get(key);
    if(existing){results.push({channel,ok:true,duplicate:true,idempotent:true,chatIdSource});continue;}
    let liveFreeReservation=null;
    if(pickType==='live'&&channel==='free'){
      liveFreeReservation=await reserveLiveFreePublication(env,fingerprint,options.at);
      if(!liveFreeReservation.allowed){
        results.push({channel,ok:true,skipped:true,duplicate:false,reason:'DAILY_FREE_LIVE_LIMIT_REACHED',limit:liveFreeReservation.limit,count:liveFreeReservation.count,day:liveFreeReservation.day,chatIdSource});
        continue;
      }
    }
    const sent=await telegramSend(fetchImpl,credentials,chatId,rendered);
    results.push({channel,...sent,chatIdSource,duplicate:false});
    if(sent.ok){
      await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,pickType,channel,chatIdSource,messageId:sent.messageId,tokenSource:sent.tokenSource,publishedAt:new Date(options.at??Date.now()).toISOString()}),{expirationTtl:604800});
      if(liveFreeReservation)await commitLiveFreePublication(env,liveFreeReservation,fingerprint,options.at);
    }
  }
  const ok=results.length===destinations.length&&results.every(item=>item.ok===true);
  return {ok,blocked:false,attempted:true,automaticLive:false,pickType,destinations,dailyFreeLiveLimit:2,blockers:ok?[]:['APPROVED_TELEGRAM_DELIVERY_INCOMPLETE'],externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate&&!item.skipped),results};
}

export async function publishApprovedLiveToPublicTelegram(env={},record={},publication={},message='',options={}){
  return publishApprovedPickToPublicTelegram(env,record,publication,message,options);
}

export default {
  publishApprovedPickToPublicTelegram,
  publishApprovedLiveToPublicTelegram,
  buildApprovedTelegramMessage,
  buildAutomaticLiveTelegramMessage,
  normalizeTelegramDestinations,
  telegramTokenCandidates,
  publicTelegramChat,
  resolvePublicTelegramDestination,
  ensureDailyPickNumber
};
