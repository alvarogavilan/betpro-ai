function text(value){ return String(value??'').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function html(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function compact(value,max){ const normalized=text(value).replace(/\s+/g,' '); return normalized.length<=max?normalized:`${normalized.slice(0,Math.max(0,max-1)).trimEnd()}…`; }

const MARKET_LABELS={match_winner:'Resultado final',h2h:'Resultado final',draw_no_bet:'Empate no válido',double_chance:'Doble oportunidad',asian_handicap:'Hándicap asiático',spreads:'Hándicap',totals:'Total de goles',over_under:'Total de goles',btts:'Ambos equipos marcan',both_teams_to_score:'Ambos equipos marcan',team_totals:'Goles del equipo',corners:'Córners',cards:'Tarjetas',shots:'Tiros',player_props:'Rendimiento de jugador'};
const SELECTION_LABELS={home:'Victoria local',away:'Victoria visitante',draw:'Empate',yes:'Sí',no:'No',over:'Más de la línea',under:'Menos de la línea'};
const SUPPORTED_CHANNELS=new Set(['private_review','telegram_free','telegram_premium','x','web','push']);
const PUBLIC_CHANNELS=new Set(['telegram_free','telegram_premium','x','web','push']);

export function normalizeCanonicalPick(input={}){
  const evidence=input.evidence&&typeof input.evidence==='object'?input.evidence:{};
  return {
    recordId:text(input.recordId),homeTeam:text(input.homeTeam),awayTeam:text(input.awayTeam),competition:text(input.competition),
    live:input.live===true,status:text(input.status),minute:number(input.minute),score:text(input.score),
    market:text(input.market),selection:text(input.selection),line:text(input.line),odds:number(input.odds),
    bookmaker:text(input.bookmaker||'Bet365'),confidence:number(input.confidence),riskLevel:text(input.riskLevel),
    sportsThesis:text(input.sportsThesis),entryCondition:text(input.entryCondition),invalidationCondition:text(input.invalidationCondition),
    risks:Array.isArray(input.risks)?input.risks.map(text).filter(Boolean):[],
    evidence:{historical:evidence.historical??null,sporting:evidence.sporting??null,market:evidence.market??null,liveStatistics:evidence.liveStatistics??null},
    bet365Verified:input.bet365Verified===true,committeeApproved:input.committeeApproved===true,humanReviewApproved:input.humanReviewApproved===true,
    observedAt:text(input.observedAt),responsibleGambling:text(input.responsibleGambling||'Juego responsable. Ningún pronóstico garantiza beneficio.')
  };
}

export function validateCanonicalPick(input={}){
  const pick=normalizeCanonicalPick(input),blockers=[];
  if(!pick.homeTeam||!pick.awayTeam)blockers.push('TEAMS_REQUIRED');
  if(!pick.market||!pick.selection)blockers.push('MARKET_SELECTION_REQUIRED');
  if(pick.odds===null||pick.odds<=1)blockers.push('VALID_ODDS_REQUIRED');
  if(pick.bookmaker.toLowerCase()!=='bet365'||pick.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(!pick.sportsThesis||pick.sportsThesis.length<80)blockers.push('SPORTING_THESIS_REQUIRED');
  if(!pick.evidence.historical)blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  if(!pick.evidence.sporting)blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!pick.evidence.market)blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(pick.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(pick.live){
    if(pick.minute===null||pick.minute<0)blockers.push('LIVE_MINUTE_REQUIRED');
    if(!pick.score)blockers.push('LIVE_SCORE_REQUIRED');
    if(!pick.evidence.liveStatistics)blockers.push('LIVE_STATISTICS_REQUIRED');
    if(!pick.entryCondition)blockers.push('LIVE_ENTRY_CONDITION_REQUIRED');
    if(!pick.invalidationCondition)blockers.push('LIVE_INVALIDATION_CONDITION_REQUIRED');
  }
  return {ok:blockers.length===0,blockers,pick};
}

function marketLabel(pick){ return MARKET_LABELS[pick.market.toLowerCase()]||pick.market.replaceAll('_',' '); }
function selectionLabel(pick){ const base=SELECTION_LABELS[pick.selection.toLowerCase()]||pick.selection.replaceAll('_',' '); return pick.line?`${base} ${pick.line}`:base; }
function core(pick){ return `${pick.homeTeam} vs ${pick.awayTeam} · ${marketLabel(pick)}: ${selectionLabel(pick)} · Cuota Bet365 ${pick.odds}`; }
function livePrefix(pick){ return pick.live?`LIVE ${pick.minute}'${pick.score?` · ${pick.score}`:''}`:'PREPARTIDO'; }
function evidenceSummary(value){ if(!value)return ''; if(typeof value==='string')return value; const parts=[]; for(const [key,item] of Object.entries(value)){ if(item===null||item===undefined||item==='')continue; parts.push(`${key.replaceAll('_',' ')}: ${typeof item==='object'?JSON.stringify(item):item}`); } return parts.join(' · '); }

function renderPrivate(pick){
  const lines=[`🔔 <b>BETPRO AI — REVISIÓN ${pick.live?'LIVE':'PREPARTIDO'}</b>`,'',`⚽ <b>${html(pick.homeTeam)} vs ${html(pick.awayTeam)}</b>`,pick.competition?`🏆 ${html(pick.competition)}`:null,pick.live?`⏱ <b>Minuto:</b> ${pick.minute}' · <b>Marcador:</b> ${html(pick.score)}`:null,'',`🎯 <b>${html(marketLabel(pick))}</b>`,`<b>Selección:</b> ${html(selectionLabel(pick))}`,`<b>Cuota Bet365:</b> ${pick.odds}`,pick.confidence!==null?`<b>Confianza:</b> ${pick.confidence}%`:null,'','🧠 <b>TESIS DEPORTIVA</b>',html(pick.sportsThesis),'','📚 <b>EVIDENCIA HISTÓRICA</b>',html(evidenceSummary(pick.evidence.historical)),'','⚽ <b>EVIDENCIA DEPORTIVA</b>',html(evidenceSummary(pick.evidence.sporting)),'','💹 <b>EVIDENCIA DE MERCADO</b>',html(evidenceSummary(pick.evidence.market))];
  if(pick.live)lines.push('','📡 <b>ESTADÍSTICAS LIVE</b>',html(evidenceSummary(pick.evidence.liveStatistics)),'',`✅ <b>ENTRAR SOLO SI:</b> ${html(pick.entryCondition)}`,`⛔ <b>NO ENTRAR / INVALIDAR SI:</b> ${html(pick.invalidationCondition)}`);
  lines.push('','⚠️ <b>RIESGOS</b>',...(pick.risks.length?pick.risks.map(value=>`• ${html(value)}`):['• Varianza propia del mercado.']),'','✅ Bet365 verificada · ✅ Comité aprobado · 👤 Revisión humana obligatoria');
  return lines.filter(Boolean).join('\n');
}
function renderTelegramFree(pick){ return [`⚽ ${livePrefix(pick)}`,core(pick),compact(pick.sportsThesis,220),pick.live?`Entrada: ${compact(pick.entryCondition,100)}`:null,'Análisis completo disponible tras revisión.'].filter(Boolean).join('\n'); }
function renderTelegramPremium(pick){ return [`🎯 BETPRO AI ${livePrefix(pick)}`,core(pick),`Tesis: ${compact(pick.sportsThesis,420)}`,pick.live?`Entrar solo si: ${compact(pick.entryCondition,150)}`:null,pick.live?`Invalidar si: ${compact(pick.invalidationCondition,150)}`:null,pick.risks.length?`Riesgo: ${compact(pick.risks.join(' · '),180)}`:null,pick.responsibleGambling].filter(Boolean).join('\n\n'); }
function renderX(pick){ const live=pick.live?`LIVE ${pick.minute}' ${pick.score}`:'PREPARTIDO'; return compact(`${live} | ${core(pick)}. ${pick.sportsThesis} ${pick.live?`Entrar solo si: ${pick.entryCondition}.`:''} #BetProAI`,280); }
function renderPush(pick){ return {title:`${pick.live?`LIVE ${pick.minute}'`:'Nuevo pick'} · ${pick.homeTeam} vs ${pick.awayTeam}`,body:compact(`${marketLabel(pick)}: ${selectionLabel(pick)} @ ${pick.odds} Bet365`,120)}; }
function renderWeb(pick){ return {type:'betpro_pick',version:1,status:pick.live?'live':'prematch',headline:`${pick.homeTeam} vs ${pick.awayTeam}`,market:{name:marketLabel(pick),selection:selectionLabel(pick),odds:pick.odds,bookmaker:'Bet365',verified:true},context:{competition:pick.competition,minute:pick.minute,score:pick.score,observedAt:pick.observedAt},analysis:{sportsThesis:pick.sportsThesis,entryCondition:pick.entryCondition,invalidationCondition:pick.invalidationCondition,risks:pick.risks,evidence:pick.evidence},governance:{committeeApproved:true,humanReviewApproved:pick.humanReviewApproved,humanReviewRequired:true,externalEffectsExecuted:false}}; }

export function renderPickForChannel(input,channel){
  if(!SUPPORTED_CHANNELS.has(channel))return {ok:false,error:'UNSUPPORTED_CHANNEL',channel};
  const validation=validateCanonicalPick(input);
  if(!validation.ok)return {ok:false,error:'PICK_NOT_RENDERABLE',blockers:validation.blockers,channel};
  const pick=validation.pick;
  if(PUBLIC_CHANNELS.has(channel)&&pick.humanReviewApproved!==true)return {ok:false,error:'HUMAN_REVIEW_APPROVAL_REQUIRED',blockers:['HUMAN_REVIEW_APPROVAL_REQUIRED'],channel,safety:{humanReviewRequired:true,externalEffectsExecuted:false,publish:false,betting:false,payments:false}};
  const content=channel==='private_review'?renderPrivate(pick):channel==='telegram_free'?renderTelegramFree(pick):channel==='telegram_premium'?renderTelegramPremium(pick):channel==='x'?renderX(pick):channel==='push'?renderPush(pick):renderWeb(pick);
  return {ok:true,channel,content,canonical:{recordId:pick.recordId,market:pick.market,selection:pick.selection,line:pick.line,odds:pick.odds,bookmaker:'Bet365'},safety:{humanReviewRequired:true,externalEffectsExecuted:false,publish:false,betting:false,payments:false}};
}

export function renderPickBundle(input,channels=[...SUPPORTED_CHANNELS]){
  const rendered={};
  for(const channel of channels)rendered[channel]=renderPickForChannel(input,channel);
  return rendered;
}
