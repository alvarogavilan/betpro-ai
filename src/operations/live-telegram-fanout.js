function text(value){ return String(value ?? '').trim(); }

function isLive(publication={}){
  return publication.live===true || text(publication.status).toLowerCase().includes('live');
}

function credentials(env={},channel){
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN);
  if(channel==='TELEGRAM_FREE')return {token,chatId:text(env.BETPRO_TELEGRAM_FREE_CHAT_ID)};
  if(channel==='TELEGRAM_PREMIUM')return {token,chatId:text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)};
  return {token:'',chatId:''};
}

async function sendOnce(token,chatId,message,fetchImpl){
  if(!token)return {ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED',externalEffectsExecuted:false};
  if(!chatId)return {ok:false,error:'TELEGRAM_CHAT_ID_REQUIRED',externalEffectsExecuted:false};
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})
  });
  let payload={}; try{payload=await response.json();}catch{}
  if(!response.ok||payload?.ok!==true)return {ok:false,error:'TELEGRAM_SEND_FAILED',httpStatus:response.status,detail:text(payload?.description),externalEffectsExecuted:false};
  return {ok:true,messageId:payload?.result?.message_id??null,chatId:String(payload?.result?.chat?.id??chatId),externalEffectsExecuted:true};
}

async function sendWithRetry(token,chatId,message,fetchImpl,maxAttempts){
  let last={ok:false,error:'TELEGRAM_SEND_FAILED',externalEffectsExecuted:false};
  for(let attempt=1;attempt<=maxAttempts;attempt+=1){
    try{last=await sendOnce(token,chatId,message,fetchImpl);}catch(error){last={ok:false,error:'TELEGRAM_SEND_FAILED',detail:text(error?.message||error),externalEffectsExecuted:false};}
    if(last.ok)return {...last,attempts:attempt};
  }
  return {...last,attempts:maxAttempts};
}

export async function publishApprovedLiveToPublicTelegram(env={},record={},publication={},message='',options={}){
  const blockers=[];
  if(record.humanReviewApproved!==true)blockers.push('HUMAN_APPROVAL_REQUIRED');
  if(!isLive(publication))blockers.push('LIVE_PICK_REQUIRED');
  if(publication.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(publication.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!text(message))blockers.push('TELEGRAM_MESSAGE_REQUIRED');
  if(blockers.length)return {ok:false,blocked:true,blockers,externalEffectsExecuted:false,results:[]};

  const fetchImpl=options.fetchImpl||globalThis.fetch;
  const maxAttempts=Math.max(1,Math.min(3,Number(options.maxAttempts)||3));
  const results=[];
  for(const channel of ['TELEGRAM_FREE','TELEGRAM_PREMIUM']){
    const configured=credentials(env,channel);
    const result=await sendWithRetry(configured.token,configured.chatId,message,fetchImpl,maxAttempts);
    results.push({channel,...result});
  }
  return {ok:results.every(item=>item.ok),blocked:false,externalEffectsExecuted:results.some(item=>item.externalEffectsExecuted),results};
}

export default {publishApprovedLiveToPublicTelegram};
