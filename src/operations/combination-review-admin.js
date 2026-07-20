const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
async function telegramCall(fetchImpl,token,chatId,message){const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});let body={};try{body=await response.json();}catch{}return response.ok&&body?.ok!==false?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,error:text(body?.description)||'TELEGRAM_SEND_FAILED',status:response.status};}
function escapeHtml(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function messageFor(combination,title){const legs=Array.isArray(combination?.legs)?combination.legs:[];return [title,'',`🎫 <b>${escapeHtml(combination.combinationId)}</b>`,`📈 <b>Cuota combinada Bet365:</b> ${escapeHtml(combination.combinedOdds)}`,'',...legs.flatMap((leg,index)=>[`<b>${index+1}. ${escapeHtml(leg.homeTeam)} vs ${escapeHtml(leg.awayTeam)}</b>`,`🎯 ${escapeHtml(leg.market)} · ${escapeHtml(leg.selection)} @ ${escapeHtml(leg.odds)}`,`🧠 ${escapeHtml(leg.sportsThesis)}`,'']),`✅ ${legs.length} patas verificadas en Bet365`,`🏛 Comité aprobado en todas las patas`,'👤 Revisión humana obligatoria antes de publicar','⚠️ Juego responsable. Ningún pronóstico garantiza beneficio.'].join('\n');}
async function latestCombination(env,combinationId){let id=text(combinationId),key='';if(!id){const pointerRaw=await env.LIVE_KV.get('betpro:shadow:combinations:latest');if(!pointerRaw)return null;let pointer;try{pointer=JSON.parse(pointerRaw);}catch{return null;}id=text(pointer?.combinationId);key=text(pointer?.key);}if(!key)key=`betpro:shadow:combinations:${id}`;const raw=await env.LIVE_KV.get(key);if(!raw)return null;try{return {key,combination:JSON.parse(raw)};}catch{return null;}}
async function persist(env,key,combination){await env.LIVE_KV.put(key,JSON.stringify(combination));await env.LIVE_KV.put('betpro:shadow:combinations:latest',JSON.stringify({key,combinationId:combination.combinationId,createdAt:combination.createdAt,state:combination.state}));}

export async function handleCombinationReviewAdmin(request,env={},options={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const body=await readJson(request)||{},action=text(body.action).toLowerCase();
  if(!['request','approve','reject','deliver'].includes(action))return json({ok:false,error:'COMBINATION_REVIEW_ACTION_REQUIRED'},400);
  const latest=await latestCombination(env,body.combinationId);
  if(!latest)return json({ok:false,error:'COMBINATION_NOT_FOUND'},404);
  const combination=latest.combination,now=new Date(body.at||Date.now()).toISOString();
  if(action==='request'){
    if(combination.state!=='COMBINATION_PENDING_HUMAN_REVIEW')return json({ok:false,error:'COMBINATION_NOT_PENDING_HUMAN_REVIEW'},409);
    if(combination?.review?.requested===true)return json({ok:true,idempotent:true,combination});
    const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),chatId=text(env.BETPRO_ALERT_CHAT_ID||env.TELEGRAM_CHAT_ID);
    if(!token||!chatId)return json({ok:false,error:'PRIVATE_TELEGRAM_NOT_CONFIGURED'},424);
    const sent=await telegramCall(options.fetchImpl||fetch,token,chatId,messageFor(combination,'🔔 <b>BETPRO AI — COMBINADA PARA REVISIÓN</b>'));
    if(!sent.ok)return json({ok:false,error:'PRIVATE_TELEGRAM_SEND_FAILED',detail:sent.error},424);
    const updated={...combination,review:{requested:true,requestedAt:now,messageId:sent.messageId},auditTrail:[...(combination.auditTrail||[]),{event:'COMBINATION_REVIEW_REQUESTED',at:now,messageId:sent.messageId}]};
    await persist(env,latest.key,updated);return json({ok:true,combination:updated});
  }
  if(action==='approve'||action==='reject'){
    if(combination?.humanReviewDecision)return json({ok:true,idempotent:true,combination});
    if(combination.state!=='COMBINATION_PENDING_HUMAN_REVIEW')return json({ok:false,error:'COMBINATION_NOT_PENDING_HUMAN_REVIEW'},409);
    const approved=action==='approve',decision={decision:approved?'APPROVE':'REJECT',reviewer:text(body.reviewer)||'Alvaro',reason:text(body.reason),decidedAt:now};
    const updated={...combination,state:approved?'COMBINATION_APPROVED':'COMBINATION_REJECTED',humanReviewRequired:false,humanReviewApproved:approved,humanReviewDecision:decision,auditTrail:[...(combination.auditTrail||[]),{event:approved?'COMBINATION_APPROVED':'COMBINATION_REJECTED',at:now,reviewer:decision.reviewer,reason:decision.reason}]};
    await env.LIVE_KV.put(`betpro:shadow:combination-decisions:${combination.combinationId}`,JSON.stringify(decision));await persist(env,latest.key,updated);return json({ok:true,combination:updated});
  }
  if(combination?.delivery?.sent===true)return json({ok:true,idempotent:true,combination});
  if(combination.state!=='COMBINATION_APPROVED'||combination.humanReviewApproved!==true||combination?.humanReviewDecision?.decision!=='APPROVE')return json({ok:false,error:'IMMUTABLE_HUMAN_APPROVAL_REQUIRED'},409);
  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),chatId=text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID);
  if(!token||!chatId)return json({ok:false,error:'PREMIUM_TELEGRAM_NOT_CONFIGURED'},424);
  const sent=await telegramCall(options.fetchImpl||fetch,token,chatId,messageFor(combination,'🎫 <b>BETPRO AI — COMBINADA APROBADA</b>'));
  if(!sent.ok)return json({ok:false,error:'PREMIUM_TELEGRAM_SEND_FAILED',detail:sent.error},424);
  const updated={...combination,state:'COMBINATION_APPROVED_TELEGRAM_SENT',delivery:{sent:true,sentAt:now,messageId:sent.messageId,chatId},externalEffectsExecuted:true,auditTrail:[...(combination.auditTrail||[]),{event:'COMBINATION_DELIVERED',at:now,messageId:sent.messageId,channel:'premium'}]};
  await persist(env,latest.key,updated);return json({ok:true,combination:updated,safety:{humanApprovalReused:true,automaticApproval:false,betting:false,payments:false}});
}

export default {handleCombinationReviewAdmin};