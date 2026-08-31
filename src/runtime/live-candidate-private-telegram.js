import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { splitTelegramMessage } from '../operations/telegram-message-splitter.js';
import { buildManualPublishKeyboard, manualCandidateId, manualCandidateKey, manualPublicationBaseEligible, CANDIDATE_TTL_SECONDS } from './live-candidate-manual-publish.js';
import { buildCeoLiveConsoleContext } from './live-candidate-ceo-console.js';
import { revalidateLiveFixtureBeforeTelegram } from './live-candidate-pre-send-revalidation.js';

const NOTIFIED_KEY_PREFIX='betpro:ceo:live-nearmiss:notified:v5:';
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
function pct(value){const n=finite(value);return n===null?'—':`${(n*100).toFixed(1)}%`;}
function pctRaw(value){const n=finite(value);return n===null?'—':`${n.toFixed(0)}%`;}
function signedPct(value){const n=finite(value);return n===null?'—':`${n>=0?'+':''}${(n*100).toFixed(1)}%`;}
function price(value){const n=finite(value);return n===null?'—':n.toFixed(2);}
function minuteBucket(value){const n=finite(value);return n===null?'na':String(Math.floor(Math.max(0,n)/3));}
function displayValue(value,suffix=''){const n=finite(value);return n===null?'—':`${n}${suffix}`;}
function displaySide(side={}){return[`xG ${displayValue(side.xg)}`,`tiros ${displayValue(side.totalShots)}`,`a puerta ${displayValue(side.shotsOnTarget)}`,`córners ${displayValue(side.corners)}`,`rojas ${displayValue(side.redCards)}`].join(' · ');}
function marketLabel(value){return({next_goal:'Próximo gol',team_to_score:'Equipo marcará',total_goals_live:'Total goles LIVE',first_half_total_goals_live:'Goles 1ª parte LIVE',btts_live:'Ambos marcan LIVE',corners_live:'Córners LIVE',cards_live:'Tarjetas LIVE',shots_live:'Tiros LIVE',asian_handicap_live:'Hándicap asiático LIVE'})[text(value)]||text(value).replaceAll('_',' ')||'Mercado';}
function selectionLabel(value,data={}){const raw=text(value);if(raw==='home')return text(data.homeTeam)||'Local';if(raw==='away')return text(data.awayTeam)||'Visitante';return({over:'Más de',under:'Menos de',yes:'Sí',no:'No',draw:'Empate',none:'Sin gol'})[raw]||raw.replaceAll('_',' ')||'—';}
function exactSelection(data={}){const base=selectionLabel(data.selection,data),line=data.line!==null&&data.line!==undefined&&text(data.line)?` ${text(data.line)}`:'';return `${base}${line}`.trim();}
function scoreGoals(scoreline=''){const match=text(scoreline).match(/^(\d+)\s*-\s*(\d+)$/);return match?Number(match[1])+Number(match[2]):null;}
function additionalGoalsNeeded(data={}){if(!['total_goals_live','first_half_total_goals_live'].includes(text(data.market))||text(data.selection)!=='over')return null;const current=scoreGoals(data.scoreline),line=finite(data.line);if(current===null||line===null)return null;return Math.max(0,Math.floor(line)+1-current);}
function valueLabel(data={}){const edge=finite(data.edge),ev=finite(data.expectedValue);if((ev!==null&&ev>=0.20)||(edge!==null&&edge>=0.10))return'🔥 <b>VALUE MUY ALTO</b>';if((ev!==null&&ev>=0.12)||(edge!==null&&edge>=0.07))return'💎 <b>VALUE ALTO</b>';return'✅ <b>VALUE POSITIVO</b>';}
function recentSplit(summary={}){const recent=summary?.recent10||{},matches=finite(recent.matches);if(matches===null||matches<=0)return null;return`${matches}p · ${recent.wins??0}V ${recent.draws??0}E ${recent.losses??0}D` ;}
function teamHistoryLine(name,summary={}){const matches=finite(summary.matches);if(matches===null||matches<=0)return`${name}: sin muestra suficiente`;const recent=recentSplit(summary);return`${name}: ${matches}p · +1.5 ${pctRaw(summary.over15Pct)} · +2.5 ${pctRaw(summary.over25Pct)} · BTTS ${pctRaw(summary.bttsPct)}${recent?` · últ. ${recent}`:''}`;}
function firstHalfLine(name,summary={}){const recent=summary?.recent10||{},matches=finite(recent.matches??summary.matches);if(matches===null||matches<=0)return null;const source=finite(recent.matches)!==null&&recent.matches>0?recent:summary;return`${name} 1ªP: ${matches}p · +0.5 ${pctRaw(source.over05Pct)} · +1.5 ${pctRaw(source.over15Pct)} · marca ${pctRaw(source.scoredPct)}`;}
function compactNews(rows=[]){const item=list(rows)[0];if(!item)return null;return[text(item.title),text(item.summary)].filter(Boolean).join(' · ').slice(0,280)||null;}
function compactIncidents(rows=[]){const items=list(rows).slice(-3);if(!items.length)return null;return items.map(item=>[item.minute!==null&&item.minute!==undefined?`${item.minute}'`:null,item.type,item.detail,item.team,item.player].filter(Boolean).join(' ')).join(' | ');}

export function exactPrivatePickReadiness(data={},env={}){
  const blockers=[];
  if(!data.visible||!text(data.fixtureId)||!text(data.homeTeam)||!text(data.awayTeam))blockers.push('EXACT_LIVE_FIXTURE_REQUIRED');
  if(Object.prototype.hasOwnProperty.call(data,'revalidation')&&data.revalidation?.aligned!==true)blockers.push(data.revalidation?.reason||'LIVE_STATE_REVALIDATION_REQUIRED');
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
  const details=data.fixtureDetails||{},stats=data.stats||{},history=data.historicalEvidence||{},sports=data.sportsEvidence||{};
  const minute=finite(data.minute),score=text(data.scoreline),needed=additionalGoalsNeeded(data),fhHome=firstHalfLine(data.homeTeam,history.firstHalf?.home||{}),fhAway=firstHalfLine(data.awayTeam,history.firstHalf?.away||{}),homeNews=compactNews(history.homeNews),awayNews=compactNews(history.awayNews),incidents=compactIncidents(data.liveIncidents),rows=[
    '🔔 <b>BETPRO AI — LIVE</b>',
    `⚽ <b>${esc(data.homeTeam)} vs ${esc(data.awayTeam)}</b>`,
    `🏆 ${esc([details.country,data.competition||details.competition].filter(Boolean).join(' · '))}`,
    `⏱ <b>${minute!==null?`${minute}'`:'LIVE'} · ${esc(score||'marcador n/d')}</b> · revalidado ahora`,
    '',
    '🎯 <b>APUESTA</b>',
    `<b>${esc(marketLabel(data.market))} — ${esc(exactSelection(data))}</b>${needed!==null?` · necesita ${needed} gol${needed===1?'':'es'} más`:''}`,
    `💰 <b>BET365 ${price(data.bet365?.price)}</b> · cuota observada hace ${esc(data.bet365?.ageSeconds??'—')}s`,
    `${valueLabel(data)} · P BetPro <b>${pct(data.modelProbability)}</b> · justa ${price(data.fairOdds)} · edge ${signedPct(data.edge)} · EV ${signedPct(data.expectedValue)}`,
    '',
    '🧠 <b>POR QUÉ</b>',
    `• ${esc(sports.rationale||sports.thesis||'Señal LIVE con Value positivo y evidencia suficiente.')}`,
    `• ${esc(data.homeTeam)}: ${esc(displaySide(stats.home||{}))}`,
    `• ${esc(data.awayTeam)}: ${esc(displaySide(stats.away||{}))}`
  ];
  if(list(stats.signals).length)rows.push(`• Señales: ${esc(stats.signals.slice(0,4).join(' · '))}`);
  rows.push('','📚 <b>HISTÓRICO CLAVE</b>',`• ${esc(teamHistoryLine(data.homeTeam,history.home||{}))}`,`• ${esc(teamHistoryLine(data.awayTeam,history.away||{}))}`);
  if(fhHome)rows.push(`• ${esc(fhHome)}`);if(fhAway)rows.push(`• ${esc(fhAway)}`);if(finite(history.headToHead?.matches)!==null&&history.headToHead.matches>0)rows.push(`• H2H: ${esc(history.headToHead.matches)} partidos archivados`);
  const context=[];if(homeNews)context.push(`${data.homeTeam}: ${homeNews}`);if(awayNews)context.push(`${data.awayTeam}: ${awayNews}`);if(incidents)context.push(`LIVE: ${incidents}`);if(context.length)rows.push('','📰 <b>CONTEXTO</b>',...context.slice(0,3).map(item=>`• ${esc(item)}`));
  rows.push('','⚠️ <b>RIESGO</b>',`• LIVE cambia en segundos. Marcador revalidado ${esc(data.revalidation?.checkedAt?'justo antes del envío':'en el ciclo actual')} y Bet365 debe seguir fresca al aprobar.`,`• Si cambia marcador, expulsión, línea o cuota, el pick se bloquea y se recalcula.`,'','👤 <b>DECISIÓN HUMANA OBLIGATORIA</b>');
  if(manualEligible)rows.push('APROBAR · DESCARTAR · REVALIDAR AHORA ↓');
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
  const revalidation=await revalidateLiveFixtureBeforeTelegram(env,baseData,{...options,nowMs});
  if(revalidation?.aligned!==true)return{ok:true,skipped:true,reason:revalidation?.reason||'LIVE_STATE_REVALIDATION_REQUIRED',revalidation,data:baseData};
  let consoleContext={};try{consoleContext=await buildCeoLiveConsoleContext(snapshot,baseData,env,{...options,nowMs});}catch(error){return{ok:true,skipped:true,reason:'CEO_LIVE_EVIDENCE_ENRICHMENT_FAILED',detail:text(error?.message||error).slice(0,240),data:baseData};}
  const data={...baseData,...consoleContext,minute:revalidation.minute??baseData.minute,scoreline:revalidation.scoreline||baseData.scoreline,fixtureDetails:{...(consoleContext.fixtureDetails||{}),...(revalidation.fixtureDetails||{})},revalidation},readiness=exactPrivatePickReadiness(data,env);
  if(!readiness.ready)return{ok:true,skipped:true,reason:'CEO_EXACT_BET365_PICK_NOT_READY',blockers:readiness.blockers,data};
  const fingerprint=nearMissNotificationFingerprint(data);if(!fingerprint)return{ok:true,skipped:true,reason:'LIVE_PICK_FINGERPRINT_REQUIRED',data};
  const key=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;if(await store.get(key))return{ok:true,skipped:true,reason:'LIVE_PICK_ALREADY_NOTIFIED',fingerprint,data};
  const credentials=privateReviewTelegramCredentialPairs(env);if(!credentials.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',fingerprint,data};
  const candidateId=manualCandidateId(fingerprint),keyboard=await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN,candidateId);
  await store.put(manualCandidateKey(candidateId),JSON.stringify({...data,id:candidateId,fingerprint,storedAt:new Date(nowMs).toISOString()}),{expirationTtl:CANDIDATE_TTL_SECONDS});
  const message=buildPrivateLiveNearMissMessage(data,true),fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const credential of credentials){const sent=await telegramSend(fetchImpl,credential,message,keyboard,env);attempts.push({tokenSource:credential.tokenSource,chatIdSource:credential.chatIdSource,ok:sent.ok===true,httpStatus:sent.httpStatus??null,error:sent.error??null,chunks:sent.chunks??null});if(sent.ok===true){await store.put(key,JSON.stringify({fingerprint,candidateId,manualPublishEnabled:true,fixtureId:data.fixtureId||null,market:data.market||null,selection:data.selection||null,line:data.line??null,bet365Price:data.bet365?.price??null,scoreline:data.scoreline||null,minute:data.minute??null,notifiedAt:new Date(nowMs).toISOString(),messageId:sent.messageId,messageIds:sent.messageIds||[],chunks:sent.chunks||1,chatId:sent.chatId}),{expirationTtl:NOTIFIED_TTL_SECONDS});return{ok:true,skipped:false,fingerprint,candidateId,manualPublishEnabled:true,messageId:sent.messageId,messageIds:sent.messageIds||[],chunks:sent.chunks||1,credentialSources:{token:credential.tokenSource,chatId:credential.chatIdSource},attempts,data};}}
  return{ok:false,skipped:false,reason:'ALL_PRIVATE_TELEGRAM_DESTINATIONS_FAILED',fingerprint,candidateId,manualPublishEnabled:true,attempts,data};
}

export{NOTIFIED_KEY_PREFIX,NOTIFIED_TTL_SECONDS,TELEGRAM_CHUNK_LIMIT,MIN_LIVE_EDGE,MIN_LIVE_EXPECTED_VALUE,additionalGoalsNeeded,valueLabel};
export default{sendPrivateLiveNearMissTelegram,buildPrivateLiveNearMissMessage,nearMissNotificationFingerprint,exactPrivatePickReadiness};
