import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { buildManualPublishKeyboard, manualCandidateId, manualCandidateKey, CANDIDATE_TTL_SECONDS } from './live-candidate-manual-publish.js';
import { buildCeoLiveConsoleContext } from './live-candidate-ceo-console.js';
import { exactPrivatePickReadiness, nearMissNotificationFingerprint } from './live-candidate-private-telegram.js';
import backpressure from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';

const { requestApiFootballRows }=backpressure;
const NOTIFIED_KEY_PREFIX='betpro:ceo:live-nearmiss:notified:v5:';
const NOTIFIED_TTL_SECONDS=60*60*4;
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const LIVE_STATUSES=new Set(['1H','HT','2H','ET','BT','P','SUSP','INT','LIVE','IN_PROGRESS','IN-PLAY','IN_PLAY']);

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function esc(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function pct(value){const n=finite(value);return n===null?'—':`${(n*100).toFixed(1)}%`;}
function price(value){const n=finite(value);return n===null?'—':n.toFixed(2);}
function normalizedStatus(value){return text(value).toUpperCase().replace(/\s+/g,'_');}
function scoreTotal(scoreline=''){const match=text(scoreline).match(/^(\d+)\s*-\s*(\d+)$/);return match?Number(match[1])+Number(match[2]):null;}
function shorten(value,max=320){const raw=text(value).replace(/\s+/g,' ');return raw.length<=max?raw:`${raw.slice(0,max-1).trim()}…`;}
function marketLabel(value){return({next_goal:'Próximo gol',team_to_score:'Equipo marcará',total_goals_live:'Total goles LIVE',first_half_total_goals_live:'Total goles 1ª parte',btts_live:'Ambos marcan LIVE',corners_live:'Córners LIVE',cards_live:'Tarjetas LIVE',shots_live:'Tiros LIVE',asian_handicap_live:'Hándicap asiático LIVE'})[text(value)]||text(value).replaceAll('_',' ')||'Mercado';}
function selectionLabel(value,data={}){const raw=text(value);if(raw==='home')return text(data.homeTeam)||'Local';if(raw==='away')return text(data.awayTeam)||'Visitante';return({over:'Más de',under:'Menos de',yes:'Sí',no:'No',draw:'Empate',none:'Sin gol'})[raw]||raw.replaceAll('_',' ')||'—';}
function exactSelection(data={}){const line=finite(data.line);return`${selectionLabel(data.selection,data)}${line===null?'':` ${line}`}`.trim();}
function goalBurden(data={}){if(!['total_goals_live','first_half_total_goals_live'].includes(text(data.market))||text(data.selection)!=='over')return null;const current=scoreTotal(data.scoreline),line=finite(data.line);if(current===null||line===null)return null;return Math.max(0,(Math.floor(line)+1)-current);}
function valueLabel(data={}){const edge=finite(data.edge),ev=finite(data.expectedValue);if(edge!==null&&ev!==null&&edge>=0.08&&ev>=0.15)return'🔥 <b>VALUE MUY ALTO</b>';if(edge!==null&&ev!==null&&edge>=0.05&&ev>=0.10)return'💎 <b>VALUE ALTO</b>';return'💎 <b>VALUE VALIDADO</b>';}
function liveStatLine(name,side={}){const bits=[];if(finite(side.shotsOnTarget)!==null)bits.push(`${side.shotsOnTarget} a puerta`);if(finite(side.totalShots)!==null)bits.push(`${side.totalShots} tiros`);if(finite(side.xg)!==null)bits.push(`xG ${side.xg}`);if(finite(side.corners)!==null)bits.push(`${side.corners} córners`);return bits.length?`${name}: ${bits.join(' · ')}`:null;}
function historicalSignal(data={}){const h=data.historicalEvidence||{},market=text(data.market);if(market==='first_half_total_goals_live'){const home=finite(h?.firstHalf?.home?.over15Pct),away=finite(h?.firstHalf?.away?.over15Pct);if(home!==null||away!==null)return`Histórico 1ª parte +1.5: ${data.homeTeam} ${home===null?'—':`${home.toFixed(1)}%`} · ${data.awayTeam} ${away===null?'—':`${away.toFixed(1)}%`}`;}const home=finite(h?.home?.over25Pct),away=finite(h?.away?.over25Pct);if(home!==null||away!==null)return`Histórico +2.5: ${data.homeTeam} ${home===null?'—':`${home.toFixed(1)}%`} · ${data.awayTeam} ${away===null?'—':`${away.toFixed(1)}%`}`;return null;}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function freshStateFromRow(row={},nowMs=Date.now()){const home=finite(row?.goals?.home),away=finite(row?.goals?.away);return{fixtureId:text(row?.fixture?.id)||null,status:text(row?.fixture?.status?.short)||null,minute:finite(row?.fixture?.status?.elapsed),scoreline:home!==null&&away!==null?`${home}-${away}`:null,checkedAt:new Date(nowMs).toISOString()};}
export async function loadFreshLiveState(env={},fixtureId='',options={}){const key=apiKey(env);if(!key)return{ok:false,reason:'API_FOOTBALL_KEY_REQUIRED'};const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),url=new URL('/fixtures',resolveApiFootballBaseUrl(env));url.searchParams.set('id',text(fixtureId));try{const rows=await (options.requestRows||requestApiFootballRows)({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:env.LIVE_KV,lane:'live'});const row=list(rows)[0];if(!row)return{ok:false,reason:'FRESH_FIXTURE_NOT_FOUND'};return{ok:true,...freshStateFromRow(row,nowMs)};}catch(error){const detail=text(error?.message||error);return{ok:false,reason:/429|rate.?limit|too many requests/i.test(detail)?'FRESH_FIXTURE_RATE_LIMITED':'FRESH_FIXTURE_FAILED',detail:detail.slice(0,180)};}}
export function compareFreshLiveState(candidate={},fresh={}){if(fresh?.ok!==true)return{ok:false,reason:fresh?.reason||'FRESH_LIVE_STATE_REQUIRED'};if(!LIVE_STATUSES.has(normalizedStatus(fresh.status)))return{ok:false,reason:'LIVE_EVENT_NO_LONGER_ACTIVE'};if(text(candidate.scoreline)&&text(fresh.scoreline)&&text(candidate.scoreline)!==text(fresh.scoreline))return{ok:false,reason:'LIVE_SCORE_CHANGED_RESCAN_REQUIRED',snapshotScore:candidate.scoreline,freshScore:fresh.scoreline};const snapshotMinute=finite(candidate.minute),freshMinute=finite(fresh.minute);if(snapshotMinute!==null&&freshMinute!==null&&freshMinute<snapshotMinute)return{ok:false,reason:'LIVE_STATE_REGRESSED_RESCAN_REQUIRED'};return{ok:true,minute:freshMinute??snapshotMinute,scoreline:fresh.scoreline||candidate.scoreline,status:fresh.status,checkedAt:fresh.checkedAt};}

export function buildCompactPrivateLiveMessage(data={}){
  const details=data.fixtureDetails||{},stats=data.stats||{},burden=goalBurden(data),history=historicalSignal(data),rows=[
    '🔔 <b>BETPRO AI — LIVE</b>',
    `⚽ <b>${esc(data.homeTeam)} vs ${esc(data.awayTeam)}</b>`,
    `🌍 ${esc(details.country||'—')} · ${esc(data.competition||details.competition||'—')}`,
    `⏱ <b>${esc(data.minute??'—')}' · ${esc(data.scoreline||'—')}</b> · estado revalidado ahora`,
    '',
    '🎯 <b>JUGADA PROPUESTA</b>',
    `<b>${esc(marketLabel(data.market))} — ${esc(exactSelection(data))}</b>`,
    `Bet365 REAL: <b>${price(data.bet365?.price)}</b> · edad cuota ${esc(data.bet365?.ageSeconds??'—')}s`,
  ];
  if(burden!==null)rows.push(`Objetivo: ${burden===0?'ya alcanzado / mercado inválido':`falta ${burden} ${burden===1?'gol':'goles'} para cobrar`}.`);
  rows.push('',valueLabel(data),`BetPro ${pct(data.modelProbability)} · mercado ${pct(data.impliedProbability)} · <b>edge ${pct(data.edge)}</b> · <b>EV ${pct(data.expectedValue)}</b>`,'','📊 <b>POR QUÉ</b>');
  const statHome=liveStatLine(data.homeTeam,stats.home||{}),statAway=liveStatLine(data.awayTeam,stats.away||{});if(statHome)rows.push(`• ${esc(statHome)}`);if(statAway)rows.push(`• ${esc(statAway)}`);if(history)rows.push(`• ${esc(history)}`);const thesis=shorten(data.sportsEvidence?.rationale||data.sportsEvidence?.thesis,360);if(thesis)rows.push(`• ${esc(thesis)}`);
  const incidents=list(data.liveIncidents);if(incidents.length)rows.push(`• Incidencias: ${esc(shorten(incidents.slice(0,3).map(item=>[item.minute!==null&&item.minute!==undefined?`${item.minute}'`:null,item.type,item.detail].filter(Boolean).join(' ')).join(' | '),220))}`);
  rows.push('','⚠️ <b>RIESGO</b>',`Si cambia marcador, expulsión, mercado o cuota Bet365, este candidato queda invalidado y se recalcula.`,`✅ Filtros superados: ${list(data.passedFilters).length} · ❌ fallos: ${list(data.failedFilters).length} · ⏳ pendientes: ${list(data.pendingFilters).length}`,'','👤 <b>Decisión humana final.</b> Aprobar, descartar o revalidar con los botones.');
  return rows.join('\n');
}

async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function telegramCall(fetchImpl,token,method,payload){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
async function telegramSend(fetchImpl,credentials,message,replyMarkup,env={}){if(replyMarkup){const publicBase=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(fetchImpl,credentials.token,'setWebhook',{url:`${publicBase}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']});}const {response,body}=await telegramCall(fetchImpl,credentials.token,'sendMessage',{chat_id:credentials.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true,...(replyMarkup?{reply_markup:replyMarkup}:{})});return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null,chatId:String(credentials.chatId)}:{ok:false,httpStatus:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};}

export async function sendPrivateLiveNearMissTelegramV5(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const snapshot=await readSnapshot(store);if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),baseData=summarizeLiveCandidateSnapshot(snapshot,env,nowMs);
  if(!baseData.visible)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_FIXTURE',data:baseData};
  let consoleContext={};try{consoleContext=await buildCeoLiveConsoleContext(snapshot,baseData,env,{...options,nowMs});}catch(error){return{ok:true,skipped:true,reason:'CEO_LIVE_EVIDENCE_ENRICHMENT_FAILED',detail:text(error?.message||error).slice(0,180)};}
  let data={...baseData,...consoleContext},readiness=exactPrivatePickReadiness(data,env);
  if(!readiness.ready)return{ok:true,skipped:true,reason:'CEO_EXACT_BET365_PICK_NOT_READY',blockers:readiness.blockers,data};
  const fresh=await loadFreshLiveState(env,data.fixtureId,{...options,nowMs}),freshGate=compareFreshLiveState(data,fresh);
  if(!freshGate.ok)return{ok:true,skipped:true,reason:freshGate.reason,freshGate,data};
  data={...data,minute:freshGate.minute,scoreline:freshGate.scoreline,freshLiveState:{status:freshGate.status,checkedAt:freshGate.checkedAt,source:'api-football-fixture-id-pretelegram'}};
  const burden=goalBurden(data);if(burden!==null&&burden!==1)return{ok:true,skipped:true,reason:'LIVE_GOAL_LINE_MUST_REQUIRE_EXACTLY_ONE_ADDITIONAL_GOAL',burden,data};
  const fingerprint=nearMissNotificationFingerprint(data),key=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;if(await store.get(key))return{ok:true,skipped:true,reason:'LIVE_PICK_ALREADY_NOTIFIED',fingerprint,data};
  const credentials=privateReviewTelegramCredentialPairs(env);if(!credentials.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',fingerprint,data};
  const candidateId=manualCandidateId(fingerprint),keyboard=await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN,candidateId);
  await store.put(manualCandidateKey(candidateId),JSON.stringify({...data,id:candidateId,fingerprint,storedAt:new Date(nowMs).toISOString()}),{expirationTtl:CANDIDATE_TTL_SECONDS});
  const message=buildCompactPrivateLiveMessage(data),fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const credential of credentials){const sent=await telegramSend(fetchImpl,credential,message,keyboard,env);attempts.push({tokenSource:credential.tokenSource,chatIdSource:credential.chatIdSource,ok:sent.ok===true,httpStatus:sent.httpStatus??null,error:sent.error??null});if(sent.ok){await store.put(key,JSON.stringify({fingerprint,candidateId,fixtureId:data.fixtureId,scoreline:data.scoreline,minute:data.minute,market:data.market,selection:data.selection,line:data.line,bet365Price:data.bet365?.price??null,notifiedAt:new Date(nowMs).toISOString(),messageId:sent.messageId,chatId:sent.chatId}),{expirationTtl:NOTIFIED_TTL_SECONDS});return{ok:true,skipped:false,fingerprint,candidateId,messageId:sent.messageId,attempts,data};}}
  return{ok:false,skipped:false,reason:'ALL_PRIVATE_TELEGRAM_DESTINATIONS_FAILED',fingerprint,candidateId,attempts,data};
}

export{NOTIFIED_KEY_PREFIX,NOTIFIED_TTL_SECONDS,goalBurden,valueLabel,historicalSignal};
export default{sendPrivateLiveNearMissTelegramV5,buildCompactPrivateLiveMessage,loadFreshLiveState,compareFreshLiveState};
