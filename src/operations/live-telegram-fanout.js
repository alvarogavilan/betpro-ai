function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function live(publication={}){ return publication.live===true||text(publication.status).toLowerCase().includes('live'); }
function safeKey(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }

function validate(record={},publication={},env={}){
  const blockers=[];
  if(!live(publication))blockers.push('LIVE_PICK_REQUIRED');
  if(text(record.state)!=='SHADOW_PENDING_HUMAN_REVIEW')blockers.push('SHADOW_PENDING_RECORD_REQUIRED');
  if(record.humanReviewRequired!==true)blockers.push('HUMAN_REVIEW_CONTRACT_REQUIRED');
  if(publication.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(publication.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!text(publication.homeTeam)||!text(publication.awayTeam))blockers.push('TEAMS_REQUIRED');
  if(!text(publication.market)||!text(publication.selection))blockers.push('MARKET_SELECTION_REQUIRED');
  const odds=number(publication.odds??record.odds);
  if(odds===null||odds<=1)blockers.push('VALID_ODDS_REQUIRED');
  if(!text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN))blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
  if(!text(env.BETPRO_TELEGRAM_FREE_CHAT_ID))blockers.push('FREE_TELEGRAM_CHAT_REQUIRED');
  if(!text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID))blockers.push('PREMIUM_TELEGRAM_CHAT_REQUIRED');
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)blockers.push('LIVE_KV_REQUIRED');
  return blockers;
}

async function telegramSend(fetchImpl,token,chatId,message){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})
  });
  let body={}; try{body=await response.json();}catch{}
  return response?.ok&&body?.ok!==false?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,status:response?.status??0,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}

export async function publishApprovedLiveToPublicTelegram(env={},record={},publication={},message='',options={}){
  const blockers=validate(record,publication,env);
  if(blockers.length)return {ok:false,blocked:true,attempted:false,automaticLive:true,blockers,externalEffectsExecuted:false,results:[]};
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN);
  const fetchImpl=options.fetchImpl||fetch;
  const fingerprint=safeKey(`${record.recordId||record.fixtureId}:${publication.market}:${publication.selection}:${publication.odds}`);
  const targets=[['free',text(env.BETPRO_TELEGRAM_FREE_CHAT_ID)],['premium',text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)]];
  const results=[];
  for(const [channel,chatId] of targets){
    const key=`betpro:telegram:live-published:${channel}:${fingerprint}`;
    const existing=await env.LIVE_KV.get(key);
    if(existing){ results.push({channel,chatId,ok:true,duplicate:true,idempotent:true}); continue; }
    const sent=await telegramSend(fetchImpl,token,chatId,message);
    results.push({channel,chatId,...sent,duplicate:false});
    if(sent.ok)await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,channel,chatId,messageId:sent.messageId,publishedAt:new Date().toISOString()}),{expirationTtl:604800});
  }
  const ok=results.length===2&&results.every(item=>item.ok===true);
  return {ok,blocked:false,attempted:true,automaticLive:true,blockers:ok?[]:['LIVE_TELEGRAM_DELIVERY_INCOMPLETE'],externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate),results};
}

export default {publishApprovedLiveToPublicTelegram};
