function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function live(publication={}){ return publication.live===true||text(publication.status).toLowerCase().includes('live'); }
function safeKey(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }
function escapeHtml(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

export function buildAutomaticLiveTelegramMessage(record={},publication={}){
  const minute=number(publication.minute),score=text(publication.score),line=text(publication.line);
  const selection=[text(publication.selection),line].filter(Boolean).join(' ');
  return [
    '🚨 <b>BETPRO AI — PICK LIVE VERIFICADO</b>',
    '',
    `⚽ <b>${escapeHtml(publication.homeTeam)} vs ${escapeHtml(publication.awayTeam)}</b>`,
    publication.competition?`🏆 ${escapeHtml(publication.competition)}`:null,
    `⏱ <b>LIVE${minute!==null?` ${minute}'`:''}</b>${score?` · ${escapeHtml(score)}`:''}`,
    '',
    `🎯 <b>${escapeHtml(publication.market)}</b>`,
    `<b>Selección:</b> ${escapeHtml(selection)}`,
    `<b>Cuota Bet365:</b> ${escapeHtml(publication.odds??record.odds)}`,
    publication.entryCondition?`✅ <b>Entrada:</b> ${escapeHtml(publication.entryCondition)}`:null,
    publication.invalidationCondition?`⛔ <b>Invalidación:</b> ${escapeHtml(publication.invalidationCondition)}`:null,
    '',
    publication.sportsThesis?`🧠 ${escapeHtml(publication.sportsThesis)}`:null,
    '',
    '✅ Bet365 verificada · Estadísticas LIVE verificadas · Comité sin vetos',
    '⚠️ Juego responsable. Ningún pronóstico garantiza beneficio.'
  ].filter(value=>value!==null&&value!==undefined).join('\n');
}

function validate(record={},publication={},env={}){
  const blockers=[];
  if(!live(publication))blockers.push('LIVE_PICK_REQUIRED');
  if(text(record.state)!=='SHADOW_APPROVED')blockers.push('SHADOW_APPROVED_RECORD_REQUIRED');
  if(record?.humanReviewDecision?.decision!=='APPROVE')blockers.push('APPROVAL_DECISION_REQUIRED');
  if(record?.humanReviewApproved!==true)blockers.push('HUMAN_APPROVAL_FLAG_REQUIRED');
  if(publication.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(publication.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!text(publication.homeTeam)||!text(publication.awayTeam))blockers.push('TEAMS_REQUIRED');
  if(!text(publication.market)||!text(publication.selection))blockers.push('MARKET_SELECTION_REQUIRED');
  const odds=number(publication.odds??record.odds);
  if(odds===null||odds<=1)blockers.push('VALID_ODDS_REQUIRED');
  if(!text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN))blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
  if(!text(env.BETPRO_ALERT_CHAT_ID))blockers.push('PRIVATE_TELEGRAM_CHAT_REQUIRED');
  if(!text(env.BETPRO_TELEGRAM_FREE_CHAT_ID))blockers.push('FREE_TELEGRAM_CHAT_REQUIRED');
  if(!text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID))blockers.push('PREMIUM_TELEGRAM_CHAT_REQUIRED');
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)blockers.push('LIVE_KV_REQUIRED');
  return blockers;
}

async function telegramSend(fetchImpl,token,chatId,message){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={}; try{body=await response.json();}catch{}
  return response?.ok&&body?.ok!==false?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,status:response?.status??0,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}

export async function publishApprovedLiveToPublicTelegram(env={},record={},publication={},message='',options={}){
  const blockers=validate(record,publication,env);
  if(blockers.length)return {ok:false,blocked:true,attempted:false,automaticLive:false,blockers,externalEffectsExecuted:false,results:[]};
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),fetchImpl=options.fetchImpl||fetch;
  const suppliedMessage=text(message),rendered=suppliedMessage||buildAutomaticLiveTelegramMessage(record,publication);
  const fingerprint=safeKey(`${record.recordId||record.fixtureId}:${publication.market}:${publication.selection}:${publication.odds}`);
  const privateAlreadyDelivered=Boolean(suppliedMessage);
  const targets=[...(!privateAlreadyDelivered?[['private',text(env.BETPRO_ALERT_CHAT_ID)]]:[]),['free',text(env.BETPRO_TELEGRAM_FREE_CHAT_ID)],['premium',text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)]];
  const results=[];
  for(const [channel,chatId] of targets){
    const key=`betpro:telegram:live-published:${channel}:${fingerprint}`;
    const existing=await env.LIVE_KV.get(key);
    if(existing){ results.push({channel,chatId,ok:true,duplicate:true,idempotent:true}); continue; }
    const sent=await telegramSend(fetchImpl,token,chatId,rendered);
    results.push({channel,chatId,...sent,duplicate:false});
    if(sent.ok)await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,channel,chatId,messageId:sent.messageId,publishedAt:new Date().toISOString()}),{expirationTtl:604800});
  }
  const ok=results.length===targets.length&&results.every(item=>item.ok===true);
  return {ok,blocked:false,attempted:true,automaticLive:false,privateAlreadyDelivered,blockers:ok?[]:['LIVE_TELEGRAM_DELIVERY_INCOMPLETE'],externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate),results};
}

export default {publishApprovedLiveToPublicTelegram,buildAutomaticLiveTelegramMessage};
