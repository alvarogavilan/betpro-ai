import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { buildManualPublishKeyboard, manualCandidateId, manualCandidateKey, manualPublicationBaseEligible, CANDIDATE_TTL_SECONDS } from './live-candidate-manual-publish.js';
import { buildCeoLiveConsoleContext } from './live-candidate-ceo-console.js';

const NOTIFIED_KEY_PREFIX='betpro:ceo:live-nearmiss:notified:v2:';
const NOTIFIED_TTL_SECONDS=60*60*4;
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const MAX_TELEGRAM_MESSAGE_CHARS=3900;

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function escapeHtml(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function safeKey(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,220);}
function pct(value){const n=finite(value);return n===null?'pendiente / no disponible':`${(n*100).toFixed(2)}%`;}
function pctRaw(value){const n=finite(value);return n===null?'—':`${n.toFixed(1)}%`;}
function price(value){const n=finite(value);return n===null?'pendiente / no disponible':n.toFixed(2);}
function minuteBucket(value){const n=finite(value);return n===null?'na':String(Math.floor(Math.max(0,n)/10));}
function displayKickoff(value){const raw=text(value);if(!raw)return'pendiente / no disponible';const parsed=Date.parse(raw);if(!Number.isFinite(parsed))return raw;try{return new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(parsed))+' · hora peninsular';}catch{return raw;}}
function displayValue(value,suffix=''){const n=finite(value);return n===null?'—':`${n}${suffix}`;}
function displaySide(side={}){return[`xG ${displayValue(side.xg)}`,`tiros ${displayValue(side.totalShots)}`,`a puerta ${displayValue(side.shotsOnTarget)}`,`córners ${displayValue(side.corners)}`,`posesión ${displayValue(side.possession,'%')}`,`amarillas ${displayValue(side.yellowCards)}`,`rojas ${displayValue(side.redCards)}`].join(' · ');}
function compactNews(rows=[]){const list=Array.isArray(rows)?rows:[];if(!list.length)return'pendiente / no disponible';return list.slice(0,2).map(item=>[text(item.title),text(item.summary)].filter(Boolean).join(' — ')).filter(Boolean).join(' | ')||'pendiente / no disponible';}
function checkLabels(checks=[],status='PASS'){const rows=(Array.isArray(checks)?checks:[]).filter(item=>item?.status===status);return rows.length?rows.map(item=>item.label).join(' · '):'ninguno';}
function historicalTeamLine(name,summary={}){const matches=finite(summary.matches);if(matches===null||matches<=0)return`${name}: pendiente / no disponible`;return`${name}: ${matches} partidos · ${summary.wins??'—'}V ${summary.draws??'—'}E ${summary.losses??'—'}D · GF ${summary.goalsForPerMatch??'—'}/p · GC ${summary.goalsAgainstPerMatch??'—'}/p · BTTS ${pctRaw(summary.bttsPct)} · O2.5 ${pctRaw(summary.over25Pct)} · portería 0 ${pctRaw(summary.cleanSheetPct)}`;}
function firstHalfLine(name,summary={}){const matches=finite(summary.matches);if(matches===null||matches<=0)return`${name} 1ª parte: pendiente / no disponible`;return`${name} 1ª parte: ${matches} · marca ${pctRaw(summary.scoredPct)} · encaja ${pctRaw(summary.concededPct)} · +0.5 ${pctRaw(summary.over05Pct)} · +1.5 ${pctRaw(summary.over15Pct)} · goles ${summary.avgGoals??'—'}/p`;}
function bet365Diagnosis(data={}){const evidence=data.marketEvidence||{},quotes=finite(evidence.bet365Quotes),signals=finite(evidence.sourceSignals),expanded=finite(evidence.expandedCandidates);if(data.blocker==='LIVE_MARKET_SIGNAL_REQUIRED')return`No hay todavía una hipótesis mercado+selección que pueda emparejarse sin inventar. Señales: ${signals??0}; candidatos exactos: ${expanded??0}; cuotas Bet365 normalizadas vistas en el ciclo: ${quotes??0}.`;if(data.bet365?.verified===true)return`Bet365 exacta verificada para la misma identidad de mercado. Cuotas Bet365 normalizadas en el ciclo: ${quotes??'—'}.`;if(evidence.finalBlocker)return`${evidence.finalBlocker}. Cuotas Bet365 normalizadas: ${quotes??0}; candidatos exactos: ${expanded??0}.`;return`Bet365 exacta pendiente. Cuotas Bet365 normalizadas vistas: ${quotes??0}.`;}
function trimTelegram(lines=[]){const rows=[...lines];while(rows.join('\n').length>MAX_TELEGRAM_MESSAGE_CHARS&&rows.length>8)rows.splice(rows.length-3,1);if(rows.join('\n').length>MAX_TELEGRAM_MESSAGE_CHARS)return rows.join('\n').slice(0,MAX_TELEGRAM_MESSAGE_CHARS-80)+'\n… detalle adicional conservado en el snapshot CEO.';return rows.join('\n');}

export function nearMissNotificationFingerprint(data={}){
  return safeKey([
    data.fixtureId||`${data.homeTeam||''}:${data.awayTeam||''}`,
    data.scoreline||'',data.blocker||'',data.market||'',data.selection||'',data.line??'',
    data.bet365?.verified?'bet365':'no-bet365',data.bet365?.verified?price(data.bet365?.price):'no-price',data.bookmakerCount??0,
    `m${minuteBucket(data.minute)}`
  ].join(':'));
}

export function buildPrivateLiveNearMissMessage(data={},manualEligible=false){
  const details=data.fixtureDetails||{},stats=data.stats||{},history=data.historicalEvidence||{},sports=data.sportsEvidence||{},market=data.marketEvidence||{};
  const rows=['👁️ <b>BETPRO AI — CONSOLA CEO LIVE</b>','⚠️ <b>NO APROBADO · NO APOSTAR</b>','',`⚽ <b>${escapeHtml(data.homeTeam||'Local')} vs ${escapeHtml(data.awayTeam||'Visitante')}</b>`];
  rows.push(`🌍 País: <b>${escapeHtml(details.country||'pendiente / no disponible')}</b>`);
  rows.push(`🏆 Liga: <b>${escapeHtml(data.competition||details.competition||'pendiente / no disponible')}</b>${details.round?` · ${escapeHtml(details.round)}`:''}`);
  rows.push(`🗓 Inicio: <b>${escapeHtml(displayKickoff(details.kickoffAt))}</b>`);
  if(details.venue||details.city)rows.push(`🏟 ${escapeHtml([details.venue,details.city].filter(Boolean).join(' · '))}`);
  const minute=finite(data.minute),score=text(data.scoreline);
  rows.push(`⏱ <b>LIVE${minute!==null?` ${minute}'`:''}</b>${score?` · ${escapeHtml(score)}`:''}`,'');
  rows.push(`🎯 Mercado: <b>${escapeHtml(data.market||'pendiente / no disponible')}</b>`);
  rows.push(`➡️ Selección: <b>${escapeHtml(data.selection?`${data.selection}${data.line!==null&&data.line!==undefined?` ${data.line}`:''}`:'pendiente / no disponible')}</b>`);
  rows.push(`💰 Bet365 REAL: <b>${data.bet365?.verified?price(data.bet365.price):'pendiente / no disponible'}</b>${data.bet365?.ageSeconds!==null&&data.bet365?.ageSeconds!==undefined?` · edad ${escapeHtml(data.bet365.ageSeconds)}s`:''}`);
  rows.push(`📊 Probabilidad modelo: <b>${pct(data.modelProbability)}</b>${finite(data.impliedProbability)!==null?` · implícita ${pct(data.impliedProbability)}`:''}`);
  rows.push(`📈 Edge: <b>${pct(data.edge)}</b> · 💵 EV: <b>${pct(data.expectedValue)}</b>`);
  rows.push(`📚 Casas auxiliares exactas: <b>${escapeHtml((data.bookmakers||[]).filter(name=>text(name).toLowerCase()!=='bet365').join(', ')||'ninguna / opcionales')}</b>`,'');

  rows.push('📉 <b>ESTADÍSTICAS LIVE</b>');
  if(stats.coverageSufficient||finite(stats.coverageCount)!==null){
    rows.push(`${escapeHtml(data.homeTeam||'Local')}: ${escapeHtml(displaySide(stats.home||{}))}`);
    rows.push(`${escapeHtml(data.awayTeam||'Visitante')}: ${escapeHtml(displaySide(stats.away||{}))}`);
    rows.push(`Presión: ${escapeHtml(stats.dominantSide||'sin dominador')} · momentum ${escapeHtml(stats.momentumScore??'—')}/100 · señales ${escapeHtml(stats.signalCount??0)} · cobertura ${escapeHtml(stats.coverageCount??0)}/6`);
  }else rows.push('pendiente / no disponible');
  if(sports.thesis)rows.push(`🏟 Tesis deportiva: ${escapeHtml(sports.thesis)}`);
  if(sports.rationale)rows.push(`🎯 Motivo del mercado: ${escapeHtml(sports.rationale)}`);
  rows.push('');

  rows.push('📚 <b>EVIDENCIA HISTÓRICA</b>');
  if(history.available===true){
    rows.push(escapeHtml(historicalTeamLine(data.homeTeam||'Local',history.home||{})));
    rows.push(escapeHtml(historicalTeamLine(data.awayTeam||'Visitante',history.away||{})));
    rows.push(escapeHtml(firstHalfLine(data.homeTeam||'Local',history.firstHalf?.home||{})));
    rows.push(escapeHtml(firstHalfLine(data.awayTeam||'Visitante',history.firstHalf?.away||{})));
    rows.push(`H2H disponible: <b>${escapeHtml(history.headToHead?.matches??0)}</b> partidos · fuente ${escapeHtml(history.source||'BetPro warehouse')}.`);
  }else rows.push(`pendiente / no disponible${history.blockers?.length?` · ${escapeHtml(history.blockers.join(', '))}`:''}`);
  rows.push(`📰 Noticias local: ${escapeHtml(compactNews(history.homeNews))}`);
  rows.push(`📰 Noticias visitante: ${escapeHtml(compactNews(history.awayNews))}`);
  if(Array.isArray(data.liveIncidents)&&data.liveIncidents.length)rows.push(`🚨 Incidencias LIVE: ${escapeHtml(data.liveIncidents.slice(0,4).map(item=>[item.minute!==null&&item.minute!==undefined?`${item.minute}'`:null,item.type,item.detail,item.team,item.player].filter(Boolean).join(' ')).join(' | '))}`);
  else rows.push('🚨 Incidencias LIVE: pendiente / no disponible');
  rows.push('');

  rows.push('📈 <b>EVIDENCIA DE MERCADO / BET365</b>');
  rows.push(escapeHtml(bet365Diagnosis(data)));
  rows.push(`Consenso auxiliar observado: ${escapeHtml((market.consensusBookmakers||[]).join(', ')||'ninguno / no obligatorio en LIVE')}.`);
  rows.push('');

  rows.push(`🧱 Bloqueo automático principal: <code>${escapeHtml(data.blocker||'NO_INFORMADO')}</code>`);
  rows.push(escapeHtml(data.blockerText||'Bloqueo no informado.'));
  rows.push(`✅ Ya supera: ${escapeHtml(checkLabels(data.checks,'PASS'))}`);
  rows.push(`❌ No supera: ${escapeHtml(checkLabels(data.checks,'FAIL'))}`);
  rows.push(`⏳ Pendiente: ${escapeHtml(checkLabels(data.checks,'PENDING'))}`,'');

  if(!data.market||!data.selection)rows.push('🤖 <b>CONCLUSIÓN:</b> observar. Hay partido y contexto, pero aún NO existe una selección concreta defendible. El histórico por sí solo no se convertirá en un pick.');
  else if(manualEligible)rows.push('🤖 <b>CONCLUSIÓN:</b> existe identidad exacta + Bet365 fresca suficiente para decisión CEO, pero el comité automático sigue sin aprobar completamente. El override NO modifica ese veredicto.');
  else rows.push('🤖 <b>CONCLUSIÓN:</b> existe una hipótesis parcial, pero faltan elementos esenciales para autorizar siquiera un override manual seguro.');
  if(manualEligible)rows.push('','👤 <b>TÚ TIENES LA ÚLTIMA PALABRA.</b> Antes de publicar, BetPro revalida fixture, mercado, selección y la misma Bet365 fresca. La decisión queda como <b>CEO_MANUAL_OVERRIDE</b>.');
  else rows.push('','🔒 Botones de publicación desactivados hasta tener partido + mercado + selección + Bet365 exacta y fresca.');
  return trimTelegram(rows);
}

async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function telegramCall(fetchImpl,token,method,payload){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
async function telegramSend(fetchImpl,credentials,message,replyMarkup=null,env={}){
  if(replyMarkup){const publicBase=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(fetchImpl,credentials.token,'setWebhook',{url:`${publicBase}/api/telegram/pick-review-webhook`});}
  const{response,body}=await telegramCall(fetchImpl,credentials.token,'sendMessage',{chat_id:credentials.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true,...(replyMarkup?{reply_markup:replyMarkup}:{})});
  return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null,chatId:String(body?.result?.chat?.id??credentials.chatId)}:{ok:false,httpStatus:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}

export async function sendPrivateLiveNearMissTelegram(env={},options={}){
  const store=env.LIVE_KV;
  if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const snapshot=await readSnapshot(store);
  if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const baseData=summarizeLiveCandidateSnapshot(snapshot,env,nowMs);
  if(!baseData.visible)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_FIXTURE',data:baseData};
  if(baseData.previewGatePassed===true||baseData.blocker==='FULL_REVIEW_PENDING')return{ok:true,skipped:true,reason:'OFFICIAL_REVIEW_PATH_TAKES_PRIORITY',data:baseData};
  const fingerprint=nearMissNotificationFingerprint(baseData);
  if(!fingerprint)return{ok:true,skipped:true,reason:'LIVE_NEARMISS_FINGERPRINT_REQUIRED',data:baseData};
  const key=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;
  if(await store.get(key))return{ok:true,skipped:true,reason:'LIVE_NEARMISS_ALREADY_NOTIFIED',fingerprint,data:baseData};
  let consoleContext={};try{consoleContext=await buildCeoLiveConsoleContext(snapshot,baseData,env,{...options,nowMs});}catch(error){consoleContext={consoleEnrichmentError:text(error?.message||error).slice(0,240)};}
  const data={...baseData,...consoleContext};
  const credentials=privateReviewTelegramCredentialPairs(env);
  if(!credentials.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',fingerprint,data};
  const manualEligible=manualPublicationBaseEligible(data)&&Boolean(text(env.BETPRO_ADMIN_TOKEN));
  const candidateId=manualEligible?manualCandidateId(fingerprint):null;
  const keyboard=manualEligible?await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN,candidateId):null;
  if(manualEligible){await store.put(manualCandidateKey(candidateId),JSON.stringify({...data,id:candidateId,fingerprint,storedAt:new Date(nowMs).toISOString()}),{expirationTtl:CANDIDATE_TTL_SECONDS});}
  const message=buildPrivateLiveNearMissMessage(data,manualEligible),fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const credential of credentials){
    const sent=await telegramSend(fetchImpl,credential,message,keyboard,env);
    attempts.push({tokenSource:credential.tokenSource,chatIdSource:credential.chatIdSource,ok:sent.ok===true,httpStatus:sent.httpStatus??null,error:sent.error??null});
    if(sent.ok===true){
      await store.put(key,JSON.stringify({fingerprint,candidateId,manualPublishEnabled:manualEligible,fixtureId:data.fixtureId||null,blocker:data.blocker||null,notifiedAt:new Date(nowMs).toISOString(),messageId:sent.messageId,chatId:sent.chatId}),{expirationTtl:NOTIFIED_TTL_SECONDS});
      return{ok:true,skipped:false,fingerprint,candidateId,manualPublishEnabled:manualEligible,messageId:sent.messageId,credentialSources:{token:credential.tokenSource,chatId:credential.chatIdSource},attempts,data};
    }
  }
  return{ok:false,skipped:false,reason:'ALL_PRIVATE_TELEGRAM_DESTINATIONS_FAILED',fingerprint,candidateId,manualPublishEnabled:manualEligible,attempts,data};
}

export{NOTIFIED_KEY_PREFIX,NOTIFIED_TTL_SECONDS};
export default{sendPrivateLiveNearMissTelegram,buildPrivateLiveNearMissMessage,nearMissNotificationFingerprint};
