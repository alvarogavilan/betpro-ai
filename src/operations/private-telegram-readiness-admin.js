import {privateReviewTelegramCredentials} from './private-review-telegram-sender.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let index=0;index<a.length;index+=1)mismatch|=a.charCodeAt(index)^b.charCodeAt(index);return mismatch===0;}
export function privateTelegramReadiness(env={}){
  const credentials=privateReviewTelegramCredentials(env),kvReady=Boolean(env?.LIVE_KV?.get&&env?.LIVE_KV?.put),blockers=[];
  if(!credentials.token)blockers.push('PRIVATE_TELEGRAM_BOT_TOKEN_REQUIRED');
  if(!credentials.chatId)blockers.push('PRIVATE_TELEGRAM_CHAT_ID_REQUIRED');
  if(credentials.token&&credentials.chatId&&credentials.privateDestination!==true)blockers.push('PRIVATE_REVIEW_DESTINATION_REQUIRED');
  if(!kvReady)blockers.push('LIVE_KV_REQUIRED');
  return{ok:blockers.length===0,ready:blockers.length===0,tokenConfigured:Boolean(credentials.token),privateChatConfigured:Boolean(credentials.chatId),privateDestination:credentials.privateDestination===true,kvReady,tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,blockers,safety:{privateOnly:true,humanReviewRequired:true,automaticApproval:false,publicTelegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false}};
}
export async function handlePrivateTelegramReadinessAdmin(request,env={}){if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);const result=privateTelegramReadiness(env);return json(result,result.ready?200:424);}
export default{privateTelegramReadiness,handlePrivateTelegramReadinessAdmin};
