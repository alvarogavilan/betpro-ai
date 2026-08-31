import { requestApiFootballRows } from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { normalizeTelegramDestinations, telegramTokenCandidates } from './live-telegram-fanout.js';

const API_BASE='https://v3.football.api-sports.io';
const APPROVED_STATES=new Set(['SHADOW_APPROVED','HUMAN_APPROVED','HUMAN_APPROVED_TELEGRAM_SENT','LIVE_AUTO_TELEGRAM_SENT']);
function clean(v){return String(v??'').trim();}
function enabled(v){return v===true||clean(v).toLowerCase()==='true';}
function number(v){const n=Number(v);return Number.isFinite(n)?n:null;}
function keyFor(record){return`betpro:shadow:picks:${record.recordId}`;}
function marketText(record){return`${clean(record.market||record.publication?.market)} ${clean(record.selection||record.publication?.selection)}`.toLowerCase();}
function selectionText(record){return clean(record.selection||record.publication?.selection).toLowerCase();}
function lineValue(record){return number(record.publication?.line??record.line);}
function escapeHtml(value){return clean(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function pickSide(record){const selection=selectionText(record),home=clean(record.publication?.homeTeam).toLowerCase(),away=clean(record.publication?.awayTeam).toLowerCase();if(/^(draw|empate|x)$/.test(selection))return'DRAW';if(/^(home|local|1)$/.test(selection))return'HOME';if(/^(away|visitante|2)$/.test(selection))return'AWAY';if(home&&selection===home)return'HOME';if(away&&selection===away)return'AWAY';return null;}
function sideLabel(side){return side==='HOME'?'victoria local':side==='AWAY'?'victoria visitante':'empate';}
function winner(home,away){return home>away?'HOME':away>home?'AWAY':'DRAW';}
function settle(record,home,away){const text=marketText(record),total=home+away,side=pickSide(record),result=winner(home,away),line=lineValue(record);let outcome=null,reason='';
 if(/both teams|btts|ambos marcan/.test(text)){const yes=home>0&&away>0,wantsNo=/\bno\b/.test(text);outcome=(wantsNo?!yes:yes)?'WON':'LOST';reason=`Ambos equipos ${yes?'marcaron':'no marcaron'} (${home}-${away}).`;}
 else if(/double chance|doble oportunidad/.test(text)){const wantsHome=/1x|home.*draw|local.*empate/.test(text),wantsAway=/x2|away.*draw|visitante.*empate/.test(text),wantsNoDraw=/12|home.*away|local.*visitante/.test(text);const hit=(wantsHome&&result!=='AWAY')||(wantsAway&&result!=='HOME')||(wantsNoDraw&&result!=='DRAW');outcome=hit?'WON':'LOST';reason=`La doble oportunidad se resolvió con resultado ${home}-${away}.`;}
 else if(/draw no bet|dnb|empate no acción/.test(text)){if(result==='DRAW'){outcome='VOID';reason=`El empate ${home}-${away} anuló la apuesta DNB.`;}else if(side){outcome=result===side?'WON':'LOST';reason=`El ganador oficial fue ${result==='HOME'?'el local':'el visitante'} (${home}-${away}).`;}}
 else if(/over|under|más de|menos de|total goals|goles/.test(text)&&line!==null){if(total===line){outcome='VOID';reason=`El total terminó exactamente en la línea ${line} con ${total} goles.`;}else{const wantsUnder=/under|menos de/.test(text),hit=wantsUnder?total<line:total>line;outcome=hit?'WON':'LOST';reason=`El partido terminó con ${total} goles frente a una línea ${line}.`;}}
 else if((/match winner|moneyline|ganador|resultado/.test(text))&&side){outcome=result===side?'WON':'LOST';if(result==='DRAW'&&side!=='DRAW')outcome='LOST';reason=`Resultado final oficial: ${home}-${away}; la selección exigía ${sideLabel(side)}.`;}
 if(!outcome)return{ok:false,blocker:'UNSUPPORTED_AUTOMATIC_SETTLEMENT_MARKET'};
 const explanation=`${outcome==='WON'?'La lectura terminó acertada.':outcome==='LOST'?'La lectura no se cumplió.':'La apuesta quedó anulada.'} ${reason} La evaluación conserva la cuota y evidencia originales y no modifica retroactivamente la tesis.`;
 return{ok:true,outcome,explanation,score:{home,away,total},resolver:'deterministic_official_score_v2'};}

function settlementDestinations(record={}){
  const publicFanout=Array.isArray(record?.telegram?.publicFanout)?record.telegram.publicFanout:[];
  const liveDeliveries=Array.isArray(record?.telegram?.deliveries)?record.telegram.deliveries:[];
  const delivered=[...publicFanout,...liveDeliveries].filter(item=>item?.ok===true&&!item?.skipped).map(item=>clean(item.channel)).filter(Boolean);
  if(delivered.length)return normalizeTelegramDestinations(delivered);
  const decided=Array.isArray(record?.humanReviewDecision?.destinations)?record.humanReviewDecision.destinations.filter(Boolean):[];
  return decided.length?normalizeTelegramDestinations(decided):[];
}
function friendlyMarket(value){const raw=clean(value),key=raw.toLowerCase().replaceAll('_',' ');if(/match winner|moneyline|h2h|resultado/.test(key))return'Resultado final (1X2)';if(/btts|both teams|ambos/.test(key))return'Ambos equipos marcan';if(/double chance|doble oportunidad/.test(key))return'Doble oportunidad';if(/draw no bet|dnb/.test(key))return'Empate no válido';if(/total|over under/.test(key))return'Total de goles';return raw.replaceAll('_',' ');}
function friendlySelection(record){const pub=record.publication||{},selection=clean(pub.selection||record.selection),key=selection.toLowerCase();if(['home','local','1'].includes(key))return clean(pub.homeTeam)||'Victoria local';if(['away','visitante','2'].includes(key))return clean(pub.awayTeam)||'Victoria visitante';if(['draw','empate','x'].includes(key))return'Empate';if(key==='yes')return'Sí';if(key==='no')return'No';return selection;}
function settlementMessage(record={},resolved={}){
  const pub=record.publication||{},outcome=clean(resolved.outcome).toUpperCase();
  const icon=outcome==='WON'?'✅':outcome==='LOST'?'❌':'➖';
  const label=outcome==='WON'?'ACERTADO':outcome==='LOST'?'FALLADO':'ANULADO';
  const odds=number(record.odds??pub.odds),selection=friendlySelection(record),market=friendlyMarket(pub.market||record.market);
  return [
    `${icon} <b>BETPRO AI — RESULTADO ${label}</b>`,'',
    `⚽ <b>${escapeHtml(pub.homeTeam||'Local')} ${escapeHtml(resolved?.score?.home)} - ${escapeHtml(resolved?.score?.away)} ${escapeHtml(pub.awayTeam||'Visitante')}</b>`,'',
    `🎯 <b>Pick:</b> ${escapeHtml(selection)}${market?` · ${escapeHtml(market)}`:''}`,
    odds?`💰 <b>Cuota Bet365 publicada:</b> ${escapeHtml(odds.toFixed(2))}`:null,'',
    `🧾 <b>Explicación:</b> ${escapeHtml(resolved.explanation)}`,'',
    '📊 Resultado cerrado con marcador oficial. La tesis y la cuota originales quedan preservadas para el historial de rendimiento.'
  ].filter(value=>value!==null).join('\n');
}
async function sendSettlementOne(fetchImpl,token,chatId,message){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={};try{body=await response.json();}catch{}
  return response?.ok&&body?.ok===true&&body?.result?.message_id!==undefined
    ?{ok:true,messageId:body.result.message_id,chatId:clean(body?.result?.chat?.id||chatId)}
    :{ok:false,status:response?.status??0,error:clean(body?.description)||'SETTLEMENT_TELEGRAM_SEND_FAILED'};
}
export async function publishSettlementToTelegram(env={},record={},resolved={},options={}){
  const destinations=settlementDestinations(record);
  if(!destinations.length)return{ok:true,skipped:true,reason:'NO_ORIGINAL_PUBLIC_DESTINATION',results:[]};
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return{ok:false,blockers:['LIVE_KV_REQUIRED'],results:[]};
  const credentials=telegramTokenCandidates(env);
  if(!credentials.length)return{ok:false,blockers:['TELEGRAM_BOT_TOKEN_REQUIRED'],results:[]};
  const chatIds={free:clean(env.BETPRO_TELEGRAM_FREE_CHAT_ID),premium:clean(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)};
  const missing=destinations.filter(channel=>!chatIds[channel]);
  if(missing.length)return{ok:false,blockers:missing.map(channel=>channel==='free'?'FREE_TELEGRAM_CHAT_REQUIRED':'PREMIUM_TELEGRAM_CHAT_REQUIRED'),results:[]};
  const fetchImpl=options.fetchImpl||fetch,message=settlementMessage(record,resolved),results=[];
  for(const channel of destinations){
    const chatId=chatIds[channel],key=`betpro:telegram:settlement-published:${channel}:${clean(record.recordId)}`;
    if(await env.LIVE_KV.get(key)){results.push({channel,chatId,ok:true,duplicate:true,idempotent:true});continue;}
    let sent=null,attempts=[];
    for(const credential of credentials){
      sent=await sendSettlementOne(fetchImpl,credential.token,chatId,message);
      attempts.push({tokenSource:credential.source,ok:sent.ok,status:sent.status??null,error:sent.error??null});
      if(sent.ok){sent={...sent,tokenSource:credential.source,credentialAttempts:attempts};break;}
    }
    const result=sent?.ok?{channel,...sent,duplicate:false}:{channel,chatId,ok:false,error:sent?.error||'SETTLEMENT_TELEGRAM_SEND_FAILED',status:sent?.status??0,credentialAttempts:attempts,duplicate:false};
    results.push(result);
    if(result.ok)await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId,channel,chatId,messageId:result.messageId,tokenSource:result.tokenSource,publishedAt:new Date(options.at??Date.now()).toISOString()}),{expirationTtl:2592000});
  }
  const ok=results.length===destinations.length&&results.every(item=>item.ok===true);
  return{ok,skipped:false,destinations,results,blockers:ok?[]:['SETTLEMENT_TELEGRAM_DELIVERY_INCOMPLETE'],externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate)};
}

async function fixtureResult(env,fixtureId,options={}){const key=clean(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);if(!key)return{ok:false,error:'API_FOOTBALL_KEY_REQUIRED'};const requestRows=options.requestRows||requestApiFootballRows;const base=resolveApiFootballBaseUrl(env,clean(env.BETPRO_API_FOOTBALL_BASE_URL)||API_BASE);let rows;try{rows=await requestRows({url:`${base}/fixtures?id=${encodeURIComponent(fixtureId)}`,headers:{'x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:env?.LIVE_KV});}catch(error){return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE',detail:clean(error?.message||error)};}const fixture=rows?.[0];if(!fixture)return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE'};const status=clean(fixture?.fixture?.status?.short).toUpperCase();if(!['FT','AET','PEN'].includes(status))return{ok:false,error:'EVENT_NOT_FINISHED',status};const home=number(fixture?.goals?.home),away=number(fixture?.goals?.away);if(home===null||away===null)return{ok:false,error:'FINAL_SCORE_REQUIRED'};return{ok:true,home,away,status,source:'api-football',observedAt:new Date().toISOString()};}
async function recordsToSettle(env,limit=5){if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get)return[];const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000});const records=[];for(const item of listed?.keys||[]){if(item.name.endsWith(':latest'))continue;try{const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;const record=JSON.parse(raw);if(!APPROVED_STATES.has(clean(record.state))||record?.settlement?.settled===true)continue;const kickoff=Date.parse(record.publication?.kickoff||'');if(Number.isFinite(kickoff)&&Date.now()<kickoff+90*60*1000)continue;records.push(record);}catch{}}return records.slice(0,limit);}
export async function runAutomaticShadowSettlement(env={},options={}){if(!enabled(env.BETPRO_AUTO_SETTLEMENT_ENABLED))return{ok:true,skipped:true,reason:'AUTO_SETTLEMENT_DISABLED'};if(!env?.LIVE_KV?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};const records=await recordsToSettle(env,Math.max(1,Math.min(10,Number(env.BETPRO_AUTO_SETTLEMENT_LIMIT||5))));const results=[];for(const record of records){const official=await fixtureResult(env,record.fixtureId,options);if(!official.ok){results.push({recordId:record.recordId,settled:false,blocker:official.error});continue;}const resolved=settle(record,official.home,official.away);if(!resolved.ok){results.push({recordId:record.recordId,settled:false,blocker:resolved.blocker});continue;}const notification=await publishSettlementToTelegram(env,record,resolved,options);if(!notification.ok){results.push({recordId:record.recordId,settled:false,blocker:'SETTLEMENT_TELEGRAM_DELIVERY_INCOMPLETE',notification});continue;}const settledAt=new Date().toISOString(),settlement={settled:true,outcome:resolved.outcome,closingOdds:null,capturedOdds:number(record.odds??record.publication?.odds),clv:null,settledAt,source:'automatic_official_result',officialResult:{...official},explanation:resolved.explanation,resolver:resolved.resolver,telegramNotification:notification};const auditTrail=[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'PICK_AUTOMATICALLY_SETTLED',at:settledAt,outcome:resolved.outcome,score:resolved.score,explanation:resolved.explanation,source:settlement.source,externalEffectsExecuted:notification.externalEffectsExecuted===true}];const updated={...record,state:'SETTLED',outcome:resolved.outcome,closingOdds:null,clv:null,resultExplanation:resolved.explanation,settlement,auditTrail};await env.LIVE_KV.put(keyFor(record),JSON.stringify(updated));results.push({recordId:record.recordId,settled:true,outcome:resolved.outcome,score:resolved.score,explanation:resolved.explanation,notification});}
 return{ok:true,attempted:records.length,settled:results.filter(r=>r.settled).length,results,safety:{automaticBetting:false,payments:false,publication:true,officialResultRequired:true,unsupportedMarketsFailClosed:true,settlementRequiresTelegramDelivery:true}};}
export{settle as resolveOfficialScoreOutcome,fixtureResult,settlementMessage};
export default{runAutomaticShadowSettlement,resolveOfficialScoreOutcome:settle,publishSettlementToTelegram};
