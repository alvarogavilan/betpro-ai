const JSON_HEADERS={ 'content-type':'application/json; charset=utf-8','cache-control':'no-store' };
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function firstConfigured(env,names){for(const name of names){if(text(env?.[name]))return name;}return null;}

export function privateTelegramReadiness(env={}){
  const tokenSource=firstConfigured(env,['BETPRO_TELEGRAM_BOT_TOKEN','TELEGRAM_BOT_TOKEN']);
  const chatIdSource=firstConfigured(env,['BETPRO_TELEGRAM_PRIVATE_CHAT_ID','BETPRO_TELEGRAM_CHAT_ID','TELEGRAM_CHAT_ID']);
  const kvReady=Boolean(env?.LIVE_KV?.get&&env?.LIVE_KV?.put);
  const blockers=[];
  if(!tokenSource)blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');
  if(!chatIdSource)blockers.push('TELEGRAM_PRIVATE_CHAT_ID_REQUIRED');
  if(!kvReady)blockers.push('LIVE_KV_REQUIRED');
  return {ok:blockers.length===0,ready:blockers.length===0,tokenConfigured:Boolean(tokenSource),privateChatConfigured:Boolean(chatIdSource),kvReady,tokenSource,chatIdSource,blockers,safety:{privateOnly:true,humanReviewRequired:true,automaticApproval:false,publicTelegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false}};
}

export async function handlePrivateTelegramReadinessAdmin(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
  const result=privateTelegramReadiness(env);
  return json(result,result.ready?200:424);
}

export default {privateTelegramReadiness,handlePrivateTelegramReadinessAdmin};
