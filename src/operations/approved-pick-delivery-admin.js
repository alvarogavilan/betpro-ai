import { buildDetailedPrivatePickMessage } from './private-telegram-pick-admin.js';
import { publishApprovedPickToPublicTelegram, resolvePublicTelegramDestination, recoverPublicTelegramChat, telegramTokenCandidates } from './live-telegram-fanout.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
async function telegramCall(token,method,payload){const response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body=null;try{body=await response.json();}catch{}return {ok:response.ok&&body?.ok===true,status:response.status,body};}
function publicationFrom(record){return record?.publication&&typeof record.publication==='object'?record.publication:{};}
function blockersFor(record,pub,env){
  const blockers=[];
  if(record?.state!=='SHADOW_APPROVED')blockers.push('IMMUTABLE_HUMAN_APPROVAL_REQUIRED');
  if(record?.humanReviewDecision?.decision!=='APPROVE')blockers.push('APPROVAL_DECISION_REQUIRED');
  if(record?.humanReviewApproved!==true)blockers.push('HUMAN_APPROVAL_FLAG_REQUIRED');
  if(pub.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!text(pub.homeTeam)||!text(pub.awayTeam))blockers.push('TEAMS_REQUIRED');
  if(!text(pub.market)||!text(pub.selection))blockers.push('MARKET_SELECTION_REQUIRED');
  if(!(Number(pub.odds??record.odds)>1))blockers.push('VALID_ODDS_REQUIRED');
  if(!text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN||env.BETPRO_TELEGRAM_BOT_TOKEN))blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
  if(!text(env.TELEGRAM_CHAT_ID||env.BETPRO_ALERT_CHAT_ID))blockers.push('PRIVATE_TELEGRAM_CHAT_REQUIRED');
  return [...new Set(blockers)];
}
async function publicDestinationBlockers(env={}){
  const blockers=[];
  for(const channel of ['free','premium']){
    const direct=resolvePublicTelegramDestination(env,channel);
    if(direct.ok)continue;
    let recovered=null;
    if(direct.reason==='FREE_TELEGRAM_CHAT_REQUIRED'||direct.reason==='PREMIUM_TELEGRAM_CHAT_REQUIRED')recovered=await recoverPublicTelegramChat(env,channel);
    if(recovered?.ok){
      if(telegramTokenCandidates(env,channel).length)continue;
      blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
      continue;
    }
    blockers.push(direct.reason||recovered?.reason||(channel==='free'?'FREE_TELEGRAM_CHAT_REQUIRED':'PREMIUM_TELEGRAM_CHAT_REQUIRED'));
  }
  return [...new Set(blockers)];
}
function publicReceipts(record={}){return Array.isArray(record?.delivery?.publicFanout)?record.delivery.publicFanout.filter(x=>x?.ok===true&&!x?.skipped):[];}
async function sendMilestone(env,record,body){
  const milestone=body?.milestone&&typeof body.milestone==='object'?body.milestone:null;
  if(!milestone)return null;
  if(record?.humanReviewApproved!==true||record?.humanReviewDecision?.decision!=='APPROVE')return{ok:false,error:'IMMUTABLE_HUMAN_APPROVAL_REQUIRED'};
  const id=text(milestone.id),content=text(milestone.content);if(!id||!content)return{ok:false,error:'MILESTONE_ID_AND_CONTENT_REQUIRED'};
  const receiptByChannel=new Map(publicReceipts(record).map(x=>[text(x.channel).toLowerCase(),x]));
  const destinations=Array.isArray(milestone.destinations)&&milestone.destinations.length?milestone.destinations:['free','premium'];
  const results=[];
  for(const rawChannel of destinations){
    const channel=text(rawChannel).toLowerCase();if(!['free','premium'].includes(channel))continue;
    const key=`betpro:telegram:milestone:${id}:${channel}:${text(record.recordId)}`,existing=await env.LIVE_KV.get(key);
    if(existing){let saved={};try{saved=JSON.parse(existing);}catch{}results.push({channel,ok:true,duplicate:true,messageId:saved.messageId??null,replyToMessageId:saved.replyToMessageId??null});continue;}
    const original=receiptByChannel.get(channel)||null;
    let destination=resolvePublicTelegramDestination(env,channel);if(!destination.ok){const recovered=await recoverPublicTelegramChat(env,channel);if(recovered){const credentials=telegramTokenCandidates(env,channel);destination=credentials.length?{...recovered,ok:true,credentials}:{...recovered,ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED'};}}
    if(!destination.ok){results.push({channel,ok:false,error:destination.reason||'PUBLIC_TELEGRAM_DESTINATION_REQUIRED'});continue;}
    const replyToMessageId=original?.messageId??null;let sent=null,attempts=[];
    for(const credential of destination.credentials||telegramTokenCandidates(env,channel)){
      const payload={chat_id:destination.chatId,text:content,disable_web_page_preview:true};if(replyToMessageId!==null)payload.reply_parameters={message_id:replyToMessageId,allow_sending_without_reply:true};
      const response=await telegramCall(credential.token,'sendMessage',payload);attempts.push({tokenSource:credential.source,ok:response.ok,status:response.status,description:text(response.body?.description)||null});
      if(response.ok){sent={ok:true,channel,chatId:String(response.body?.result?.chat?.id??destination.chatId),messageId:response.body?.result?.message_id??null,replyToMessageId,tokenSource:credential.source,credentialAttempts:attempts};break;}
    }
    if(!sent)sent={ok:false,channel,chatId:destination.chatId,error:'TELEGRAM_MILESTONE_SEND_FAILED',replyToMessageId,credentialAttempts:attempts};
    results.push(sent);if(sent.ok)await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId,id,channel,chatId:sent.chatId,messageId:sent.messageId,replyToMessageId,sentAt:new Date().toISOString()}),{expirationTtl:31536000});
  }
  const ok=results.length>0&&results.every(x=>x.ok===true);return{ok,id,results,externalEffectsExecuted:results.some(x=>x.ok&&!x.duplicate)};
}

export async function handleApprovedPickDeliveryAdmin(request,env={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const body=await readJson(request)||{},recordId=text(body.recordId);
  if(!recordId)return json({ok:false,error:'RECORD_ID_REQUIRED'},400);
  const key=`betpro:shadow:picks:${recordId}`,raw=await env.LIVE_KV.get(key);
  if(!raw)return json({ok:false,error:'SHADOW_RECORD_NOT_FOUND'},404);
  let record;try{record=JSON.parse(raw);}catch{return json({ok:false,error:'SHADOW_RECORD_INVALID'},500);}
  const milestone=await sendMilestone(env,record,body);if(milestone)return json(milestone,milestone.ok?200:424);
  if(record?.delivery?.sent===true)return json({ok:true,idempotent:true,recordId,state:record.state,delivery:record.delivery});
  const pub=publicationFrom(record);
  const blockers=[...new Set([...blockersFor(record,pub,env),...await publicDestinationBlockers(env)])];
  if(blockers.length)return json({ok:false,error:'APPROVED_PICK_NOT_DELIVERABLE',blockers},409);
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN||env.BETPRO_TELEGRAM_BOT_TOKEN),chatId=text(env.TELEGRAM_CHAT_ID||env.BETPRO_ALERT_CHAT_ID),privateKey=`betpro:telegram:approved-private:${recordId}`,existingPrivate=await env.LIVE_KV.get(privateKey),message=buildDetailedPrivatePickMessage(record,pub);
  let privateDelivery;
  if(existingPrivate){try{privateDelivery={...JSON.parse(existingPrivate),ok:true,duplicate:true,idempotent:true};}catch{privateDelivery={ok:true,duplicate:true,idempotent:true,chatId};}}
  else{
    const sent=await telegramCall(token,'sendMessage',{chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true});
    if(!sent.ok)return json({ok:false,error:'PRIVATE_TELEGRAM_SEND_FAILED',detail:text(sent.body?.description)},424);
    privateDelivery={ok:true,duplicate:false,messageId:sent.body?.result?.message_id??null,chatId:String(sent.body?.result?.chat?.id??chatId)};
    await env.LIVE_KV.put(privateKey,JSON.stringify({recordId,messageId:privateDelivery.messageId,chatId:privateDelivery.chatId,sentAt:new Date().toISOString()}),{expirationTtl:604800});
  }
  const fanout=await publishApprovedPickToPublicTelegram(env,record,pub,message);
  if(!fanout.ok)return json({ok:false,error:'PUBLIC_TELEGRAM_FANOUT_FAILED',recordId,privateDelivery,fanout},424);
  const now=new Date().toISOString();
  const updated={...record,state:'HUMAN_APPROVED_TELEGRAM_SENT',delivery:{sent:true,sentAt:now,privateMessageId:privateDelivery.messageId??null,privateChatId:privateDelivery.chatId??chatId,privateDuplicate:privateDelivery.duplicate===true,publicFanout:fanout.results},externalEffectsExecuted:true,auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'APPROVED_PICK_DELIVERED',at:now,source:'explicit_post_approval_delivery',publicFanout:fanout.results}]};
  await env.LIVE_KV.put(key,JSON.stringify(updated));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId,createdAt:updated.createdAt,state:updated.state}));
  return json({ok:true,recordId,state:updated.state,delivery:updated.delivery,fanout,safety:{approvalReused:true,automaticApproval:false,betting:false,payments:false}});
}

export { publicDestinationBlockers };
export default {handleApprovedPickDeliveryAdmin};
