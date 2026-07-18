const JSON_HEADERS={ 'content-type':'application/json; charset=utf-8','cache-control':'no-store' };
function text(value){ return String(value??'').trim(); }
function json(body,status=200){ return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS}); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length)return false; let mismatch=0; for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function html(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function safety(externalEffectsExecuted=false){ return {humanReviewRequired:true,automaticApproval:false,telegramPrivateOnly:true,x:false,betting:false,payments:false,externalEffectsExecuted}; }
async function readJson(request){ try{ const body=await request.json(); return body&&typeof body==='object'&&!Array.isArray(body)?body:null; }catch{return null;} }
async function latestRecord(env){
  if(!env?.LIVE_KV?.get)return null; const pointerRaw=await env.LIVE_KV.get('betpro:shadow:picks:latest'); if(!pointerRaw)return null;
  let pointer=null; try{pointer=JSON.parse(pointerRaw);}catch{return null;} const key=text(pointer?.key); if(!key)return null;
  const raw=await env.LIVE_KV.get(key); if(!raw)return null; try{return {key,record:JSON.parse(raw)};}catch{return null;}
}
function publicationFrom(record,body={}){
  const stored=record?.publication&&typeof record.publication==='object'?record.publication:{};
  return {...stored,homeTeam:text(stored.homeTeam||body.homeTeam),awayTeam:text(stored.awayTeam||body.awayTeam),competition:text(stored.competition||body.competition),market:text(record?.market||stored.market||body.market),selection:text(record?.selection||stored.selection||body.selection),odds:number(record?.odds??stored.odds??body.odds),bookmaker:text(stored.bookmaker||body.bookmaker||'Bet365'),sportsThesis:text(stored.sportsThesis||body.sportsThesis),bet365Verified:stored.bet365Verified===true||body.bet365Verified===true,committeeApproved:stored.committeeApproved===true||body.committeeApproved===true};
}
function appendAudit(record,event,at,details={}){ const previous=Array.isArray(record?.auditTrail)?record.auditTrail:[]; return [...previous,{event,at,...details}]; }
async function persist(env,latest,updated){ await env.LIVE_KV.put(latest.key,JSON.stringify(updated)); await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key:latest.key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state})); }
function validate(record,pub,body){
  const blockers=[]; if(body?.approved!==true)blockers.push('EXPLICIT_HUMAN_APPROVAL_REQUIRED'); if(text(record?.state)!=='SHADOW_PENDING_HUMAN_REVIEW')blockers.push('RECORD_NOT_PENDING_HUMAN_REVIEW');
  if(record?.humanReviewRequired!==true)blockers.push('HUMAN_REVIEW_REQUIRED'); if(!pub.homeTeam||!pub.awayTeam)blockers.push('TEAMS_REQUIRED'); if(!pub.market||!pub.selection)blockers.push('MARKET_SELECTION_REQUIRED');
  if(pub.odds===null||pub.odds<=1)blockers.push('VALID_ODDS_REQUIRED'); if(pub.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED'); if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED'); return blockers;
}
function compact(value,max=650){
  if(value===null||value===undefined||value==='')return ''; if(Array.isArray(value))return value.map(v=>typeof v==='object'?JSON.stringify(v):text(v)).filter(Boolean).join(' · ').slice(0,max);
  if(typeof value==='object')return JSON.stringify(value).slice(0,max); return text(value).slice(0,max);
}
function detail(label,value){ const rendered=compact(value); return rendered?`<b>${label}:</b> ${html(rendered)}`:null; }
export function buildDetailedPrivatePickMessage(record,pub){
  const committee=pub.committee&&typeof pub.committee==='object'?pub.committee:{}; const evidence=pub.evidence&&typeof pub.evidence==='object'?pub.evidence:{};
  return [
    '🎯 <b>BETPRO AI — VEREDICTO PROFESIONAL APROBADO</b>','',`⚽ <b>${html(pub.homeTeam)} vs ${html(pub.awayTeam)}</b>`,pub.competition?`🏆 ${html(pub.competition)}`:null,
    detail('Inicio',pub.kickoff),detail('Minuto',pub.minute),detail('Marcador',pub.score),'','<b>APUESTA</b>',detail('Mercado',pub.market),detail('Selección',pub.selection),detail(`Cuota ${pub.bookmaker}`,pub.odds),
    detail('Mejor cuota observada',pub.bestAvailableOdds?`${pub.bestAvailableOdds}${pub.bestAvailableBookmaker?` (${pub.bestAvailableBookmaker})`:''}`:''),detail('Confianza',pub.confidence!==null&&pub.confidence!==undefined?`${pub.confidence}%`:''),detail('Riesgo',pub.riskLevel),'',
    '<b>VEREDICTO DEL COMITÉ</b>',detail('Decisión',pub.verdict||committee.verdict||'APROBADO'),detail('Resumen',committee.summary),detail('Votos',committee.votes),detail('Vetos',committee.vetoes?.length?committee.vetoes:'Ninguno'),'',
    '<b>TESIS DEPORTIVA</b>',detail('Tesis',pub.sportsThesis),detail('Fortalezas',pub.strengths),detail('Riesgos detectados',pub.risks),'',
    '<b>EVIDENCIA</b>',detail('Histórica',evidence.historical),detail('Deportiva',evidence.sporting),detail('Mercado',evidence.market),detail('Fuentes',pub.dataSources),'',
    `✅ Bet365 verificada: <b>${pub.bet365Verified?'SÍ':'NO'}</b>`,`✅ Comité aprobado: <b>${pub.committeeApproved?'SÍ':'NO'}</b>`,`🕒 Observado: ${html(record.observedAt)}`,
    `🔐 Registro inmutable: <code>${html(record.recordId)}</code>`,'👤 Revisión humana obligatoria completada','⚠️ Juego responsable. No existe beneficio garantizado.'
  ].filter(Boolean).join('\n');
}
function telegramCredentials(env={}){
  const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID);
  const canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID);
  if(alertToken&&alertChatId)return {token:alertToken,chatId:alertChatId,tokenSource:text('BETPRO_ALERT_BOT_TOKEN'),chatIdSource:'BETPRO_ALERT_CHAT_ID'};
  if(canonicalToken&&canonicalChatId)return {token:canonicalToken,chatId:canonicalChatId,tokenSource:text('TELEGRAM_BOT_TOKEN'),chatIdSource:'TELEGRAM_CHAT_ID'};
  return {
    token:alertToken||canonicalToken,
    chatId:alertChatId||canonicalChatId,
    tokenSource:alertToken?'BETPRO_ALERT_BOT_TOKEN':canonicalToken?'TELEGRAM_BOT_TOKEN':null,
    chatIdSource:alertChatId?'BETPRO_ALERT_CHAT_ID':canonicalChatId?'TELEGRAM_CHAT_ID':null
  };
}
async function sendPrivateTelegram(env,message){
  const credentials=telegramCredentials(env),token=credentials.token,chatId=credentials.chatId; if(!token)return {ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'}; if(!chatId)return {ok:false,error:'TELEGRAM_CHAT_ID_REQUIRED'};
  const response=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let payload=null; try{payload=await response.json();}catch{} if(!response.ok||payload?.ok!==true)return {ok:false,error:'TELEGRAM_SEND_FAILED',httpStatus:response.status,detail:text(payload?.description),credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource}};
  return {ok:true,messageId:payload?.result?.message_id??null,chatId:String(payload?.result?.chat?.id??chatId),credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource}};
}
function settlementFrom(record,body){
  const closingOdds=number(body?.closingOdds),capturedOdds=number(record?.odds??record?.publication?.odds),outcome=text(body?.outcome).toUpperCase(),blockers=[];
  if(!['WON','LOST','VOID'].includes(outcome))blockers.push('VALID_OUTCOME_REQUIRED'); if(closingOdds===null||closingOdds<=1)blockers.push('VALID_CLOSING_ODDS_REQUIRED'); if(capturedOdds===null||capturedOdds<=1)blockers.push('VALID_CAPTURED_ODDS_REQUIRED');
  if(record?.settlement?.settled===true)blockers.push('PICK_ALREADY_SETTLED'); if(!['HUMAN_APPROVED_TELEGRAM_SENT','HUMAN_APPROVED'].includes(text(record?.state)))blockers.push('APPROVED_PICK_REQUIRED');
  const clv=blockers.length?null:Number(((capturedOdds/closingOdds)-1).toFixed(6)); return {blockers,outcome,closingOdds,capturedOdds,clv};
}
function readiness(env){ const credentials=telegramCredentials(env); return {botToken:Boolean(credentials.token),privateChatId:Boolean(credentials.chatId),tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,ready:Boolean(credentials.token&&credentials.chatId)}; }
export async function handlePrivateTelegramPickAdmin(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety:safety()},401); if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED',safety:safety()},424);
  const url=new URL(request.url),latest=await latestRecord(env); if(!latest)return json({ok:false,error:'NO_SHADOW_PICK_AVAILABLE',safety:safety()},404); const previewPub=publicationFrom(latest.record,{});
  if(request.method==='GET'&&url.pathname==='/api/admin/picks/review/latest')return json({ok:true,record:latest.record,safety:safety()});
  if(request.method==='GET'&&url.pathname==='/api/admin/picks/review/preview')return json({ok:true,recordId:latest.record.recordId,telegramHtml:buildDetailedPrivatePickMessage(latest.record,previewPub),telegramReadiness:readiness(env),safety:safety()});
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety:safety()},405); const body=await readJson(request); if(!body)return json({ok:false,error:'invalid_json',safety:safety()},400);
  const requestedId=text(body.recordId); if(requestedId&&requestedId!==text(latest.record?.recordId))return json({ok:false,error:'RECORD_ID_MISMATCH',safety:safety()},409); const now=new Date().toISOString();
  if(url.pathname==='/api/admin/picks/review/reject'){
    if(text(latest.record?.state)!=='SHADOW_PENDING_HUMAN_REVIEW')return json({ok:false,error:'RECORD_NOT_PENDING_HUMAN_REVIEW',record:latest.record,safety:safety()},409); const reason=text(body.reason); if(!reason)return json({ok:false,error:'REJECTION_REASON_REQUIRED',safety:safety()},400);
    const updated={...latest.record,state:'HUMAN_REJECTED',humanReviewApproved:false,humanReviewRejectedAt:now,humanReviewRejectionReason:reason,auditTrail:appendAudit(latest.record,'HUMAN_REJECTED',now,{reason})}; await persist(env,latest,updated); return json({ok:true,state:updated.state,recordId:updated.recordId,safety:safety()});
  }
  if(url.pathname==='/api/admin/picks/settle'){
    const settlement=settlementFrom(latest.record,body); if(settlement.blockers.length)return json({ok:false,error:'PICK_NOT_SETTLEABLE',blockers:settlement.blockers,record:latest.record,safety:safety(latest.record?.externalEffectsExecuted===true)},409);
    const settled={settled:true,settledAt:now,outcome:settlement.outcome,closingOdds:settlement.closingOdds,capturedOdds:settlement.capturedOdds,clv:settlement.clv,source:text(body.source)||'MANUAL_VERIFIED',note:text(body.note)};
    const updated={...latest.record,state:'SETTLED',closingOdds:settlement.closingOdds,outcome:settlement.outcome,clv:settlement.clv,settlement:settled,auditTrail:appendAudit(latest.record,'PICK_SETTLED',now,{outcome:settlement.outcome,closingOdds:settlement.closingOdds,clv:settlement.clv})}; await persist(env,latest,updated); return json({ok:true,state:updated.state,recordId:updated.recordId,settlement:updated.settlement,safety:safety(updated.externalEffectsExecuted===true)});
  }
  if(url.pathname!=='/api/admin/picks/review-and-send')return json({ok:false,error:'method_not_allowed',safety:safety()},405); if(latest.record?.telegram?.sent===true)return json({ok:true,idempotent:true,record:latest.record,safety:safety(true)});
  const pub=publicationFrom(latest.record,body),blockers=validate(latest.record,pub,body); if(blockers.length)return json({ok:false,error:'PICK_NOT_SENDABLE',blockers,record:latest.record,safety:safety()},409);
  const telegram=await sendPrivateTelegram(env,buildDetailedPrivatePickMessage(latest.record,pub)); if(!telegram.ok)return json({ok:false,...telegram,recordId:latest.record.recordId,safety:safety()},424);
  const updated={...latest.record,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewApproved:true,humanReviewApprovedAt:now,publication:pub,telegram:{sent:true,sentAt:now,messageId:telegram.messageId,chatId:telegram.chatId,credentialSources:telegram.credentialSources},externalEffectsExecuted:true,auditTrail:appendAudit(latest.record,'HUMAN_APPROVED_TELEGRAM_SENT',now,{messageId:telegram.messageId,chatId:telegram.chatId})}; await persist(env,latest,updated);
  return json({ok:true,state:updated.state,recordId:updated.recordId,telegram:updated.telegram,safety:safety(true)});
}
export default {handlePrivateTelegramPickAdmin,buildDetailedPrivatePickMessage};
