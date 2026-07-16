const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };

function text(value){ return String(value ?? '').trim(); }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status,headers:JSON_HEADERS }); }
function tokenFrom(request){
  const bearer=text(request.headers.get('authorization'));
  return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token'));
}
function sameText(left,right){
  const a=text(left),b=text(right);
  if(!a||!b||a.length!==b.length) return false;
  let mismatch=0;
  for(let index=0;index<a.length;index++) mismatch|=a.charCodeAt(index)^b.charCodeAt(index);
  return mismatch===0;
}
function compact(value,max=900){
  const normalized=text(value);
  return normalized.length<=max ? normalized : `${normalized.slice(0,max-1)}…`;
}
function safety(){
  return {
    destination:'CEO_PRIVATE_ONLY',
    publicTelegram:false,
    xAutomatic:false,
    betting:false,
    payments:false,
    humanReviewRequired:true
  };
}

function buildPickMessage(body={}){
  const proposal=body.proposal||body.pick||{};
  const candidate=proposal.candidate||proposal.opportunity||proposal;
  const risks=Array.isArray(proposal.risks)?proposal.risks:[];
  const lines=[
    '🚨 BETPRO AI · PICK PARA REVISIÓN',
    '',
    `⚽ ${text(candidate.homeTeam||candidate.home)} vs ${text(candidate.awayTeam||candidate.away)}`,
    `🎯 ${text(candidate.market)} · ${text(candidate.selection||candidate.pick)}`,
    `💰 Cuota Bet365: ${text(candidate.odds)||'N/D'}`,
    `🕒 Estado: ${text(proposal.status)||'PENDING_HUMAN_REVIEW'}`,
    '',
    `🧠 Tesis: ${compact(proposal.sportsThesis||proposal.sportingThesis||proposal.thesis,700)}`,
    risks.length?`⚠️ Riesgos: ${compact(risks.join(' · '),500)}`:'⚠️ Riesgos: sin riesgos adicionales documentados',
    '',
    '🔒 No se ha publicado ni apostado. Revisión humana obligatoria.'
  ];
  return lines.join('\n');
}

function buildMarketingMessage(body={}){
  const copy=text(body.xCopy||body.content||body.x);
  const hashtags=Array.isArray(body.hashtags)?body.hashtags.map(text).filter(Boolean).join(' '):text(body.hashtags);
  return [
    '📣 BETPRO AI · PUBLICAR AHORA EN X',
    '',
    body.recommendedAt?`🕒 Hora recomendada: ${text(body.recommendedAt)}`:null,
    '📋 COPIA Y PEGA:',
    '',
    copy,
    hashtags&&!copy.includes(hashtags)?hashtags:null,
    '',
    body.reason?`📈 Motivo: ${compact(body.reason,500)}`:null,
    body.video?.concept?`🎬 Vídeo: ${compact(body.video.concept,500)}`:null,
    '',
    '✅ Publicación manual. BetPro AI no publica automáticamente.'
  ].filter(Boolean).join('\n');
}

export async function handleCeoPrivateTelegramAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='POST') return json({ok:false,error:'method_not_allowed',safety:fixedSafety},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ok:false,error:'unauthorized',safety:fixedSafety},401);
  if(!text(env.TELEGRAM_BOT_TOKEN)) return json({ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED',safety:fixedSafety},424);
  if(!text(env.TELEGRAM_CHAT_ID)) return json({ok:false,error:'TELEGRAM_CHAT_ID_REQUIRED',safety:fixedSafety},424);

  let body={};
  try{ body=await request.json(); }catch(_){ return json({ok:false,error:'invalid_json',safety:fixedSafety},400); }
  const type=text(body.type||'MARKETING').toUpperCase();
  if(!['PICK','MARKETING','OPERATIONS'].includes(type)) return json({ok:false,error:'unsupported_message_type',safety:fixedSafety},422);

  let message='';
  if(type==='PICK'){
    const proposal=body.proposal||body.pick||{};
    const candidate=proposal.candidate||proposal.opportunity||proposal;
    if(text(proposal.status||'PENDING_HUMAN_REVIEW').toUpperCase()!=='PENDING_HUMAN_REVIEW') {
      return json({ok:false,error:'PENDING_HUMAN_REVIEW_REQUIRED',safety:fixedSafety},409);
    }
    if(!text(candidate.homeTeam||candidate.home)||!text(candidate.awayTeam||candidate.away)||!text(candidate.market)||!text(candidate.selection||candidate.pick)) {
      return json({ok:false,error:'COMPLETE_PICK_REQUIRED',safety:fixedSafety},422);
    }
    message=buildPickMessage(body);
  }else if(type==='MARKETING'){
    if(!text(body.xCopy||body.content||body.x)) return json({ok:false,error:'X_COPY_REQUIRED',safety:fixedSafety},422);
    message=buildMarketingMessage(body);
  }else{
    message=`🧭 BETPRO AI · INFORME OPERATIVO\n\n${compact(body.message||body.content,3000)}`;
  }

  if(message.length>4096) return json({ok:false,error:'TELEGRAM_MESSAGE_TOO_LONG',safety:fixedSafety},422);
  const response=await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:message,disable_web_page_preview:true})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok!==true){
    return json({ok:false,error:'TELEGRAM_PRIVATE_SEND_FAILED',detail:text(result.description)||`http_${response.status}`,safety:fixedSafety},424);
  }
  return json({ok:true,type,messageId:result.result?.message_id??null,safety:fixedSafety},200);
}

export default { handleCeoPrivateTelegramAdmin };
