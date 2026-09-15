import { telegramTokenCandidates, publicTelegramChat, recoverPublicTelegramChat, ensureDailyPickNumber } from './live-telegram-fanout.js';
import { detectRapidSport, rapidSportEmoji } from '../editorial/rapid-sports-presentation.js';
import { friendlyMarketLabel, friendlySelectionLabel } from '../editorial/pick-friendly-labels.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';
import { readXPublicationLock, writeXPublicationLock } from '../marketing/x-publish-idempotency.js';
import { revalidateFreshBet365 } from '../runtime/live-candidate-manual-publish.js';
import { SNAPSHOT_KEY } from '../runtime/live-candidate-preview-page.js';

const POLICY_ID='CEO_DIRECT_LIVE_PUBLICATION_2026_09_10';
const SHADOW_PREFIX='betpro:shadow:picks:';
const FREE_COUNTER_PREFIX='betpro:telegram:live-free-daily:';
const DELIVERY_TTL=60*60*24*30;
// 2026-09-14 (real CEO report: "los lives no llegan automáticamente al grupo premium ... lo
// dicho en Twitter y gratis"): this used to reject any record whose FROZEN record.observedAt
// (set once, at record creation) was more than 60s old -- but a record sits in
// SHADOW_PENDING_HUMAN_REVIEW for minutes/hours awaiting human review, and this cron only ticks
// once a minute, so by the time it ever looked at a record its timestamp was almost always
// already stale. Two independent production snapshots confirmed it: 0/6 then 0/22 eligible
// records ever passed that gate (100% LIVE_QUOTE_STALE both times). Replaced with a genuine
// live revalidation (the same revalidateFreshBet365 the manual approve buttons already use,
// which fetches a real, current Bet365 quote) run right before publishing, instead of trusting
// an old timestamp. MAX_REVALIDATION_ATTEMPT_AGE_SECONDS below is only an efficiency bound --
// skip attempting revalidation for records old enough to almost certainly be from a finished
// match -- it never substitutes for the real freshness check, which is now always live.
const MAX_REVALIDATION_ATTEMPT_AGE_SECONDS=60*60*3;
const MIN_ODDS=1.40;
const FREE_DAILY_MAX=3;
const FREE_MIN_PROBABILITY=0.62;
const ELIGIBLE_STATES=['SHADOW_PENDING_HUMAN_REVIEW','SHADOW_APPROVED','HUMAN_APPROVED','HUMAN_APPROVED_TELEGRAM_SENT'];

const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const safe=v=>text(v).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');
const enabled=v=>v===true||text(v).toLowerCase()==='true';
function madridDay(value=Date.now()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  const get=t=>parts.find(p=>p.type===t)?.value||'';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function isLive(record={}){const p=record.publication||{};return p.live===true||text(p.status).toLowerCase().includes('live');}
function analysisOnly(record={}){const p=record.publication||{};return /(^|\s)(ml|moneyline|match winner|winner|1x2|h2h|result|resultado)(\s|$)/i.test(`${text(record.market)} ${text(p.market)}`);}
function liveAgeSeconds(record={},nowMs=Date.now()){const ts=Date.parse(record.observedAt||record?.publication?.observedAt||'');return Number.isFinite(ts)?Math.max(0,(nowMs-ts)/1000):Infinity;}
function publicationBlockers(record={},nowMs=Date.now()){
  const p=record.publication||{},odds=num(record.odds??p.odds),prob=num(p.modelProbability),ev=num(p.expectedValue),blockers=[];
  if(!isLive(record))blockers.push('LIVE_ONLY_POLICY');
  if(analysisOnly(record))blockers.push('MATCH_WINNER_ANALYSIS_ONLY_POLICY');
  if(p.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(p.committeeApproved!==true||p?.committee?.approved===false||(Array.isArray(p?.committee?.vetoes)&&p.committee.vetoes.length))blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(odds===null||odds<MIN_ODDS)blockers.push('MINIMUM_ODDS_1_40_REQUIRED');
  if(prob===null||prob<=0.5)blockers.push('MODEL_PROBABILITY_NOT_ABOVE_50');
  if(ev===null||ev<=0)blockers.push('POSITIVE_EV_SAFETY_BELT_REQUIRED');
  const age=liveAgeSeconds(record,nowMs);if(!Number.isFinite(age)||age>MAX_REVALIDATION_ATTEMPT_AGE_SECONDS)blockers.push('LIVE_RECORD_TOO_OLD_TO_REVALIDATE');
  if(!text(p.homeTeam)||!text(p.awayTeam)||!text(p.market)||!text(p.selection))blockers.push('PUBLICATION_IDENTITY_INCOMPLETE');
  return [...new Set(blockers)];
}
function revalidationSubject(record={}){
  const p=record.publication||{};
  return{fixtureId:text(record.fixtureId||p.fixtureId),homeTeam:text(p.homeTeam),awayTeam:text(p.awayTeam),market:text(record.market||p.market),selection:text(record.selection||p.selection),line:p.line??record.line??null,period:text(p.period)||'live',modelProbability:num(p.modelProbability)};
}
async function revalidateLiveQuote(env,record,options={}){
  const revalidator=options.bet365Revalidator||revalidateFreshBet365;
  return revalidator(env,options.snapshot||{},revalidationSubject(record),options);
}
function applyRevalidatedQuote(record={},revalidation={}){
  const p=record.publication||{};
  return{...record,odds:revalidation.price,publication:{...p,odds:revalidation.price,bet365Verified:true,impliedProbability:revalidation.impliedProbability,edge:revalidation.edge,expectedValue:revalidation.expectedValue,fairOdds:revalidation.fairOdds}};
}
function freeQuality(record={}){const p=record.publication||{};return (num(p.modelProbability)??0)>=FREE_MIN_PROBABILITY;}
function htmlEscape(v){return text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
// 2026-09-14 (real CEO report: "no queda claro lo que deberíamos apostar" -- a raw market code
// like "total_goals_over_2_5" shown verbatim next to a genuine "under" selection reads as
// self-contradictory; see qualified-prematch-auto-publication.js for the same fix and full
// rationale). Never show a raw internal market code or a bare English over/under next to it.
// 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks... quiero
// sean lo más profesional posible"): this used to keep its own, smaller market/selection dictionary
// (missing several markets the other publication paths already knew, e.g. draw_no_bet) and always
// showed the hardcoded football ball emoji even for a rapid-sports (table tennis/esports) LIVE pick.
// Now shares the exact same dictionary and sport-aware emoji as every other pick message.
function liveTelegramText(record={},pickNumber=null){
  const p=record.publication||{},sport=detectRapidSport(p),selection=friendlySelectionLabel(p),market=friendlyMarketLabel(p.market,p),prob=num(p.modelProbability);
  return [
    '🚨 <b>BETPRO AI — PICK LIVE</b>',pickNumber?`📌 <b>PICK #${pickNumber} DEL DÍA</b>`:null,'',
    `${rapidSportEmoji(sport)} <b>${htmlEscape(p.homeTeam)} vs ${htmlEscape(p.awayTeam)}</b>`,
    p.competition?`🏆 ${htmlEscape(p.competition)}`:null,
    `⏱ <b>LIVE${num(p.minute)!==null?` ${num(p.minute)}'`:''}</b>${p.score?` · ${htmlEscape(p.score)}`:''}`,'',
    `🎯 <b>${htmlEscape(market)}</b>`,
    `<b>Selección:</b> ${htmlEscape(selection)}`,
    `<b>Cuota Bet365:</b> ${htmlEscape(num(record.odds??p.odds)?.toFixed?.(2)??record.odds??p.odds)}`,
    prob!==null?`🧠 <b>Probabilidad BetPro:</b> ${(prob*100).toFixed(1)}%`:null,
    p.sportsThesis?`📊 ${htmlEscape(p.sportsThesis)}`:null,'',
    '✅ Bet365 fresca · Evidencia validada · Comité sin vetos · Política LIVE autorizada por CEO',
    '⚠️ Ningún pronóstico garantiza el resultado. Juego responsable.'
  ].filter(v=>v!==null).join('\n');
}
function xText(record={},pickNumber=null){
  const p=record.publication||{},sport=detectRapidSport(p),selection=friendlySelectionLabel(p),market=friendlyMarketLabel(p.market,p),odds=num(record.odds??p.odds),prob=num(p.modelProbability);
  let body=[`🚨 PICK LIVE · BETPRO AI${pickNumber?` · #${pickNumber} DEL DÍA`:''}`,`${rapidSportEmoji(sport)} ${text(p.homeTeam)} vs ${text(p.awayTeam)}`,`🎯 ${market} · ${selection}`,odds?`💰 Bet365 @${odds.toFixed(2)}`:null,prob?`🧠 Prob. BetPro ${(prob*100).toFixed(1)}%`:null,'#BetProAI #ApuestasDeportivas'].filter(Boolean).join('\n');
  return body.length<=280?body:`${body.slice(0,250).trim()}…\n#BetProAI`;
}
async function sendTelegram(env,channel,message,recordId,options={}){
  const kv=env.LIVE_KV,receiptKey=`betpro:telegram:live-direct:${channel}:${safe(recordId)}`;
  const existing=await kv.get(receiptKey);if(existing){let r={};try{r=JSON.parse(existing);}catch{}return{ok:true,channel,duplicate:true,idempotent:true,...r};}
  let chat=publicTelegramChat(env,channel);if(!chat.ok){const recovered=await recoverPublicTelegramChat(env,channel);if(recovered)chat=recovered;}
  if(!chat?.ok||!text(chat.chatId))return{ok:false,channel,error:channel==='premium'?'PREMIUM_TELEGRAM_CHAT_REQUIRED':'FREE_TELEGRAM_CHAT_REQUIRED'};
  const creds=telegramTokenCandidates(env,channel);if(!creds.length)return{ok:false,channel,error:'TELEGRAM_BOT_TOKEN_REQUIRED'};
  const fetchImpl=options.fetchImpl||fetch;let last=null;
  for(const cred of creds){
    const response=await fetchImpl(`https://api.telegram.org/bot${cred.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
    let body={};try{body=await response.json();}catch{}
    if(response.ok&&body?.ok===true&&body?.result?.message_id!==undefined){
      const receipt={messageId:body.result.message_id,chatId:text(body?.result?.chat?.id||chat.chatId),tokenSource:cred.source,publishedAt:new Date(options.nowMs??Date.now()).toISOString()};
      await kv.put(receiptKey,JSON.stringify(receipt),{expirationTtl:DELIVERY_TTL});return{ok:true,channel,duplicate:false,...receipt};
    }
    last={status:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
  }
  return{ok:false,channel,...last};
}
async function freeState(env,nowMs){const day=madridDay(nowMs),key=`${FREE_COUNTER_PREFIX}${day}`,raw=await env.LIVE_KV.get(key);let parsed={};try{parsed=raw?JSON.parse(raw):{};}catch{}return{day,key,count:Number(parsed.count)||0,fingerprints:Array.isArray(parsed.fingerprints)?parsed.fingerprints:[]};}
async function reserveFree(env,recordId,nowMs){const state=await freeState(env,nowMs),fp=safe(recordId);if(state.fingerprints.includes(fp))return{...state,fp,allowed:true,duplicate:true};if(state.count>=FREE_DAILY_MAX)return{...state,fp,allowed:false,duplicate:false};return{...state,fp,allowed:true,duplicate:false};}
async function commitFree(env,state,nowMs){if(state.duplicate)return;const fingerprints=[...new Set([...state.fingerprints,state.fp])];await env.LIVE_KV.put(state.key,JSON.stringify({day:state.day,count:fingerprints.length,fingerprints,updatedAt:new Date(nowMs).toISOString()}),{expirationTtl:172800});}
async function sendX(env,record={},pickNumber=null,options={}){
  const kv=env.LIVE_KV,key=`betpro:x:live-direct:${safe(record.recordId)}`,existing=await kv.get(key);if(existing){let saved={};try{saved=JSON.parse(existing);}catch{}return{ok:true,duplicate:true,idempotent:true,...saved};}
  const crossPathLock=await readXPublicationLock(env,record.recordId);if(crossPathLock)return{ok:true,duplicate:true,idempotent:true,reason:'X_ALREADY_PUBLISHED_VIA_ANOTHER_PATH',postId:crossPathLock.postId||null};
  const result=await publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:POLICY_ID,content:xText(record,pickNumber),evidenceReference:text(record?.publication?.evidenceReference||record.evidenceHash||record.recordId),externalEffectsExecuted:false},{...env,BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true'},options);
  if(result?.ok&&result.postId){await kv.put(key,JSON.stringify({postId:result.postId,publishedAt:new Date(options.nowMs??Date.now()).toISOString()}),{expirationTtl:DELIVERY_TTL});await writeXPublicationLock(env,record.recordId,{postId:result.postId,publishedAt:new Date(options.nowMs??Date.now()).toISOString(),source:'live_direct_publication'});}
  return result;
}
async function persistDelivery(env,key,record,telegram=[],x=null,nowMs=Date.now()){
  const currentRaw=await env.LIVE_KV.get(key);let current=record;
  // Re-reads the latest KV state (so concurrent unrelated changes since `record` was loaded
  // aren't clobbered), but the odds/publication fields must come from `record` -- it carries
  // the just-revalidated live quote, which must win over whatever stale quote is still in KV.
  try{if(currentRaw){const stored=JSON.parse(currentRaw);current={...stored,odds:record.odds,publication:{...stored.publication,...record.publication}};}}catch{}
  const allTelegram=[...(Array.isArray(current?.delivery?.publicFanout)?current.delivery.publicFanout:[]),...telegram];
  const updated={...current,state:'LIVE_AUTO_TELEGRAM_SENT',humanReviewRequired:false,humanReviewApproved:false,automaticLivePolicy:true,automaticLiveAuthorizedBy:'CEO',automaticLivePolicyReference:POLICY_ID,delivery:{...(current.delivery||{}),publicFanout:allTelegram},publicationDelivery:{...(current.publicationDelivery||{}),telegram:allTelegram,x:x?.ok?{ok:true,sent:true,postId:x.postId||null,publishedAt:new Date(nowMs).toISOString()}:current?.publicationDelivery?.x},x:x?.ok?{...(current.x||{}),sent:true,postId:x.postId||null,publishedAt:new Date(nowMs).toISOString()}:current.x,auditTrail:[...(Array.isArray(current.auditTrail)?current.auditTrail:[]),{event:'LIVE_AUTO_PUBLICATION',at:new Date(nowMs).toISOString(),policy:POLICY_ID,telegram:telegram.map(r=>({channel:r.channel,ok:r.ok,duplicate:r.duplicate===true})),x:{ok:x?.ok===true,postId:x?.postId||null}}]};
  await env.LIVE_KV.put(key,JSON.stringify(updated));return updated;
}
export async function publishLiveShadowRecord(env={},key='',record={},options={}){
  const nowMs=Number(options.nowMs??Date.now()),blockers=publicationBlockers(record,nowMs);if(blockers.length)return{ok:false,attempted:false,recordId:record.recordId,blockers};
  const revalidation=await revalidateLiveQuote(env,record,{...options,nowMs});
  if(revalidation?.ok!==true)return{ok:false,attempted:false,recordId:record.recordId,blockers:[revalidation?.reason||'LIVE_QUOTE_STALE'],revalidation};
  const freshRecord=applyRevalidatedQuote(record,revalidation);
  // 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks"):
  // qualified-prematch-auto-publication.js and the human-approved fanout both number every public
  // pick ("PICK #N DEL DÍA"), but a LIVE pick published through this automatic-direct path never
  // did -- a subscriber saw numbered prematch picks and unnumbered live ones. Live matches are
  // always "today" by definition, so the day label is always DEL DÍA.
  const pickNumber=await ensureDailyPickNumber(env,freshRecord,nowMs);
  const premium=await sendTelegram(env,'premium',liveTelegramText(freshRecord,pickNumber),freshRecord.recordId,{...options,nowMs});
  const telegram=[premium];let free=null,x=null;
  if(freeQuality(freshRecord)){
    const reservation=await reserveFree(env,freshRecord.recordId,nowMs);
    if(reservation.allowed){free=await sendTelegram(env,'free',liveTelegramText(freshRecord,pickNumber),freshRecord.recordId,{...options,nowMs});telegram.push(free);if(free.ok){await commitFree(env,reservation,nowMs);x=await sendX(env,freshRecord,pickNumber,{...options,nowMs});}}
    else free={ok:true,channel:'free',skipped:true,reason:'DAILY_FREE_LIVE_LIMIT_REACHED',limit:FREE_DAILY_MAX,count:reservation.count};
  }else free={ok:true,channel:'free',skipped:true,reason:'FREE_QUALITY_THRESHOLD_NOT_MET',minimumProbability:FREE_MIN_PROBABILITY};
  if(!telegram.includes(free))telegram.push(free);
  const updated=await persistDelivery(env,key,freshRecord,telegram,x,nowMs);
  return{ok:premium.ok===true,attempted:true,recordId:record.recordId,premium,free,x,updatedState:updated.state,policy:POLICY_ID,revalidation:{ok:true,price:revalidation.price,edge:revalidation.edge,expectedValue:revalidation.expectedValue,ageSeconds:revalidation.ageSeconds}};
}
function addBlockers(counts,blockers=[]){for(const blocker of blockers)counts[blocker]=(counts[blocker]||0)+1;return counts;}
export async function runDirectLivePublication(env={},options={}){
  if(!enabled(env.BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED))return{ok:true,attempted:false,skipped:'LIVE_DIRECT_PUBLICATION_DISABLED',processed:0,results:[],funnel:{}};
  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return{ok:false,attempted:false,blockers:['LIVE_KV_REQUIRED'],processed:0,results:[],funnel:{}};
  const nowMs=Number(options.nowMs??Date.now()),listed=await env.LIVE_KV.list({prefix:SHADOW_PREFIX,limit:1000}),rows=[];
  // 2026-09-14 (real CEO report, still open after the initial revalidation fix: "los lives no
  // llegan directos al grupo premium"): three independent diagnostic snapshots after that fix
  // all showed 12/12 attempted revalidations failing as BET365_LIVE_EVENT_NOT_FOUND. Without a
  // snapshot passed in, resolveBet365EventId() (in live-candidate-manual-publish.js) could never
  // take its fast, already-verified lookup path (oddsEventIdForFixture against the current LIVE
  // scan snapshot) -- every single record was forced through a fresh, independent live-catalog
  // fetch + fuzzy team-name match, the slower and less reliable fallback path. The manual approve
  // buttons already read this same snapshot before revalidating; this automatic path never did.
  const snapshotRaw=await env.LIVE_KV.get(SNAPSHOT_KEY);let snapshot=null;try{snapshot=snapshotRaw?JSON.parse(snapshotRaw):null;}catch{}
  const funnel={shadowScanned:0,liveRecords:0,eligibleState:0,identityAndQualityReady:0,revalidationAttempted:0,revalidationFresh:0,processed:0,publishedPremium:0,publishedFree:0,publishedX:0,ineligibleState:0,blockers:{},states:{}};
  for(const item of listed?.keys||[]){
    if(item.name.endsWith(':latest'))continue;
    funnel.shadowScanned++;
    const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;let record;try{record=JSON.parse(raw);}catch{continue;}
    if(!isLive(record))continue;funnel.liveRecords++;
    const state=text(record.state)||'UNKNOWN';funnel.states[state]=(funnel.states[state]||0)+1;
    if(!ELIGIBLE_STATES.includes(state)){funnel.ineligibleState++;continue;}funnel.eligibleState++;
    const blockers=publicationBlockers(record,nowMs);if(blockers.length){addBlockers(funnel.blockers,blockers);continue;}
    funnel.identityAndQualityReady++;rows.push({key:item.name,record,prob:num(record?.publication?.modelProbability)??0});
  }
  rows.sort((a,b)=>b.prob-a.prob);
  const results=[];for(const row of rows.slice(0,12)){funnel.revalidationAttempted++;const result=await publishLiveShadowRecord(env,row.key,row.record,{...options,nowMs,snapshot});results.push(result);if(result?.ok)funnel.revalidationFresh++;if(Array.isArray(result?.blockers))addBlockers(funnel.blockers,result.blockers);}
  funnel.processed=results.length;funnel.publishedPremium=results.filter(r=>r?.premium?.ok===true&&!r?.premium?.skipped).length;funnel.publishedFree=results.filter(r=>r?.free?.ok===true&&!r?.free?.skipped).length;funnel.publishedX=results.filter(r=>r?.x?.ok===true&&Boolean(r?.x?.postId)).length;
  return{ok:results.every(r=>r.ok!==false),attempted:results.length>0,processed:results.length,results,policy:POLICY_ID,freeDailyMax:FREE_DAILY_MAX,freeMinimumProbability:FREE_MIN_PROBABILITY,funnel};
}
export { POLICY_ID,FREE_DAILY_MAX,FREE_MIN_PROBABILITY,ELIGIBLE_STATES,publicationBlockers,freeQuality,xText,liveTelegramText };
export default {runDirectLivePublication,publishLiveShadowRecord};
