import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { resolvePublicTelegramDestination } from '../operations/live-telegram-fanout.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';
import { readXPublicationLock, writeXPublicationLock } from '../marketing/x-publish-idempotency.js';
import { revalidateLiveFixtureBeforeTelegram } from './live-candidate-pre-send-revalidation.js';
import liveQuoteNormalizer from '../intelligence/bet365-live-quote-normalizer.js';
import oddsApiIoLiveAdapter from '../ingestion/odds-api-io-bet365-live-adapter.js';

const CANDIDATE_KEY_PREFIX='betpro:ceo:manual-live:candidate:v1:';
const AUDIT_KEY_PREFIX='betpro:ceo:manual-live:publish:v1:';
// 2026-09-13 (real CEO report: "candidato caducado" denying a still-live, still-decidable pick):
// kept in lockstep with shadow-live-review-telegram.js's own CANDIDATE_TTL_SECONDS -- both read
// and write the exact same KV blob (CANDIDATE_KEY_PREFIX===MANUAL_CANDIDATE_PREFIX there) for the
// same real candidate, this one only on a "revalidar" click's rewrite. See that file's comment
// for the full real-evidence root cause.
const CANDIDATE_TTL_SECONDS=3*60*60;
const AUDIT_TTL_SECONDS=60*60*24*365;
// 2026-09-13 (real CEO report: "el de sassuolo lo has repetido 5 veces en el premium"): the old
// per-action audit-key dedup (`${AUDIT_KEY_PREFIX}${id}:${action}`) is only written to 'completed'
// AFTER buildInstantCurrent (two sequential external revalidation calls) and the Telegram/X sends
// finish -- a multi-second window. Telegram redelivers an unanswered callback_query, and each
// redelivery arriving inside that window found no 'completed' audit yet and ran the whole publish
// again independently. callback_query.id is unique per real tap and never reused by Telegram, so
// claiming it as the very first KV write -- before any slow work -- closes the race regardless of
// how long revalidation or delivery takes.
const CALLBACK_CLAIM_PREFIX='betpro:ceo:manual-live:callback-claim:v1:';
const CALLBACK_CLAIM_TTL_SECONDS=60*60*24;
const MAX_MANUAL_QUOTE_AGE_SECONDS=60;
const MIN_GLOBAL_ODDS=1.40;
const MIN_LIVE_EDGE=0.03;
const MIN_LIVE_EXPECTED_VALUE=0.05;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const X_HASHTAGS='#BetProAI #FutbolEnDirecto #ApuestasDeportivas';

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function esc(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function normalize(value){return text(value).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function stableId(value){const raw=text(value);let h=2166136261;for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(36).padStart(7,'0').slice(-7);}
async function hmac(secret,payload){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(text(secret)),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));return[...new Uint8Array(signature)].map(byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,12);}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value,ttl){await store.put(key,JSON.stringify(value),{expirationTtl:ttl});}
async function readSnapshot(store){return readJson(store,SNAPSHOT_KEY);}
function rootSnapshot(snapshot={}){return snapshot?.result&&typeof snapshot.result==='object'?snapshot.result:snapshot;}
function list(value){return Array.isArray(value)?value:[];}
function eventForFixture(snapshot={},fixtureId=''){const root=rootSnapshot(snapshot),pool=[...list(root.verifiedCandidates),...list(root.candidates),...list(root.events)];return pool.find(event=>text(event?.fixtureId)===text(fixtureId))||null;}
function compact(value,max=74){const raw=text(value).replace(/\s+/g,' ');return raw.length<=max?raw:`${raw.slice(0,max-1).trim()}…`;}
function signedPct(value,digits=1){const n=finite(value);return n===null?'—':`${n>=0?'+':''}${(n*100).toFixed(digits)}%`;}
function pct(value,digits=0){const n=finite(value);return n===null?'—':`${(n*100).toFixed(digits)}%`;}

export function manualCandidateId(fingerprint){return stableId(fingerprint);}
export function manualCandidateKey(id){return `${CANDIDATE_KEY_PREFIX}${id}`;}
export function manualPublicationBaseEligible(data={}){
  const age=finite(data?.bet365?.ageSeconds),price=finite(data?.bet365?.price);
  return Boolean(data.visible!==false&&text(data.fixtureId)&&text(data.market)&&text(data.selection)&&data?.bet365?.verified===true&&price!==null&&price>=MIN_GLOBAL_ODDS&&age!==null&&age>=0&&age<=MAX_MANUAL_QUOTE_AGE_SECONDS);
}
export async function buildManualPublishKeyboard(secret,id){
  const actions=[['p','✅ APROBAR → PREMIUM'],['g','🆓 APROBAR → GRATIS'],['x','𝕏 APROBAR → X'],['a','🚀 APROBAR → TODOS'],['d','❌ DESCARTAR'],['r','🔄 REVALIDAR AHORA']];
  const buttons=[];
  for(const [action,label] of actions){const sig=await hmac(secret,`${action}:${id}`);buttons.push({text:label,callback_data:`ceopub:${action}:${id}:${sig}`});}
  return{inline_keyboard:[[buttons[0]],[buttons[1]],[buttons[2],buttons[3]],[buttons[4],buttons[5]]]};
}
export function isManualLivePublishCallback(payload={}){return text(payload?.callback_query?.data).startsWith('ceopub:');}
export function sameMarketIdentity(current={},stored={}){return text(current.fixtureId)===text(stored.fixtureId)&&normalize(current.market)===normalize(stored.market)&&normalize(current.selection)===normalize(stored.selection)&&(finite(current.line)===finite(stored.line))&&normalize(current.period||'live')===normalize(stored.period||'live');}
export function destinations(action){return action==='g'?['free']:action==='p'?['premium']:action==='x'?['x']:action==='a'?['free','premium','x']:[];}

function marketLabel(value){return({next_goal:'Próximo gol',team_to_score:'Equipo marcará',total_goals_live:'Total goles',first_half_total_goals_live:'Goles 1ª parte',btts_live:'Ambos marcan',corners_live:'Córners',cards_live:'Tarjetas',shots_live:'Tiros',asian_handicap_live:'Hándicap asiático'})[text(value)]||text(value).replaceAll('_',' ')||'Mercado';}
function selectionLabel(data={}){const raw=text(data.selection),line=data.line!==null&&data.line!==undefined?` ${data.line}`:'';const selection=raw==='over'?'Más de':raw==='under'?'Menos de':raw==='yes'?'Sí':raw==='no'?'No':raw==='home'?(data.homeTeam||'Local'):raw==='away'?(data.awayTeam||'Visitante'):raw.replaceAll('_',' ');return`${selection}${line}`.trim();}
function availableMetric(label,value,formatter=value=>String(value)){const n=finite(value);return n===null?null:`${label} ${formatter(n)}`;}
function xReason(data={}){
  const stats=data.stats||{},home=stats.home||{},away=stats.away||{},market=text(data.market),total=(left,right)=>{const a=finite(left),b=finite(right);return a===null||b===null?null:a+b;};
  if(['total_goals_live','first_half_total_goals_live','btts_live','next_goal','team_to_score'].includes(market)){
    const parts=[availableMetric('tiros',total(home.totalShots,away.totalShots)),availableMetric('a puerta',total(home.shotsOnTarget,away.shotsOnTarget)),availableMetric('xG',total(home.xg,away.xg),n=>n.toFixed(2))].filter(Boolean);
    if(parts.length>=2)return`Ritmo: ${parts.join(' · ')}`;
  }
  if(market==='asian_handicap_live'){
    const awaySide=text(data.selection)==='away',side=awaySide?away:home,team=awaySide?data.awayTeam:data.homeTeam,parts=[availableMetric('tiros',side.totalShots),availableMetric('a puerta',side.shotsOnTarget),availableMetric('xG',side.xg,n=>n.toFixed(2))].filter(Boolean);
    if(parts.length>=2)return`${compact(team,28)}: ${parts.join(' · ')}`;
  }
  if(market==='corners_live'){
    const parts=[availableMetric('córners',total(home.corners,away.corners)),availableMetric('tiros',total(home.totalShots,away.totalShots))].filter(Boolean);if(parts.length>=2)return`Ritmo: ${parts.join(' · ')}`;
  }
  if(market==='cards_live'){
    const parts=[availableMetric('faltas',total(home.fouls,away.fouls)),availableMetric('amarillas',total(home.yellowCards,away.yellowCards))].filter(Boolean);if(parts.length>=2)return`Intensidad: ${parts.join(' · ')}`;
  }
  const thesis=compact(data.sportsEvidence?.rationale||data.sportsEvidence?.thesis,88);if(thesis&&thesis.length>=24&&!/[—]{1,}|undefined|null/i.test(thesis))return thesis;
  return'';
}
function publicTelegramText(data={}){
  const reason=xReason(data),prob=finite(data.modelProbability),ev=finite(data.expectedValue);
  return['🚨 <b>BETPRO AI · PICK LIVE</b>',`⚽ <b>${esc(data.homeTeam)} vs ${esc(data.awayTeam)}</b> · ${data.minute!==null&&data.minute!==undefined?`${data.minute}'`:'LIVE'} · ${esc(data.scoreline||'—')}`,'',`🎯 <b>${esc(marketLabel(data.market))} — ${esc(selectionLabel(data))}</b>`,`💰 <b>Bet365 @${Number(data.bet365.price).toFixed(2)}</b>`,prob!==null||ev!==null?`🔥 <b>VALUE</b>${prob!==null?` · P ${pct(prob)}`:''}${ev!==null?` · EV ${signedPct(ev)}`:''}`:null,reason?`🧠 ${esc(reason)}`:null,'','18+ · Juego responsable.'].filter(Boolean).join('\n');
}
function xCoreLines(data={},compactMode=false){
  const minute=data.minute!==null&&data.minute!==undefined?`${data.minute}'`:'LIVE',score=data.scoreline||'—',prob=finite(data.modelProbability),ev=finite(data.expectedValue),edge=finite(data.edge),fair=finite(data.fairOdds),home=compactMode?compact(data.homeTeam,30):text(data.homeTeam),away=compactMode?compact(data.awayTeam,30):text(data.awayTeam),valueParts=[prob!==null?`P ${Math.round(prob*100)}%`:null,fair!==null?`justa ${fair.toFixed(2)}`:null,edge!==null?`edge ${signedPct(edge)}`:null,ev!==null?`EV ${signedPct(ev)}`:null].filter(Boolean);
  return['🚨 PICK LIVE · BETPRO AI',`⚽ ${home} vs ${away} · ${minute} · ${score}`,`🎯 ${marketLabel(data.market)} · ${selectionLabel(data)}`,`💰 Bet365 @${Number(data.bet365.price).toFixed(2)}`,valueParts.length?`🔥 ${valueParts.join(' · ')}`:null].filter(Boolean);
}
export function xText(data={}){
  const reason=xReason(data),hashtags=X_HASHTAGS;let lines=xCoreLines(data,false),candidate=[...lines,...(reason?[`🧠 ${reason}`]:[]),hashtags].join('\n');if(candidate.length<=280)return candidate;
  lines=xCoreLines(data,true);candidate=[...lines,...(reason?[`🧠 ${compact(reason,55)}`]:[]),hashtags].join('\n');if(candidate.length<=280)return candidate;
  candidate=[...lines,hashtags].join('\n');if(candidate.length<=280)return candidate;
  const valueLine=lines.find(line=>line.startsWith('🔥 '));if(valueLine){const ev=finite(data.expectedValue),prob=finite(data.modelProbability);lines=lines.map(line=>line===valueLine?`🔥${prob!==null?` P ${Math.round(prob*100)}%`:''}${ev!==null?` · EV ${signedPct(ev)}`:''}`:line);}
  const noTags=lines.join('\n'),allowance=280-hashtags.length-1;return`${noTags.slice(0,allowance).trimEnd()}\n${hashtags}`;
}

function oddsEventIdForFixture(snapshot={},fixtureId=''){const root=rootSnapshot(snapshot),matches=list(root?.bet365Verification?.automaticFeed?.diagnostics?.matches),matched=matches.find(row=>text(row?.fixtureId)===text(fixtureId)&&row?.matched===true),event=eventForFixture(snapshot,fixtureId);return text(matched?.eventId||event?.oddsEventId||event?.bet365EventId||event?.eventId)||null;}
function storedBet365EventId(stored={}){return text(stored?.freshBet365State?.eventId||stored?.bet365EventId||stored?.oddsEventId)||null;}
function candidateFixture(stored={}){return{fixtureId:text(stored.fixtureId),homeTeam:text(stored.homeTeam),awayTeam:text(stored.awayTeam)};}
export async function resolveBet365EventId(env={},snapshot={},stored={},options={}){
  const storedId=storedBet365EventId(stored),direct=storedId||oddsEventIdForFixture(snapshot,stored.fixtureId);if(direct)return{ok:true,eventId:direct,source:storedId?'stored_candidate':'snapshot'};
  const fetchImpl=options.fetchImpl||fetch,nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),fixture=candidateFixture(stored);if(!fixture.fixtureId||!fixture.homeTeam||!fixture.awayTeam)return{ok:false,reason:'BET365_FIXTURE_IDENTITY_REQUIRED'};
  try{const fetchCatalog=options.fetchLiveCatalog||oddsApiIoLiveAdapter.fetchLiveCatalog,matchEvent=options.matchLiveEvent||oddsApiIoLiveAdapter.matchLiveEvent,catalog=await fetchCatalog(env,fetchImpl,nowMs,[fixture]),matched=matchEvent(fixture,list(catalog?.events));if(matched?.matched!==true||!text(matched?.event?.id))return{ok:false,reason:matched?.reason||'BET365_LIVE_EVENT_NOT_FOUND',catalogDiagnostics:{events:list(catalog?.events).length,suppressed:catalog?.suppressed===true,cooldown:catalog?.cooldown||null}};return{ok:true,eventId:text(matched.event.id),source:'live_catalog_recovery',matchStrategy:matched.strategy||null,matchScore:finite(matched.score)};}catch(error){return{ok:false,reason:/429|rate.?limit/i.test(text(error?.message||error))?'ODDS_API_IO_RATE_LIMITED':'BET365_EVENT_ID_RECOVERY_FAILED',detail:text(error?.message||error).slice(0,180)};}
}
function quoteAgeSeconds(quote={},nowMs=Date.now()){const parsed=Date.parse(text(quote?.timestamp||quote?.quoteTimestamp));return Number.isFinite(parsed)?Math.max(0,Math.floor((nowMs-parsed)/1000)):null;}
export function exactFreshBet365Quote(payload={},stored={},nowMs=Date.now()){const market=liveQuoteNormalizer.candidateMarket(stored),selection=liveQuoteNormalizer.canonicalSelection(stored.selection),line=finite(stored.line),period=liveQuoteNormalizer.canonicalPeriod(stored.period)||'live';return liveQuoteNormalizer.normalizeBet365LiveQuotes(payload,nowMs).filter(quote=>quote.market===market&&quote.selection===selection&&(line===null||finite(quote.line)===line)&&(liveQuoteNormalizer.canonicalPeriod(quote.period)||'live')===period).sort((a,b)=>Date.parse(b.timestamp||0)-Date.parse(a.timestamp||0))[0]||null;}
export async function revalidateFreshBet365(env={},snapshot={},stored={},options={}){
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),fetchImpl=options.fetchImpl||fetch,resolver=options.resolveBet365EventId||resolveBet365EventId,resolved=await resolver(env,snapshot,stored,{...options,fetchImpl,nowMs});if(resolved?.ok!==true)return{ok:false,reason:resolved?.reason||'BET365_EVENT_ID_REQUIRED',eventResolution:resolved};const key=text(env.BETPRO_ODDS_API_IO_KEY);if(!key)return{ok:false,reason:'BET365_PROVIDER_NOT_CONFIGURED'};if(!options.ignoreCooldown&&oddsApiIoLiveAdapter?.readCooldown){const cooldown=await oddsApiIoLiveAdapter.readCooldown(env,nowMs);if(cooldown)return{ok:false,reason:'ODDS_API_IO_RATE_LIMITED',cooldown};}
  const url=new URL('https://api.odds-api.io/v3/odds');url.searchParams.set('apiKey',key);url.searchParams.set('eventId',resolved.eventId);url.searchParams.set('bookmakers','Bet365');
  try{const response=await fetchImpl(url.toString(),{headers:{accept:'application/json'}});let payload=null;try{payload=await response.json();}catch{}if(!response.ok)return{ok:false,reason:`BET365_REVALIDATION_HTTP_${response.status}`};const quote=exactFreshBet365Quote(payload,stored,nowMs);if(!quote)return{ok:false,reason:'EXACT_FRESH_BET365_QUOTE_REQUIRED'};const ageSeconds=quoteAgeSeconds(quote,nowMs),price=finite(quote.decimalOdd??quote.price);if(price===null||price<=1||ageSeconds===null||ageSeconds>MAX_MANUAL_QUOTE_AGE_SECONDS)return{ok:false,reason:'EXACT_FRESH_BET365_QUOTE_REQUIRED'};if(price<MIN_GLOBAL_ODDS)return{ok:false,reason:'MINIMUM_ODDS_1_40_REQUIRED',price,minimumOdds:MIN_GLOBAL_ODDS};const probability=finite(stored.modelProbability);if(probability===null||probability<=0||probability>=1)return{ok:false,reason:'MODEL_PROBABILITY_REQUIRED'};const impliedProbability=1/price,edge=probability-impliedProbability,expectedValue=(probability*price)-1;if(edge<MIN_LIVE_EDGE)return{ok:false,reason:'MINIMUM_LIVE_EDGE_REQUIRED',price,edge,expectedValue};if(expectedValue<MIN_LIVE_EXPECTED_VALUE)return{ok:false,reason:'MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED',price,edge,expectedValue};return{ok:true,eventId:resolved.eventId,eventResolutionSource:resolved.source,quote,price,timestamp:text(quote.timestamp||quote.quoteTimestamp)||new Date(nowMs).toISOString(),ageSeconds,impliedProbability,edge,expectedValue,fairOdds:1/probability,checkedAt:new Date(nowMs).toISOString()};}catch(error){return{ok:false,reason:'BET365_REVALIDATION_FAILED',detail:text(error?.message||error).slice(0,180)};}
}
export async function buildInstantCurrent(env={},snapshot={},stored={},options={}){
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),snapshotCurrent=snapshot?summarizeLiveCandidateSnapshot(snapshot,env,nowMs):null,usableSnapshot=snapshotCurrent&&sameMarketIdentity(snapshotCurrent,stored)?snapshotCurrent:null,fixtureRevalidator=options.fixtureRevalidator||revalidateLiveFixtureBeforeTelegram,bet365Revalidator=options.bet365Revalidator||revalidateFreshBet365;const [fixture,bet365]=await Promise.all([fixtureRevalidator(env,stored,{...options,nowMs}),bet365Revalidator(env,snapshot,stored,{...options,nowMs})]);if(fixture?.aligned!==true)return{ok:false,reason:fixture?.reason||'LIVE_STATE_REVALIDATION_REQUIRED',fixture,bet365};if(bet365?.ok!==true)return{ok:false,reason:bet365?.reason||'EXACT_FRESH_BET365_QUOTE_REQUIRED',fixture,bet365};const base=usableSnapshot?{...stored,...usableSnapshot}:{...stored};const current={...base,visible:true,fixtureId:text(stored.fixtureId),market:text(stored.market),selection:text(stored.selection),line:stored.line??null,period:text(stored.period)||'live',minute:fixture.minute??base.minute,scoreline:fixture.scoreline||base.scoreline,bet365:{verified:true,price:bet365.price,timestamp:bet365.timestamp,ageSeconds:bet365.ageSeconds},impliedProbability:bet365.impliedProbability,edge:bet365.edge,expectedValue:bet365.expectedValue,fairOdds:bet365.fairOdds,revalidatedAt:new Date(nowMs).toISOString(),freshLiveState:{checkedAt:fixture.checkedAt,status:fixture.status,source:'api-football-click-revalidation'},freshBet365State:{checkedAt:bet365.checkedAt,eventId:bet365.eventId,source:'odds-api-io-click-revalidation',eventResolutionSource:bet365.eventResolutionSource||null}};return manualPublicationBaseEligible(current)?{ok:true,current,fixture,bet365,snapshotIndependent:!usableSnapshot}:{ok:false,reason:'INSTANT_REVALIDATED_CANDIDATE_NOT_ELIGIBLE',fixture,bet365};
}

async function telegramSend(fetchImpl,token,chatId,message){const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});let body={};try{body=await response.json();}catch{}const errorCode=Number(body?.error_code);return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,httpStatus:response.status,errorCode:Number.isFinite(errorCode)?errorCode:null,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};}
async function answerCallback(fetchImpl,credentials,query,message,alert=false){if(!credentials?.token||!query?.id)return;await fetchImpl(`https://api.telegram.org/bot${credentials.token}/answerCallbackQuery`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({callback_query_id:query.id,text:message.slice(0,190),show_alert:alert})}).catch(()=>null);}
function friendlyTelegramFailure(result={}){if(result.channel==='X')return`X: ${compact(result.error||result.reason||'fallo de publicación',70)}`;const reason=text(result.reason||result.blockers?.[0]),attempts=list(result.attempts),last=attempts[attempts.length-1]||{},description=text(last.error||result.error).toLowerCase(),label=result.channel==='free'?'Gratis':'Premium';if(reason.includes('FREE_TELEGRAM_CHAT_REQUIRED'))return'Gratis: destino no configurado';if(reason.includes('PREMIUM_TELEGRAM_CHAT_REQUIRED'))return'Premium: destino no configurado';if(reason.includes('TELEGRAM_BOT_TOKEN_REQUIRED'))return`${label}: bot no configurado`;if(description.includes('chat not found'))return`${label}: canal no encontrado`;if(description.includes('not enough rights')||description.includes('forbidden')||description.includes('not a member')||description.includes('bot was blocked'))return`${label}: el bot no tiene permiso`;if(last.errorCode===401||last.httpStatus===401)return`${label}: token del bot no autorizado`;return`${label}: ${compact(last.error||reason||'fallo de Telegram',70)}`;}
async function sendPublicTelegram(env,channel,message,fetchImpl){const destination=resolvePublicTelegramDestination(env,channel);if(!destination.ok)return{ok:false,channel,reason:destination.reason,blockers:[destination.reason],chatIdSource:destination.chatIdSource||null,tokenSources:destination.tokenSources||[],externalEffectsExecuted:false,attempts:[]};const attempts=[];for(const credential of destination.credentials){const result=await telegramSend(fetchImpl,credential.token,destination.chatId,message);attempts.push({source:credential.source,chatIdSource:destination.chatIdSource,ok:result.ok===true,httpStatus:result.httpStatus??null,errorCode:result.errorCode??null,error:result.error??null});if(result.ok)return{ok:true,channel,messageId:result.messageId,tokenSource:credential.source,chatIdSource:destination.chatIdSource,externalEffectsExecuted:true,attempts};}return{ok:false,channel,reason:'TELEGRAM_SEND_FAILED',blockers:['TELEGRAM_SEND_FAILED'],chatIdSource:destination.chatIdSource,externalEffectsExecuted:false,attempts};}
// 2026-09-13 (real CEO report: "en Twitter 4 veces el mismo pick subido"): this was the one of
// three X-publish call sites with NO idempotency guard at all -- a double Telegram callback
// delivery (common; Telegram redelivers if the bot doesn't answer fast enough) or the automatic
// live-direct-publication cron reaching the same underlying shadow record around the same time
// could each post the exact same real pick to X with nothing to stop it. shadowRecordId (carried
// through from the stored manual candidate, see manualCandidate() in shadow-live-review-telegram.js)
// is the same real identity the other two X-publish paths already key their own locks on, so
// checking/claiming it here closes the cross-path duplicate hole without touching the manual
// candidate's own fingerprint-based id (used only for the Telegram button signature, never a
// stable pick identity).
async function publishXInstant(data={},query={},id='',env={},fetchImpl=fetch){const startedAtMs=Date.now(),recordId=text(data.shadowRecordId);if(recordId){const locked=await readXPublicationLock(env,recordId);if(locked)return{ok:true,skipped:true,duplicate:true,idempotent:true,reason:'X_ALREADY_PUBLISHED_VIA_ANOTHER_PATH',postId:locked.postId||null,content:xText(data),publishLatencyMs:Date.now()-startedAtMs,publishedAt:null};}const content=xText(data),result=await publishApprovedXPost({state:'CEO_MANUAL_OVERRIDE',humanReviewApproved:true,approvedBy:'CEO_MANUAL_OVERRIDE',approvalReference:`telegram:${query?.id||id}`,evidenceReference:`${SNAPSHOT_KEY}:${data.fixtureId}:${data.freshBet365State?.checkedAt||data.bet365?.timestamp}`,content,externalEffectsExecuted:false},env,{fetchImpl});if(result?.ok&&result.postId&&recordId)await writeXPublicationLock(env,recordId,{postId:result.postId,publishedAt:new Date().toISOString(),source:'manual_live_publish_button'});return{...result,content,publishLatencyMs:Date.now()-startedAtMs,publishedAt:result?.ok===true?new Date().toISOString():null};}
function auditContext(stored={},current={},query={},action='',destinationsList=[]){return{approvalMode:'CEO_MANUAL_OVERRIDE',approvedBy:'CEO',action,destinations:destinationsList,callback:{chatId:text(query?.message?.chat?.id),userId:text(query?.from?.id),messageId:query?.message?.message_id??null},automatedGate:{passed:stored.previewGatePassed===true,blocker:stored.blocker||null},automaticChecks:Array.isArray(stored.checks)?stored.checks:[],automaticPassedFilters:Array.isArray(stored.passedFilters)?stored.passedFilters:[],automaticFailedFilters:Array.isArray(stored.failedFilters)?stored.failedFilters:[],automaticPendingFilters:Array.isArray(stored.pendingFilters)?stored.pendingFilters:[],snapshotAt:current.snapshotAt||stored.snapshotAt||null,fixtureId:current.fixtureId||stored.fixtureId,market:current.market||stored.market,selection:current.selection||stored.selection,line:current.line??stored.line,period:current.period||stored.period,bet365:{price:current?.bet365?.price??stored?.bet365?.price,timestamp:current?.bet365?.timestamp??stored?.bet365?.timestamp,ageSeconds:current?.bet365?.ageSeconds??stored?.bet365?.ageSeconds}};}
// 2026-09-13 (real CEO report: "no has enviado el veredicto de los picks"): this manual-approve
// flow only ever wrote its delivery receipts to its own AUDIT_KEY_PREFIX blob, never to the actual
// Shadow Ledger record (betpro:shadow:picks:<recordId>) that automatic-shadow-settlement.js reads
// successfulTelegramDeliveries()/originalXPublication() from. A pick approved through these
// Telegram buttons therefore had NO_ORIGINAL_PUBLIC_DESTINATION / NO_ORIGINAL_X_PUBLICATION forever
// -- settlement silently reported "completed" with nothing ever actually sent. Persisting the real
// receipts onto the Shadow Ledger record itself is what makes the verdict deliverable at all.
async function persistShadowDeliveryReceipt(store,shadowRecordId='',telegramResults=[],xResult=null){
  const recordId=text(shadowRecordId);if(!store?.get||!store?.put||!recordId)return;
  const key=`betpro:shadow:picks:${recordId}`;let raw;try{raw=await store.get(key);}catch{return;}if(!raw)return;
  let record;try{record=JSON.parse(raw);}catch{return;}
  const newFanout=telegramResults.filter(item=>item?.ok===true&&item?.channel).map(item=>({channel:item.channel,ok:true,messageId:item.messageId??null,tokenSource:item.tokenSource||null,chatIdSource:item.chatIdSource||null,publishedAt:new Date().toISOString()}));
  const existingFanout=Array.isArray(record?.delivery?.publicFanout)?record.delivery.publicFanout:[];
  const xDelivery=xResult?.ok===true?{ok:true,sent:true,postId:xResult.postId||null,publishedAt:new Date().toISOString()}:record.x;
  const updated={...record,delivery:{...(record.delivery||{}),publicFanout:[...existingFanout,...newFanout]},publicationDelivery:{...(record.publicationDelivery||{}),telegram:[...(Array.isArray(record?.publicationDelivery?.telegram)?record.publicationDelivery.telegram:[]),...newFanout],x:xDelivery},x:xDelivery};
  try{await store.put(key,JSON.stringify(updated));}catch{}
}

export async function handleManualLivePublishCallback(request,env={},options={}){
  let payload=null;try{payload=await request.clone().json();}catch{return json({ok:false,error:'INVALID_TELEGRAM_CALLBACK'},400);}const query=payload?.callback_query,data=text(query?.data),parts=data.split(':');if(parts.length!==4||parts[0]!=='ceopub')return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_CALLBACK'},400);const[,action,id,signature]=parts,allowedActions=new Set(['g','p','x','a','d','r']);if(!allowedActions.has(action))return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_ACTION'},400);const credentials=privateReviewTelegramCredentialPairs(env).find(pair=>text(pair.chatId)===text(query?.message?.chat?.id));if(!credentials)return json({ok:false,error:'PRIVATE_CEO_CHAT_REQUIRED'},403);const expected=await hmac(env.BETPRO_ADMIN_TOKEN,`${action}:${id}`);if(!sameText(signature,expected))return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_SIGNATURE'},403);const store=env.LIVE_KV;if(!store?.get||!store?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},503);const stored=await readJson(store,manualCandidateKey(id));if(!stored){await answerCallback(options.fetchImpl||fetch,credentials,query,'Candidato caducado; espera al siguiente LIVE.',true);return json({ok:false,error:'CEO_MANUAL_CANDIDATE_EXPIRED'},410);}const fetchImpl=options.fetchImpl||fetch;
  const callbackQueryId=text(query?.id);
  if(callbackQueryId){const claimKey=`${CALLBACK_CLAIM_PREFIX}${callbackQueryId}`,alreadyClaimed=await readJson(store,claimKey);if(alreadyClaimed){await answerCallback(fetchImpl,credentials,query,'Ya se está procesando esta pulsación; no se duplicará.',false);return json({ok:true,duplicate:true,reason:'CALLBACK_ALREADY_CLAIMED',externalEffectsExecuted:false});}await writeJson(store,claimKey,{claimedAt:new Date().toISOString(),action,id},CALLBACK_CLAIM_TTL_SECONDS);}
  if(action==='d'){const discardedAt=new Date().toISOString(),auditKey=`${AUDIT_KEY_PREFIX}${id}:discard`,audit={status:'discarded',discardedAt,...auditContext(stored,stored,query,'discard',[]),externalEffectsExecuted:false};await writeJson(store,auditKey,audit,AUDIT_TTL_SECONDS);await answerCallback(fetchImpl,credentials,query,'Descartado. No se publicó nada.',false);return json({ok:true,discarded:true,auditKey,externalEffectsExecuted:false});}
  const snapshot=await readSnapshot(store),instant=await buildInstantCurrent(env,snapshot,stored,{...options,fetchImpl,nowMs:Date.now()});if(instant?.ok!==true){await answerCallback(fetchImpl,credentials,query,`No publicado: ${text(instant?.reason||'revalidación LIVE fallida').replaceAll('_',' ').toLowerCase()}.`,true);return json({ok:false,blocked:true,error:instant?.reason||'INSTANT_LIVE_REVALIDATION_REQUIRED',revalidation:instant,externalEffectsExecuted:false},409);}const current=instant.current;
  if(action==='r'){const refreshed={...stored,...current,fixtureDetails:stored.fixtureDetails,stats:stored.stats,sportsEvidence:stored.sportsEvidence,marketEvidence:stored.marketEvidence,historicalEvidence:stored.historicalEvidence,liveIncidents:stored.liveIncidents,checks:stored.checks,passedFilters:stored.passedFilters,failedFilters:stored.failedFilters,pendingFilters:stored.pendingFilters};await writeJson(store,manualCandidateKey(id),refreshed,CANDIDATE_TTL_SECONDS);await answerCallback(fetchImpl,credentials,query,`Revalidado · ${current.minute}' · ${current.scoreline} · Bet365 ${Number(current.bet365.price).toFixed(2)} · EV ${(current.expectedValue*100).toFixed(1)}%.`,false);return json({ok:true,revalidated:true,snapshotIndependent:instant.snapshotIndependent===true,freshFixture:true,freshExactBet365:true,priceUpdated:finite(stored?.bet365?.price)!==finite(current?.bet365?.price),externalEffectsExecuted:false});}
  const targetDestinations=destinations(action);if(!targetDestinations.length)return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_ACTION'},400);const auditKey=`${AUDIT_KEY_PREFIX}${id}:${action}`,existing=await readJson(store,auditKey);if(existing?.status==='completed'){await answerCallback(fetchImpl,credentials,query,'Ya ejecutado; no se duplicará.',false);return json({ok:true,duplicate:true,audit:existing});}const clickedAt=new Date().toISOString(),clickedAtMs=Date.now(),auditBase={status:'in_progress',clickedAt,id,...auditContext(stored,current,query,action,targetDestinations),revalidation:{fixtureLive:true,fixtureExact:true,marketExact:true,selectionExact:true,bet365Exact:true,bet365Fresh:true,snapshotIndependent:instant.snapshotIndependent===true,displayedPriceChanged:finite(stored?.bet365?.price)!==finite(current?.bet365?.price),checkedAt:current.freshBet365State?.checkedAt||clickedAt}};await writeJson(store,auditKey,auditBase,AUDIT_TTL_SECONDS);
  const telegramMessage=publicTelegramText(current),tasks=[];if(targetDestinations.includes('free'))tasks.push(sendPublicTelegram(env,'free',telegramMessage,fetchImpl));if(targetDestinations.includes('premium'))tasks.push(sendPublicTelegram(env,'premium',telegramMessage,fetchImpl));if(targetDestinations.includes('x'))tasks.push(publishXInstant(current,query,id,env,fetchImpl));const results=await Promise.all(tasks),ok=results.length===targetDestinations.length&&results.every(result=>result?.ok===true),completedAt=new Date().toISOString(),xResult=results.find(result=>result?.channel==='X')||null,audit={...auditBase,status:ok?'completed':'partial_failure',completedAt,totalCallbackLatencyMs:Date.now()-clickedAtMs,xPublishLatencyMs:xResult?.publishLatencyMs??null,xPostId:xResult?.postId??null,results};await writeJson(store,auditKey,audit,AUDIT_TTL_SECONDS);await persistShadowDeliveryReceipt(store,stored.shadowRecordId,results.filter(result=>result?.channel==='free'||result?.channel==='premium'),xResult);const failed=results.filter(result=>result?.ok!==true),failureText=failed.map(friendlyTelegramFailure).filter(Boolean).join(' · ');await answerCallback(fetchImpl,credentials,query,ok?(xResult?.ok?`Publicado · X ${xResult.postId} · ${xResult.publishLatencyMs}ms.`:'Publicado correctamente.'):`No completado. ${failureText||'Revisa el destino que falló.'}`,!ok);return json({ok,approvalMode:'CEO_MANUAL_OVERRIDE',snapshotIndependent:instant.snapshotIndependent===true,fixtureLiveRevalidated:true,freshExactBet365Revalidated:true,displayedPriceChanged:auditBase.revalidation.displayedPriceChanged,totalCallbackLatencyMs:audit.totalCallbackLatencyMs,xPublishLatencyMs:audit.xPublishLatencyMs,xPostId:audit.xPostId,results,auditKey,externalEffectsExecuted:results.some(result=>result?.externalEffectsExecuted===true)},ok?200:502);
}

export{CANDIDATE_KEY_PREFIX,AUDIT_KEY_PREFIX,CANDIDATE_TTL_SECONDS,AUDIT_TTL_SECONDS,MAX_MANUAL_QUOTE_AGE_SECONDS,MIN_GLOBAL_ODDS,MIN_LIVE_EDGE,MIN_LIVE_EXPECTED_VALUE,X_HASHTAGS,oddsEventIdForFixture,publicTelegramText,xReason};
export default{buildManualPublishKeyboard,handleManualLivePublishCallback,isManualLivePublishCallback,manualPublicationBaseEligible,manualCandidateId,manualCandidateKey};
