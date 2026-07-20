function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function live(publication={}){ return publication.live===true||text(publication.status).toLowerCase().includes('live'); }
function safeKey(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }
function escapeHtml(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function immutableApproval(record={}){
  return ['SHADOW_APPROVED','HUMAN_APPROVED','HUMAN_APPROVED_TELEGRAM_SENT'].includes(text(record.state))
    && record.humanReviewApproved===true
    && record?.humanReviewDecision?.decision==='APPROVE';
}
function normalizeDestinations(value){
  const source=value===undefined||value===null?['free','premium']:(Array.isArray(value)?value:[value]);
  const flattened=source.flatMap(item=>text(item).toLowerCase().split(',')).map(item=>item.trim()).filter(Boolean);
  if(flattened.includes('both')||flattened.includes('all'))return ['free','premium'];
  return [...new Set(flattened.filter(item=>item==='free'||item==='premium'))];
}
function madridDay(value){
  const date=value instanceof Date?value:new Date(value||Date.now());
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const read=type=>parts.find(part=>part.type===type)?.value||'';
  return `${read('year')}-${read('month')}-${read('day')}`;
}
async function liveFreeCount(env,day){
  const raw=await env.LIVE_KV.get(`betpro:telegram:live-free-count:${day}`);
  if(!raw)return 0;
  try{ const parsed=JSON.parse(raw); return Math.max(0,Number(parsed?.count??parsed)||0); }catch{ return Math.max(0,Number(raw)||0); }
}

export function buildAutomaticLiveTelegramMessage(record={},publication={}){
  const minute=number(publication.minute),score=text(publication.score),line=text(publication.line);
  const selection=[text(publication.selection),line].filter(Boolean).join(' ');
  return [
    '🚨 <b>BETPRO AI — PICK LIVE APROBADO</b>','',
    `⚽ <b>${escapeHtml(publication.homeTeam)} vs ${escapeHtml(publication.awayTeam)}</b>`,
    publication.competition?`🏆 ${escapeHtml(publication.competition)}`:null,
    `⏱ <b>LIVE${minute!==null?` ${minute}'`:''}</b>${score?` · ${escapeHtml(score)}`:''}`,'',
    `🎯 <b>${escapeHtml(publication.market)}</b>`,
    `<b>Selección:</b> ${escapeHtml(selection)}`,
    `<b>Cuota Bet365:</b> ${escapeHtml(publication.odds??record.odds)}`,
    publication.entryCondition?`✅ <b>Entrada:</b> ${escapeHtml(publication.entryCondition)}`:null,
    publication.invalidationCondition?`⛔ <b>Invalidación:</b> ${escapeHtml(publication.invalidationCondition)}`:null,'',
    publication.sportsThesis?`🧠 ${escapeHtml(publication.sportsThesis)}`:null,'',
    '✅ Bet365 verificada · Estadísticas LIVE verificadas · Comité sin vetos · Aprobación humana registrada',
    '⚠️ Juego responsable. Ningún pronóstico garantiza beneficio.'
  ].filter(value=>value!==null&&value!==undefined).join('\n');
}

export function buildApprovedTelegramMessage(record={},publication={}){
  if(live(publication))return buildAutomaticLiveTelegramMessage(record,publication);
  const line=text(publication.line),selection=[text(publication.selection),line].filter(Boolean).join(' ');
  return [
    '🎯 <b>BETPRO AI — PICK PREPARTIDO APROBADO</b>','',
    `⚽ <b>${escapeHtml(publication.homeTeam)} vs ${escapeHtml(publication.awayTeam)}</b>`,
    publication.competition?`🏆 ${escapeHtml(publication.competition)}`:null,
    publication.kickoff?`🕒 ${escapeHtml(publication.kickoff)}`:null,'',
    `🎯 <b>${escapeHtml(publication.market)}</b>`,
    `<b>Selección:</b> ${escapeHtml(selection)}`,
    `<b>Cuota Bet365:</b> ${escapeHtml(publication.odds??record.odds)}`,'',
    publication.sportsThesis?`🧠 ${escapeHtml(publication.sportsThesis)}`:null,'',
    '✅ Bet365 verificada · Comité sin vetos · Aprobación humana registrada',
    '⚠️ Juego responsable. Ningún pronóstico garantiza beneficio.'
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
  if(!text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN))blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
  if(!destinations.length)blockers.push('TELEGRAM_DESTINATION_REQUIRED');
  if(destinations.includes('free')&&!text(env.BETPRO_TELEGRAM_FREE_CHAT_ID))blockers.push('FREE_TELEGRAM_CHAT_REQUIRED');
  if(destinations.includes('premium')&&!text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID))blockers.push('PREMIUM_TELEGRAM_CHAT_REQUIRED');
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)blockers.push('LIVE_KV_REQUIRED');
  return blockers;
}

async function telegramSend(fetchImpl,token,chatId,message){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={}; try{body=await response.json();}catch{}
  return response?.ok&&body?.ok!==false?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,status:response?.status??0,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}

export async function publishApprovedPickToPublicTelegram(env={},record={},publication={},message='',options={}){
  const destinations=normalizeDestinations(options.destinations),blockers=validate(record,publication,env,destinations);
  const pickType=live(publication)?'live':'prematch';
  if(blockers.length)return {ok:false,blocked:true,attempted:false,automaticLive:false,pickType,destinations,blockers,externalEffectsExecuted:false,results:[]};
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),fetchImpl=options.fetchImpl||fetch;
  const rendered=text(message)||buildApprovedTelegramMessage(record,publication);
  const fingerprint=safeKey(`${record.recordId||record.fixtureId}:${publication.market}:${publication.selection}:${publication.line??''}:${publication.odds}`);
  const chatIds={free:text(env.BETPRO_TELEGRAM_FREE_CHAT_ID),premium:text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)};
  const targets=destinations.map(channel=>[channel,chatIds[channel]]),results=[],day=madridDay(options.at);
  for(const [channel,chatId] of targets){
    const key=`betpro:telegram:approved-published:${channel}:${fingerprint}`;
    const existing=await env.LIVE_KV.get(key);
    if(existing){results.push({channel,chatId,ok:true,duplicate:true,idempotent:true});continue;}
    if(pickType==='live'&&channel==='free'){
      const count=await liveFreeCount(env,day);
      if(count>=2){results.push({channel,chatId,ok:true,duplicate:false,skipped:true,reason:'LIVE_FREE_DAILY_LIMIT_REACHED',day,limit:2,count});continue;}
      const sent=await telegramSend(fetchImpl,token,chatId,rendered);
      results.push({channel,chatId,...sent,duplicate:false,day,limit:2,countBefore:count});
      if(sent.ok){
        const publishedAt=new Date(options.at||Date.now()).toISOString();
        await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,pickType,channel,chatId,messageId:sent.messageId,publishedAt}),{expirationTtl:604800});
        await env.LIVE_KV.put(`betpro:telegram:live-free-count:${day}`,JSON.stringify({day,count:count+1,updatedAt:publishedAt}),{expirationTtl:172800});
      }
      continue;
    }
    const sent=await telegramSend(fetchImpl,token,chatId,rendered);
    results.push({channel,chatId,...sent,duplicate:false});
    if(sent.ok)await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,pickType,channel,chatId,messageId:sent.messageId,publishedAt:new Date(options.at||Date.now()).toISOString()}),{expirationTtl:604800});
  }
  const onlySkipped=results.length>0&&results.every(item=>item.skipped===true),ok=results.length===targets.length&&results.every(item=>item.ok===true)&&!onlySkipped;
  const resultBlockers=ok?[]:onlySkipped?['LIVE_FREE_DAILY_LIMIT_REACHED']:['APPROVED_TELEGRAM_DELIVERY_INCOMPLETE'];
  return {ok,blocked:false,attempted:true,automaticLive:false,pickType,destinations,blockers:resultBlockers,externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate&&!item.skipped),results};
}

export async function publishApprovedLiveToPublicTelegram(env={},record={},publication={},message='',options={}){
  return publishApprovedPickToPublicTelegram(env,record,publication,message,options);
}

export default {publishApprovedPickToPublicTelegram,publishApprovedLiveToPublicTelegram,buildApprovedTelegramMessage,buildAutomaticLiveTelegramMessage};