const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
async function telegramApi(fetchImpl,token,method,payload){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return response.ok&&body?.ok!==false?{ok:true,body}:{ok:false,error:text(body?.description)||'TELEGRAM_CALL_FAILED',status:response.status,body};}
async function hmac(secret,value){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value));return [...new Uint8Array(signed)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,12);}
function escapeHtml(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function normalizeDestinations(value){const source=value===undefined||value===null?['free','premium']:(Array.isArray(value)?value:[value]),values=source.flatMap(item=>text(item).toLowerCase().split(',')).map(item=>item.trim()).filter(Boolean);if(values.includes('both')||values.includes('all'))return ['free','premium'];return [...new Set(values.filter(item=>item==='free'||item==='premium'))];}
function destinationsForAction(action){if(action==='f')return ['free'];if(action==='p')return ['premium'];return ['free','premium'];}
function destinationLabel(destinations){const free=destinations.includes('free'),premium=destinations.includes('premium');return free&&premium?'Gratis y Premium':free?'Gratis':'Premium';}
function signaturePrefix(action){return action==='r'?'cr':action==='f'?'cf':action==='p'?'cp':'ca';}
function messageFor(combination,title){const legs=Array.isArray(combination?.legs)?combination.legs:[];return [title,'',`🎫 <b>${escapeHtml(combination.combinationId)}</b>`,`📈 <b>Cuota combinada Bet365:</b> ${escapeHtml(combination.combinedOdds)}`,'',...legs.flatMap((leg,index)=>[`<b>${index+1}. ${escapeHtml(leg.homeTeam)} vs ${escapeHtml(leg.awayTeam)}</b>`,`🎯 ${escapeHtml(leg.market)} · ${escapeHtml(leg.selection)} @ ${escapeHtml(leg.odds)}`,`🧠 ${escapeHtml(leg.sportsThesis)}`,'']),`✅ ${legs.length} patas verificadas en Bet365`,`🏛 Comité aprobado en todas las patas`,'👤 Aprobación humana registrada','⚠️ Juego responsable. Ningún pronóstico garantiza beneficio.'].join('\n');}
async function latestCombination(env,combinationId){let id=text(combinationId),key='';if(!id){const pointerRaw=await env.LIVE_KV.get('betpro:shadow:combinations:latest');if(!pointerRaw)return null;let pointer;try{pointer=JSON.parse(pointerRaw);}catch{return null;}id=text(pointer?.combinationId);key=text(pointer?.key);}if(!key)key=`betpro:shadow:combinations:${id}`;const raw=await env.LIVE_KV.get(key);if(!raw)return null;try{return {key,combination:JSON.parse(raw)};}catch{return null;}}
async function persist(env,key,combination){await env.LIVE_KV.put(key,JSON.stringify(combination));await env.LIVE_KV.put('betpro:shadow:combinations:latest',JSON.stringify({key,combinationId:combination.combinationId,createdAt:combination.createdAt,state:combination.state}));}
async function applyDecision(env,latest,action,details={}){const combination=latest.combination;if(combination?.humanReviewDecision)return {ok:true,idempotent:true,combination};if(combination.state!=='COMBINATION_PENDING_HUMAN_REVIEW')return {ok:false,error:'COMBINATION_NOT_PENDING_HUMAN_REVIEW'};const now=new Date(details.at||Date.now()).toISOString(),approved=action==='approve',destinations=approved?normalizeDestinations(details.destinations):[],decision={decision:approved?'APPROVE':'REJECT',reviewer:text(details.reviewer)||'Alvaro',reason:text(details.reason),destinations,decidedAt:now};const updated={...combination,state:approved?'COMBINATION_APPROVED':'COMBINATION_REJECTED',humanReviewRequired:false,humanReviewApproved:approved,humanReviewDecision:decision,auditTrail:[...(combination.auditTrail||[]),{event:approved?'COMBINATION_APPROVED':'COMBINATION_REJECTED',at:now,reviewer:decision.reviewer,reason:decision.reason,destinations}]};await env.LIVE_KV.put(`betpro:shadow:combination-decisions:${combination.combinationId}`,JSON.stringify(decision));await persist(env,latest.key,updated);return {ok:true,combination:updated};}
async function deliverApprovedCombination(env,latest,options={}){
  const combination=latest.combination;
  if(combination?.delivery?.sent===true)return {ok:true,idempotent:true,combination};
  if(combination.state!=='COMBINATION_APPROVED'||combination.humanReviewApproved!==true||combination?.humanReviewDecision?.decision!=='APPROVE')return {ok:false,error:'IMMUTABLE_HUMAN_APPROVAL_REQUIRED',combination};
  const destinations=normalizeDestinations(options.destinations??combination.humanReviewDecision.destinations),token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),chatIds={free:text(env.BETPRO_TELEGRAM_FREE_CHAT_ID),premium:text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)};
  const blockers=[];if(!token)blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');if(!destinations.length)blockers.push('TELEGRAM_DESTINATION_REQUIRED');if(destinations.includes('free')&&!chatIds.free)blockers.push('FREE_TELEGRAM_CHAT_REQUIRED');if(destinations.includes('premium')&&!chatIds.premium)blockers.push('PREMIUM_TELEGRAM_CHAT_REQUIRED');if(blockers.length)return {ok:false,error:'PUBLIC_TELEGRAM_NOT_CONFIGURED',blockers,combination};
  const fetchImpl=options.fetchImpl||fetch,targets=destinations.map(channel=>[channel,chatIds[channel]]),results=[],now=new Date(options.at||Date.now()).toISOString(),message=messageFor(combination,'🎫 <b>BETPRO AI — COMBINADA APROBADA</b>');
  for(const [channel,chatId] of targets){
    const reservationKey=`betpro:telegram:combination-published:${channel}:${combination.combinationId}`,existing=await env.LIVE_KV.get(reservationKey);
    if(existing){results.push({channel,chatId,ok:true,duplicate:true,idempotent:true});continue;}
    const sent=await telegramApi(fetchImpl,token,'sendMessage',{chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true}),messageId=sent.body?.result?.message_id??null;
    results.push({channel,chatId,ok:sent.ok,messageId,error:sent.error||null,duplicate:false});
    if(sent.ok)await env.LIVE_KV.put(reservationKey,JSON.stringify({combinationId:combination.combinationId,channel,chatId,messageId,publishedAt:now}),{expirationTtl:604800});
  }
  const sent=results.length===targets.length&&results.every(item=>item.ok===true),updated={...combination,state:sent?'COMBINATION_APPROVED_TELEGRAM_SENT':'COMBINATION_APPROVED',delivery:{sent,sentAt:sent?now:null,destinations,results},externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate),auditTrail:[...(combination.auditTrail||[]),{event:sent?'COMBINATION_DELIVERED':'COMBINATION_DELIVERY_INCOMPLETE',at:now,destinations,channels:results}]};
  await persist(env,latest.key,updated);
  return sent?{ok:true,combination:updated}:{ok:false,error:'COMBINATION_TELEGRAM_DELIVERY_INCOMPLETE',combination:updated,results};
}

export async function handleCombinationReviewAdmin(request,env={},options={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const body=await readJson(request)||{},action=text(body.action).toLowerCase();
  if(!['request','approve','reject','deliver'].includes(action))return json({ok:false,error:'COMBINATION_REVIEW_ACTION_REQUIRED'},400);
  const latest=await latestCombination(env,body.combinationId);if(!latest)return json({ok:false,error:'COMBINATION_NOT_FOUND'},404);
  const combination=latest.combination,now=new Date(body.at||Date.now()).toISOString();
  if(action==='request'){
    if(combination.state!=='COMBINATION_PENDING_HUMAN_REVIEW')return json({ok:false,error:'COMBINATION_NOT_PENDING_HUMAN_REVIEW'},409);
    if(combination?.review?.requested===true)return json({ok:true,idempotent:true,combination});
    const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),chatId=text(env.BETPRO_ALERT_CHAT_ID||env.TELEGRAM_CHAT_ID);if(!token||!chatId)return json({ok:false,error:'PRIVATE_TELEGRAM_NOT_CONFIGURED'},424);
    const id=text(combination.combinationId),approveSig=await hmac(text(env.BETPRO_ADMIN_TOKEN),`ca:${id}`),freeSig=await hmac(text(env.BETPRO_ADMIN_TOKEN),`cf:${id}`),premiumSig=await hmac(text(env.BETPRO_ADMIN_TOKEN),`cp:${id}`),rejectSig=await hmac(text(env.BETPRO_ADMIN_TOKEN),`cr:${id}`),fetchImpl=options.fetchImpl||fetch,base=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;
    await telegramApi(fetchImpl,token,'setWebhook',{url:`${base}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']});
    const sent=await telegramApi(fetchImpl,token,'sendMessage',{chat_id:chatId,text:messageFor(combination,'🔔 <b>BETPRO AI — COMBINADA PARA REVISIÓN</b>'),parse_mode:'HTML',disable_web_page_preview:true,reply_markup:{inline_keyboard:[[{text:'📣 Enviar a Gratis',callback_data:`combo:f:${id}:${freeSig}`},{text:'⭐ Enviar a Premium',callback_data:`combo:p:${id}:${premiumSig}`}],[{text:'📣⭐ Enviar a ambos',callback_data:`combo:a:${id}:${approveSig}`},{text:'❌ Rechazar',callback_data:`combo:r:${id}:${rejectSig}`}]]}});
    if(!sent.ok)return json({ok:false,error:'PRIVATE_TELEGRAM_SEND_FAILED',detail:sent.error},424);
    const messageId=sent.body?.result?.message_id??null,updated={...combination,review:{requested:true,requestedAt:now,messageId,chatId},auditTrail:[...(combination.auditTrail||[]),{event:'COMBINATION_REVIEW_REQUESTED',at:now,messageId}]};await persist(env,latest.key,updated);return json({ok:true,combination:updated});
  }
  if(action==='approve'||action==='reject'){const result=await applyDecision(env,latest,action,{...body,destinations:normalizeDestinations(body.destinations??body.destination)});return json(result,result.ok?200:409);}
  const delivery=await deliverApprovedCombination(env,latest,{fetchImpl:options.fetchImpl,at:body.at,destinations:body.destinations??body.destination});return json(delivery,delivery.ok?200:delivery.error==='IMMUTABLE_HUMAN_APPROVAL_REQUIRED'?409:424);
}

export async function handleCombinationTelegramReviewWebhook(request,env={},options={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  const update=await readJson(request),callback=update?.callback_query,data=text(callback?.data);if(!callback||!data.startsWith('combo:'))return json({ok:true,ignored:true});
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),chatId=text(env.BETPRO_ALERT_CHAT_ID||env.TELEGRAM_CHAT_ID);if(!token||text(callback?.message?.chat?.id)!==chatId)return json({ok:true,ignored:true});
  const [,action,id,sig]=data.split(':');if(!['a','f','p','r'].includes(action))return json({ok:true,ignored:true});
  const expected=await hmac(text(env.BETPRO_ADMIN_TOKEN),`${signaturePrefix(action)}:${id}`);if(!sameText(sig,expected))return json({ok:true,ignored:true});
  const latest=await latestCombination(env,id);if(!latest)return json({ok:true,ignored:true});
  const destinations=destinationsForAction(action),result=await applyDecision(env,latest,action==='r'?'reject':'approve',{reviewer:'Alvaro',reason:action==='r'?'REJECTED_FROM_TELEGRAM':'APPROVED_FROM_TELEGRAM',destinations}),fetchImpl=options.fetchImpl||fetch;
  if(!result.ok){await telegramApi(fetchImpl,token,'answerCallbackQuery',{callback_query_id:callback.id,text:'La combinada ya no está disponible.'});return json({ok:true,blocked:true,error:result.error});}
  if(action!=='r'){
    const delivery=await deliverApprovedCombination(env,{...latest,combination:result.combination},{fetchImpl,destinations});if(!delivery.ok){await telegramApi(fetchImpl,token,'answerCallbackQuery',{callback_query_id:callback.id,text:`Aprobada, pero el envío a ${destinationLabel(destinations)} quedó incompleto.`});return json({ok:false,error:delivery.error,delivery},424);}
  }
  await telegramApi(fetchImpl,token,'answerCallbackQuery',{callback_query_id:callback.id,text:action==='r'?'Combinada rechazada.':`Combinada aprobada y enviada a ${destinationLabel(destinations)}.`});
  await telegramApi(fetchImpl,token,'editMessageReplyMarkup',{chat_id:chatId,message_id:callback?.message?.message_id,reply_markup:{inline_keyboard:[]}});
  return json({ok:true,state:action==='r'?result.combination.state:'COMBINATION_APPROVED_TELEGRAM_SENT'});
}

export default {handleCombinationReviewAdmin,handleCombinationTelegramReviewWebhook};