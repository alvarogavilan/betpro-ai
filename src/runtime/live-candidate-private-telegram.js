import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { splitTelegramMessage } from '../operations/telegram-message-splitter.js';
import { buildManualPublishKeyboard, manualCandidateId, manualCandidateKey, manualPublicationBaseEligible, CANDIDATE_TTL_SECONDS } from './live-candidate-manual-publish.js';
import { buildCeoLiveConsoleContext } from './live-candidate-ceo-console.js';

const NOTIFIED_KEY_PREFIX='betpro:ceo:live-nearmiss:notified:v4:';
const NOTIFIED_TTL_SECONDS=60*60*4;
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const TELEGRAM_CHUNK_LIMIT=3900;
const MIN_LIVE_EDGE=0.03;
const MIN_LIVE_EXPECTED_VALUE=0.05;

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function esc(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function safeKey(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,220);}
function pct(value){const n=finite(value);return n===null?'—':`${(n*100).toFixed(2)}%`;}
function pctRaw(value){const n=finite(value);return n===null?'—':`${n.toFixed(1)}%`;}
function price(value){const n=finite(value);return n===null?'—':n.toFixed(2);}
function minuteBucket(value){const n=finite(value);return n===null?'na':String(Math.floor(Math.max(0,n)/5));}
function displayKickoff(value){const raw=text(value);if(!raw)return'no disponible';const parsed=Date.parse(raw);if(!Number.isFinite(parsed))return raw;try{return new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(parsed))+' · hora peninsular';}catch{return raw;}}
function displayDate(value){const raw=text(value);if(!raw)return'fecha n/d';const parsed=Date.parse(raw);if(!Number.isFinite(parsed))return raw;try{return new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'2-digit'}).format(new Date(parsed));}catch{return raw.slice(0,10);}}
function displayValue(value,suffix=''){const n=finite(value);return n===null?'—':`${n}${suffix}`;}
function displaySide(side={}){return[`xG ${displayValue(side.xg)}`,`tiros ${displayValue(side.totalShots)}`,`a puerta ${displayValue(side.shotsOnTarget)}`,`córners ${displayValue(side.corners)}`,`posesión ${displayValue(side.possession,'%')}`,`faltas ${displayValue(side.fouls)}`,`amarillas ${displayValue(side.yellowCards)}`,`rojas ${displayValue(side.redCards)}`].join(' · ');}
function checkLabels(checks=[],status='PASS'){const rows=list(checks).filter(item=>item?.status===status);return rows.length?rows.map(item=>item.label).join(' · '):'ninguno';}
function compactNews(rows=[]){const items=list(rows);if(!items.length)return'No consta ninguna novedad verificada relevante.';return items.slice(0,4).map(item=>[text(item.date)?displayDate(item.date):null,text(item.title),text(item.summary)].filter(Boolean).join(' · ')).filter(Boolean).join(' | ')||'No consta ninguna novedad verificada relevante.';}
function marketLabel(value){return({next_goal:'Próximo gol',team_to_score:'Equipo marcará',total_goals:'Total de goles',total_goals_live:'Total de goles LIVE',first_half_total_goals_live:'Total de goles 1ª parte LIVE',btts:'Ambos equipos marcan',btts_live:'Ambos equipos marcan LIVE',total_corners:'Total córners',corners_live:'Córners LIVE',total_cards:'Total tarjetas',cards_live:'Tarjetas LIVE',total_shots:'Total tiros',shots_live:'Tiros LIVE',asian_handicap:'Hándicap asiático',asian_handicap_live:'Hándicap asiático LIVE'})[text(value)]||text(value).replaceAll('_',' ')||'Mercado';}
function selectionLabel(value,data={}){const raw=text(value);if(raw==='home')return text(data.homeTeam)||'Local';if(raw==='away')return text(data.awayTeam)||'Visitante';return({over:'Más de',under:'Menos de',yes:'Sí',no:'No',draw:'Empate',none:'Sin gol'})[raw]||raw.replaceAll('_',' ')||'—';}
function exactSelection(data={}){const base=selectionLabel(data.selection,data),line=data.line!==null&&data.line!==undefined&&text(data.line)?` ${text(data.line)}`:'';return `${base}${line}`.trim();}
function splitResultLine(label,summary={}){const matches=finite(summary.matches);if(matches===null||matches<=0)return null;return`${label}: ${matches} · ${summary.wins??0}V ${summary.draws??0}E ${summary.losses??0}D · GF ${summary.goalsFor??0} · GC ${summary.goalsAgainst??0}`;}
function historicalTeamRows(name,summary={}){const rows=[],matches=finite(summary.matches);if(matches===null||matches<=0)return[`${name}: sin muestra histórica válida`];rows.push(`<b>${esc(name)}</b> · muestra real ${matches} partidos`);rows.push(`• Balance: ${summary.wins??0}V ${summary.draws??0}E ${summary.losses??0}D · victoria ${pctRaw(summary.winPct)} · empate ${pctRaw(summary.drawPct)} · derrota ${pctRaw(summary.lossPct)}`);rows.push(`• Producción: ${summary.goalsFor??'—'} GF / ${summary.goalsAgainst??'—'} GC · ${summary.goalsForPerMatch??'—'} GF/p · ${summary.goalsAgainstPerMatch??'—'} GC/p`);rows.push(`• Goles: BTTS ${pctRaw(summary.bttsPct)} · +1.5 ${pctRaw(summary.over15Pct)} · +2.5 ${pctRaw(summary.over25Pct)} · portería a cero ${pctRaw(summary.cleanSheetPct)}`);for(const line of [splitResultLine('Como local',summary.home||{}),splitResultLine('Como visitante',summary.away||{}),splitResultLine('Últimos 10',summary.recent10||{})].filter(Boolean))rows.push(`• ${esc(line)}`);return rows;}
function firstHalfRows(name,summary={}){const matches=finite(summary.matches);if(matches===null||matches<=0)return[];const rows=[`<b>${esc(name)} · 1ª PARTE</b>`,`• ${matches} partidos · marca ${pctRaw(summary.scoredPct)} · encaja ${pctRaw(summary.concededPct)} · BTTS ${pctRaw(summary.bttsPct)} · +0.5 ${pctRaw(summary.over05Pct)} · +1.5 ${pctRaw(summary.over15Pct)} · ${summary.avgGoals??'—'} goles/p`];const recent=summary.recent10||{};if(finite(recent.matches)!==null&&recent.matches>0)rows.push(`• Últimos ${recent.matches}: marca ${pctRaw(recent.scoredPct)} · encaja ${pctRaw(recent.concededPct)} · +0.5 ${pctRaw(recent.over05Pct)} · +1.5 ${pctRaw(recent.over15Pct)} · ${recent.avgGoals??'—'} goles/p`);return rows;}
function historyFixtureLine(item={}){const score=finite(item.homeGoals)!==null&&finite(item.awayGoals)!==null?`${item.homeGoals}-${item.awayGoals}`:'resultado n/d';const comp=[item.country,item.competition,item.round].filter(Boolean).join(' · ');return`${displayDate(item.date)} · ${item.homeTeam||'Local'} ${score} ${item.awayTeam||'Visitante'}${comp?` · ${comp}`:''}`;}

export function exactPrivatePickReadiness(data={},env={}){
  const blockers=[];
  if(!data.visible||!text(data.fixtureId)||!text(data.homeTeam)||!text(data.awayTeam))blockers.push('EXACT_LIVE_FIXTURE_REQUIRED');
  if(!text(data.market)||!text(data.selection))blockers.push('EXACT_MARKET_SELECTION_REQUIRED');
  if(!manualPublicationBaseEligible(data))blockers.push('EXACT_FRESH_BET365_REQUIRED');
  if(data.stats?.coverageSufficient!==true)blockers.push('LIVE_STATS_REQUIRED');
  if(data.historicalEvidence?.available!==true)blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  const probability=finite(data.modelProbability),edge=finite(data.edge),ev=finite(data.expectedValue);
  if(probability===null||probability<=0||probability>=1)blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(edge===null||edge<MIN_LIVE_EDGE)blockers.push('LIVE_EDGE_REQUIRED');
  if(ev===null||ev<MIN_LIVE_EXPECTED_VALUE)blockers.push('LIVE_EXPECTED_VALUE_REQUIRED');
  if(!text(data.sportsEvidence?.thesis)&&!text(data.sportsEvidence?.rationale))blockers.push('SPORTING_THESIS_REQUIRED');
  if(!text(env.BETPRO_ADMIN_TOKEN))blockers.push('INTERACTIVE_REVIEW_TOKEN_REQUIRED');
  return{ready:blockers.length===0,blockers};
}

export function nearMissNotificationFingerprint(data={}){return safeKey([data.fixtureId||`${data.homeTeam||''}:${data.awayTeam||''}`,data.scoreline||'',data.market||'',data.selection||'',data.line??'',data.bet365?.verified?'bet365':'no-bet365',data.bet365?.verified?price(data.bet365?.price):'no-price',`m${minuteBucket(data.minute)}`].join(':'));}

export function buildPrivateLiveNearMissMessage(data={},manualEligible=true){
  const details=data.fixtureDetails||{},stats=data.stats||{},history=data.historicalEvidence||{},sports=data.sportsEvidence||{},market=data.marketEvidence||{};
  const minute=finite(data.minute),score=text(data.scoreline),rows=[
    '🔔 <b>BETPRO AI — REVISIÓN PROFESIONAL LIVE</b>',
    '⚠️ <b>CANDIDATO REAL · TODAVÍA NO PUBLICADO</b>',
    '',
    `⚽ <b>${esc(data.homeTeam)} vs ${esc(data.awayTeam)}</b>`,
    `🌍 ${esc(details.country||'País no disponible')} · 🏆 ${esc(data.competition||details.competition||'Competición no disponible')}${details.round?` · ${esc(details.round)}`:''}`,
    `⏱ <b>LIVE${minute!==null?` ${minute}'`:''}</b>${score?` · ${esc(score)}`:''}`,
    `🗓 Inicio: ${esc(displayKickoff(details.kickoffAt))}`,
    '',
    '🎯 <b>APUESTA PROPUESTA</b>',
    `<b>Mercado:</b> ${esc(marketLabel(data.market))}`,
    `<b>Selección exacta:</b> ${esc(exactSelection(data))}`,
    `<b>Cuota Bet365 REAL:</b> ${price(data.bet365?.price)} · edad ${esc(data.bet365?.ageSeconds??'—')}s`,
    `<b>Probabilidad BetPro:</b> ${pct(data.modelProbability)}${finite(data.fairOdds)!==null?` · cuota justa ${price(data.fairOdds)}`:''}`,
    `<b>Value:</b> edge ${pct(data.edge)} · EV ${pct(data.expectedValue)}`,
    '',
    '🧭 <b>LECTURA DIFERENCIAL</b>',
    esc(sports.rationale||sports.thesis||'Señal LIVE verificable con precio Bet365 exacto y Value positivo.'),
    '',
    '🧠 <b>TESIS PROFESIONAL</b>',
    esc(sports.thesis||sports.rationale||'La selección se sostiene en estadísticas LIVE, contexto histórico y precio actual.'),
    '',
    '💎 <b>DÓNDE ESTÁ EL VALOR</b>',
    `La estimación propia es ${pct(data.modelProbability)} frente a una probabilidad implícita de mercado de ${pct(data.impliedProbability)}. La ventaja calculada es ${pct(data.edge)} y el EV ${pct(data.expectedValue)} con Bet365 a ${price(data.bet365?.price)}. Si cambia la cuota o la situación del partido, la tesis se invalida y se reevalúa.`,
    '',
    '📊 <b>EVIDENCIA DEPORTIVA Y ESTADÍSTICA LIVE</b>',
    `${esc(data.homeTeam)}: ${esc(displaySide(stats.home||{}))}`,
    `${esc(data.awayTeam)}: ${esc(displaySide(stats.away||{}))}`,
    `Presión: ${esc(stats.dominantSide==='home'?data.homeTeam:stats.dominantSide==='away'?data.awayTeam:stats.dominantSide||'sin dominador')} · momentum ${esc(stats.momentumScore??'—')}/100 · señales ${esc(stats.signalCount??0)} · cobertura ${esc(stats.coverageCount??0)}/6`
  ];
  if(list(stats.signals).length)rows.push(`• Señales: ${esc(stats.signals.join(' · '))}`);

  rows.push('','📚 <b>HISTÓRICO BETPRO — DOSSIER COMPLETO</b>',...historicalTeamRows(data.homeTeam,history.home||{}),'',...historicalTeamRows(data.awayTeam,history.away||{}));
  const fhHome=firstHalfRows(data.homeTeam,history.firstHalf?.home||{}),fhAway=firstHalfRows(data.awayTeam,history.firstHalf?.away||{});if(fhHome.length||fhAway.length)rows.push('',...fhHome,'',...fhAway);
  if(list(history.recentHomeFixtures).length){rows.push('','🧾 <b>Últimos partidos archivados del local</b>');for(const fixture of history.recentHomeFixtures.slice(0,8))rows.push(`• ${esc(historyFixtureLine(fixture))}`);}
  if(list(history.recentAwayFixtures).length){rows.push('','🧾 <b>Últimos partidos archivados del visitante</b>');for(const fixture of history.recentAwayFixtures.slice(0,8))rows.push(`• ${esc(historyFixtureLine(fixture))}`);}
  if(finite(history.headToHead?.matches)!==null&&history.headToHead.matches>0){rows.push('','🤝 <b>H2H</b>',`• Muestra real: ${esc(history.headToHead.matches)} enfrentamientos.`);for(const fixture of list(history.headToHeadFixtures).slice(0,8))rows.push(`• ${esc(historyFixtureLine(fixture))}`);}

  rows.push('','💹 <b>BET365 — PRECIO Y MERCADO</b>',`• Cuota exacta seleccionada: <b>${price(data.bet365?.price)}</b> · edad ${esc(data.bet365?.ageSeconds??'—')}s`,`• Cuotas Bet365 frescas normalizadas del evento: <b>${esc(market.bet365Quotes??0)}</b>`,`• Bet365 es la única casa obligatoria para LIVE. Otras casas, si aparecen, son contexto auxiliar y nunca bloquean el pick.`);
  if(list(market.bet365Board).length){rows.push('','📋 <b>TABLERO BET365 FRESCO</b>');for(const quote of market.bet365Board.slice(0,16))rows.push(`• ${esc(marketLabel(quote.market))} · ${esc(selectionLabel(quote.selection,data))}${quote.line!==null?` ${esc(quote.line)}`:''} · <b>${price(quote.price)}</b>${quote.ageSeconds!==null?` · ${esc(quote.ageSeconds)}s`:''}`);}

  rows.push('','📰 <b>NOTICIAS Y CONTEXTO VERIFICADO</b>',`• ${esc(data.homeTeam)}: ${esc(compactNews(history.homeNews))}`,`• ${esc(data.awayTeam)}: ${esc(compactNews(history.awayNews))}`);
  if(list(data.liveIncidents).length)rows.push(`• Incidencias LIVE: ${esc(data.liveIncidents.slice(0,8).map(item=>[item.minute!==null&&item.minute!==undefined?`${item.minute}'`:null,item.type,item.detail,item.team,item.player].filter(Boolean).join(' ')).join(' | '))}`);
  else rows.push('• Incidencias LIVE: no consta ninguna incidencia verificada relevante en el expediente actual.');

  rows.push('','⚠️ <b>RIESGO SIN MAQUILLAJE</b>','• Es un mercado LIVE: el precio puede variar en segundos. El botón de aprobación nunca reutiliza ciegamente una cuota antigua.','• Antes de publicar se revalida el mismo fixture, mercado, selección, línea y Bet365 fresca. Si no coincide, se bloquea.','','🏛 <b>CONTROL AUTOMÁTICO</b>',`✅ Ya supera: ${esc(checkLabels(data.checks,'PASS'))}`,`❌ No supera: ${esc(checkLabels(data.checks,'FAIL'))}`,`⏳ Pendiente: ${esc(checkLabels(data.checks,'PENDING'))}`,'','🏁 <b>CONCLUSIÓN BETPRO AI</b>',`La apuesta que revisas es <b>${esc(marketLabel(data.market))} — ${esc(exactSelection(data))} @ ${price(data.bet365?.price)} Bet365</b>. El expediente adjunta precio real, estadísticas LIVE, histórico, contexto/noticias, probabilidad y Value. No se publica sin tu decisión y una revalidación inmediata.`,'','👤 <b>TÚ TIENES LA ÚLTIMA PALABRA.</b>');
  if(manualEligible)rows.push('Usa los botones de abajo para APROBAR, DESCARTAR o REVALIDAR AHORA.');
  return rows.join('\n');
}

async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function telegramCall(fetchImpl,token,method,payload){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
async function telegramSend(fetchImpl,credentials,message,replyMarkup=null,env={}){
  if(replyMarkup){const publicBase=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(fetchImpl,credentials.token,'setWebhook',{url:`${publicBase}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']});}
  const chunks=splitTelegramMessage(message,TELEGRAM_CHUNK_LIMIT),messageIds=[];
  for(let index=0;index<chunks.length;index+=1){const last=index===chunks.length-1,{response,body}=await telegramCall(fetchImpl,credentials.token,'sendMessage',{chat_id:credentials.chatId,text:chunks[index],parse_mode:'HTML',disable_web_page_preview:true,...(last&&replyMarkup?{reply_markup:replyMarkup}:{})});if(!(response.ok&&body?.ok===true))return{ok:false,httpStatus:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED',messageIds,chunksSent:messageIds.length};messageIds.push(body?.result?.message_id??null);}
  return{ok:true,messageId:messageIds[messageIds.length-1]??null,messageIds,chunks:chunks.length,chatId:String(credentials.chatId)};
}

export async function sendPrivateLiveNearMissTelegram(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const snapshot=await readSnapshot(store);if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),baseData=summarizeLiveCandidateSnapshot(snapshot,env,nowMs);
  if(!baseData.visible)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_FIXTURE',data:baseData};
  let consoleContext={};try{consoleContext=await buildCeoLiveConsoleContext(snapshot,baseData,env,{...options,nowMs});}catch(error){return{ok:true,skipped:true,reason:'CEO_LIVE_EVIDENCE_ENRICHMENT_FAILED',detail:text(error?.message||error).slice(0,240),data:baseData};}
  const data={...baseData,...consoleContext},readiness=exactPrivatePickReadiness(data,env);
  if(!readiness.ready)return{ok:true,skipped:true,reason:'CEO_EXACT_BET365_PICK_NOT_READY',blockers:readiness.blockers,data};
  const fingerprint=nearMissNotificationFingerprint(data);if(!fingerprint)return{ok:true,skipped:true,reason:'LIVE_PICK_FINGERPRINT_REQUIRED',data};
  const key=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;if(await store.get(key))return{ok:true,skipped:true,reason:'LIVE_PICK_ALREADY_NOTIFIED',fingerprint,data};
  const credentials=privateReviewTelegramCredentialPairs(env);if(!credentials.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',fingerprint,data};
  const candidateId=manualCandidateId(fingerprint),keyboard=await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN,candidateId);
  await store.put(manualCandidateKey(candidateId),JSON.stringify({...data,id:candidateId,fingerprint,storedAt:new Date(nowMs).toISOString()}),{expirationTtl:CANDIDATE_TTL_SECONDS});
  const message=buildPrivateLiveNearMissMessage(data,true),fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const credential of credentials){const sent=await telegramSend(fetchImpl,credential,message,keyboard,env);attempts.push({tokenSource:credential.tokenSource,chatIdSource:credential.chatIdSource,ok:sent.ok===true,httpStatus:sent.httpStatus??null,error:sent.error??null,chunks:sent.chunks??null});if(sent.ok===true){await store.put(key,JSON.stringify({fingerprint,candidateId,manualPublishEnabled:true,fixtureId:data.fixtureId||null,market:data.market||null,selection:data.selection||null,line:data.line??null,bet365Price:data.bet365?.price??null,notifiedAt:new Date(nowMs).toISOString(),messageId:sent.messageId,messageIds:sent.messageIds||[],chunks:sent.chunks||1,chatId:sent.chatId}),{expirationTtl:NOTIFIED_TTL_SECONDS});return{ok:true,skipped:false,fingerprint,candidateId,manualPublishEnabled:true,messageId:sent.messageId,messageIds:sent.messageIds||[],chunks:sent.chunks||1,credentialSources:{token:credential.tokenSource,chatId:credential.chatIdSource},attempts,data};}}
  return{ok:false,skipped:false,reason:'ALL_PRIVATE_TELEGRAM_DESTINATIONS_FAILED',fingerprint,candidateId,manualPublishEnabled:true,attempts,data};
}

export{NOTIFIED_KEY_PREFIX,NOTIFIED_TTL_SECONDS,TELEGRAM_CHUNK_LIMIT,MIN_LIVE_EDGE,MIN_LIVE_EXPECTED_VALUE};
export default{sendPrivateLiveNearMissTelegram,buildPrivateLiveNearMissMessage,nearMissNotificationFingerprint,exactPrivatePickReadiness};