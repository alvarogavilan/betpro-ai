import { publishApprovedLiveToPublicTelegram } from './live-telegram-fanout.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}

export async function handleLiveAutoDeliveryAdmin(request,env={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const pointerRaw=await env.LIVE_KV.get('betpro:shadow:picks:latest');
  if(!pointerRaw)return json({ok:false,error:'LATEST_SHADOW_RECORD_NOT_FOUND'},404);
  let pointer;try{pointer=JSON.parse(pointerRaw);}catch{return json({ok:false,error:'LATEST_SHADOW_POINTER_INVALID'},500);}
  const key=text(pointer?.key);if(!key)return json({ok:false,error:'LATEST_SHADOW_KEY_REQUIRED'},500);
  const raw=await env.LIVE_KV.get(key);if(!raw)return json({ok:false,error:'SHADOW_RECORD_NOT_FOUND'},404);
  let record;try{record=JSON.parse(raw);}catch{return json({ok:false,error:'SHADOW_RECORD_INVALID'},500);}
  const publication=record?.publication&&typeof record.publication==='object'?record.publication:{};
  const delivery=await publishApprovedLiveToPublicTelegram(env,record,publication);
  if(!delivery.ok)return json({ok:false,error:'LIVE_AUTO_DELIVERY_BLOCKED',delivery},409);
  const now=new Date().toISOString();
  const updated={...record,state:'LIVE_AUTO_TELEGRAM_SENT',humanReviewRequired:false,humanReviewApproved:false,automaticLivePolicy:true,automaticLiveAuthorizedBy:'CEO',telegram:{...(record.telegram||{}),sent:true,sentAt:now,automaticLive:true,deliveries:delivery.results},externalEffectsExecuted:delivery.externalEffectsExecuted===true,auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'LIVE_AUTO_TELEGRAM_SENT',at:now,policy:'CEO_DIRECT_LIVE_TO_LIVE_AND_PREMIUM',results:delivery.results}]};
  await env.LIVE_KV.put(key,JSON.stringify(updated));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state}));
  return json({ok:true,record:updated,delivery,safety:{liveOnly:true,bet365Required:true,committeeRequired:true,prematchAutomatic:false,combinationsAutomatic:false}},200);
}

export default {handleLiveAutoDeliveryAdmin};
