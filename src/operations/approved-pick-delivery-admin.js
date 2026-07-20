import { buildDetailedPrivatePickMessage } from './private-telegram-pick-admin.js';
import { publishApprovedLiveToPublicTelegram } from './live-telegram-fanout.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
async function telegramCall(token,method,payload){const response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body=null;try{body=await response.json();}catch{}return {ok:response.ok&&body?.ok===true,status:response.status,body};}
function publicationFrom(record){return record?.publication&&typeof record.publication==='object'?record.publication:{};}
function blockersFor(record,pub){const blockers=[];if(record?.state!=='SHADOW_APPROVED')blockers.push('IMMUTABLE_HUMAN_APPROVAL_REQUIRED');if(record?.humanReviewDecision?.decision!=='APPROVE')blockers.push('APPROVAL_DECISION_REQUIRED');if(record?.humanReviewApproved!==true)blockers.push('HUMAN_APPROVAL_FLAG_REQUIRED');if(pub.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');if(!text(pub.homeTeam)||!text(pub.awayTeam))blockers.push('TEAMS_REQUIRED');if(!text(pub.market)||!text(pub.selection))blockers.push('MARKET_SELECTION_REQUIRED');if(!(Number(pub.odds??record.odds)>1))blockers.push('VALID_ODDS_REQUIRED');return blockers;}

export async function handleApprovedPickDeliveryAdmin(request,env={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const body=await readJson(request)||{},recordId=text(body.recordId);
  if(!recordId)return json({ok:false,error:'RECORD_ID_REQUIRED'},400);
  const key=`betpro:shadow:picks:${recordId}`,raw=await env.LIVE_KV.get(key);
  if(!raw)return json({ok:false,error:'SHADOW_RECORD_NOT_FOUND'},404);
  let record;try{record=JSON.parse(raw);}catch{return json({ok:false,error:'SHADOW_RECORD_INVALID'},500);}
  if(record?.delivery?.sent===true)return json({ok:true,idempotent:true,recordId,state:record.state,delivery:record.delivery});
  const pub=publicationFrom(record),blockers=blockersFor(record,pub);
  if(blockers.length)return json({ok:false,error:'APPROVED_PICK_NOT_DELIVERABLE',blockers},409);
  const token=text(env.TELEGRAM_BOT_TOKEN),chatId=text(env.TELEGRAM_CHAT_ID);
  if(!token||!chatId)return json({ok:false,error:'PRIVATE_TELEGRAM_NOT_CONFIGURED'},424);
  const message=buildDetailedPrivatePickMessage(record,pub);
  const sent=await telegramCall(token,'sendMessage',{chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true});
  if(!sent.ok)return json({ok:false,error:'PRIVATE_TELEGRAM_SEND_FAILED',detail:text(sent.body?.description)},424);
  const fanout=await publishApprovedLiveToPublicTelegram(env,{...record,humanReviewApproved:true},pub,message);
  const now=new Date().toISOString();
  const updated={...record,state:'HUMAN_APPROVED_TELEGRAM_SENT',delivery:{sent:true,sentAt:now,privateMessageId:sent.body?.result?.message_id??null,privateChatId:String(sent.body?.result?.chat?.id??chatId),publicFanout:fanout?.results||[]},externalEffectsExecuted:true,auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'APPROVED_PICK_DELIVERED',at:now,source:'explicit_post_approval_delivery',publicFanout:fanout?.results||[]}]};
  await env.LIVE_KV.put(key,JSON.stringify(updated));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId,createdAt:updated.createdAt,state:updated.state}));
  return json({ok:true,recordId,state:updated.state,delivery:updated.delivery,fanout,safety:{approvalReused:true,automaticApproval:false,betting:false,payments:false}});
}

export default {handleApprovedPickDeliveryAdmin};
