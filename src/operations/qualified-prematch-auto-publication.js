import {telegramTokenCandidates,publicTelegramChat,recoverPublicTelegramChat,ensureDailyPickNumber} from './live-telegram-fanout.js';
import {publishApprovedXPost} from '../marketing/x-controlled-publisher.js';
import {teamTag,competitionTag} from '../distribution/pick-distribution-staging.js';
import {localizeKickoff} from '../editorial/kickoff-localization.js';
import {detectRapidSport,rapidSportEmoji} from '../editorial/rapid-sports-presentation.js';
import {friendlyMarketLabel,friendlySelectionLabel} from '../editorial/pick-friendly-labels.js';
import {keyEvidence,mainRisk} from './private-telegram-pick-admin.js';
import {verifyExactBet365Quote} from './bet365-exact-quote-gate.js';
import {verifyRapidSportsExactBet365Quote} from './rapid-sports-exact-quote-gate.js';
import {rapidSportFamily} from './automatic-shadow-settlement.js';

const POLICY_ID='QUALIFIED_PREMATCH_AUTO_PUBLICATION_2026_09_12';
const SHADOW_PREFIX='betpro:shadow:picks:';
const STATUS_KEY='operations:qualified-prematch-auto-publication:last:v2';
const MIN_ODDS=1.40;
const MAX_AGE_SECONDS=900;
const FREE_MIN_PROBABILITY=0.62;
// 2026-09-13 (explicit CEO order: "prematch 2 máximo en twitter-gratis y live 2-3"): prematch's
// free/hook tier is capped separately and lower than live's (live-direct-publication-policy.js
// keeps its own FREE_DAILY_MAX=3) -- everything past this cap still gets the unconditional
// premium Telegram send above, only the free Telegram/X mirror is capped here.
const FREE_DAILY_MAX=2;
const DELIVERY_TTL=60*60*24*30;
const ANALYSIS_ONLY=/(^|\s)(ml|moneyline|match winner|winner|1x2|h2h|result|resultado)(\s|$)/i;

const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const safe=v=>text(v).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');
const nonEmptyObject=v=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length);
function madridDay(value=Date.now()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));const get=t=>parts.find(p=>p.type===t)?.value||'';return `${get('year')}-${get('month')}-${get('day')}`;}
function isLive(record={}){const p=record.publication||{};return p.live===true||text(p.status).toLowerCase().includes('live');}
function ageSeconds(record={},nowMs=Date.now()){const ts=Date.parse(record.observedAt||record?.publication?.observedAt||'');return Number.isFinite(ts)?Math.max(0,(nowMs-ts)/1000):Infinity;}
function evidenceReady(record={}){const e=record?.publication?.evidence||{};return nonEmptyObject(e.historical)&&nonEmptyObject(e.sporting)&&nonEmptyObject(e.market);}
function sportBucket(record={}){const p=record.publication||{},raw=`${text(record.sport)} ${text(p.sport)} ${text(record.category)} ${text(p.category)} ${text(p.competition)} ${text(record.competition)}`.toLowerCase();if(/table\s*tennis|tenis\s*de\s*mesa|ping\s*pong|tt\b/.test(raw))return'TABLE_TENNIS';if(/esport|counter.?strike|cs2|league of legends|dota|valorant|lol\b/.test(raw))return'ESPORTS';if(/football|soccer|futbol|fútbol/.test(raw))return'FOOTBALL';return'OTHER';}
function publicationBlockers(record={},nowMs=Date.now()){
  const p=record.publication||{},odds=num(record.odds??p.odds),prob=num(p.modelProbability),ev=num(p.expectedValue),edge=num(p.edge),blockers=[];
  if(isLive(record))blockers.push('PREMATCH_ONLY_POLICY');
  if(record.state!=='SHADOW_PENDING_HUMAN_REVIEW')blockers.push('PENDING_SHADOW_REQUIRED');
  if(ANALYSIS_ONLY.test(`${text(record.market)} ${text(p.market)}`))blockers.push('MATCH_WINNER_ANALYSIS_ONLY_POLICY');
  if(p.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(p.committeeApproved!==true||p?.committee?.approved===false||(Array.isArray(p?.committee?.vetoes)&&p.committee.vetoes.length))blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(odds===null||odds<MIN_ODDS)blockers.push('MINIMUM_ODDS_1_40_REQUIRED');
  if(prob===null||prob<=0.50)blockers.push('MODEL_PROBABILITY_NOT_ABOVE_50');
  if(edge===null||edge<=0)blockers.push('POSITIVE_EDGE_REQUIRED');
  if(ev===null||ev<=0)blockers.push('POSITIVE_EV_REQUIRED');
  const age=ageSeconds(record,nowMs);if(!Number.isFinite(age)||age>MAX_AGE_SECONDS)blockers.push('PREMATCH_QUOTE_STALE');
  if(!evidenceReady(record))blockers.push('COMPLETE_EVIDENCE_REQUIRED');
  if(!text(p.homeTeam)||!text(p.awayTeam)||!text(p.market)||!text(p.selection))blockers.push('PUBLICATION_IDENTITY_INCOMPLETE');
  const kickoff=Date.parse(p.kickoff||'');if(!Number.isFinite(kickoff)||kickoff<=nowMs)blockers.push('FUTURE_KICKOFF_REQUIRED');
  return [...new Set(blockers)];
}
function htmlEscape(v){return text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
// 2026-09-14 (real CEO report on the Independiente vs San Lorenzo pick: "está mal si lees pone
// under y over encima no queda claro"): both messages used to show the raw internal market code
// verbatim (e.g. "total_goals_over_2_5" -- a taxonomy alias that always keeps the word "over" in
// its name even though it covers BOTH over and under bets; see prematch-market-taxonomy.js's
// FAMILY_ALIASES, which canonicalizes it to plain "total_goals" everywhere else) next to the real
// selection ("under 2.5") -- producing a message that visibly contradicts itself. The market name
// must never carry a direction; only the selection does. friendlyMarketLabel/friendlySelectionLabel
// (../editorial/pick-friendly-labels.js) are the one shared dictionary every public and private pick
// message now uses, so this fix (and its translation) can never drift out of sync with the others.
// 2026-09-14 (real CEO report: "aparecen los picks sin la hora y fecha del evento"): the kickoff
// was already captured on every record (publicationSnapshot() in shadow-pick-ledger.js) but never
// rendered here -- a PREMATCH pick with no date/time is meaningless to act on. localizeKickoff is
// the same already-tested helper private-telegram-pick-admin.js uses, so both prematch surfaces
// render the kickoff identically.
function kickoffLine(p={}){
  if(!text(p.kickoff))return null;
  const localized=localizeKickoff(p.kickoff,p.venueTimeZone);
  if(!localized.ok)return null;
  return `🕒 ${localized.madrid} (hora España)`;
}
// 2026-09-14 (real CEO report: "mandas picks como ahora que pone 6 pick del día, y es para
// mañana hay que diferenciar"): prematch picks are published hours or even a day ahead of
// kickoff, so a fixed "DEL DÍA" label was frequently wrong -- pick #6 could be tagged "del día"
// while the actual match it describes doesn't kick off until tomorrow. Compare the match's own
// Madrid calendar day against the Madrid calendar day the message is being sent on, so the label
// always names the day the pick is actually FOR.
function pickDayLabel(kickoff,nowMs=Date.now()){
  const kickoffMs=Date.parse(text(kickoff)||'');
  if(!Number.isFinite(kickoffMs))return'DEL DÍA';
  const matchDay=madridDay(kickoffMs),today=madridDay(nowMs);
  if(matchDay===today)return'DEL DÍA';
  const diffDays=Math.round((Date.parse(`${matchDay}T00:00:00Z`)-Date.parse(`${today}T00:00:00Z`))/86400000);
  return diffDays===1?'DE MAÑANA':'DE PRÓXIMOS DÍAS';
}
// 2026-09-15 (real CEO report, table tennis AND football pick #4 alike: "no veo muy claro e
// identificado las explicaciones viene todo junto y mezclado" / "no claro y conciso, separado y
// bien explicado"). This message used to dump the raw `sportsThesis` -- a single dense run-on
// paragraph built upstream (committeeFor() in rapid-sports-private-review.js for table
// tennis/esports, sporting-probability-model-base.js for football) that mixes teams, market,
// odds, probability, sample size and methodology into one unbroken sentence -- as one line. Every
// other field it repeated (teams, market, odds, probability) was already shown above it, clearly
// labeled; only the actual reasoning and the risk were new information, buried inside the blob.
// keyEvidence()/mainRisk() (private-telegram-pick-admin.js) already solve exactly this for the
// private "PICK APROBADO"/"REVISIÓN FINAL" messages -- reusing them here gives the public
// prematch message the same clearly separated, labeled sections instead of inventing a second
// formatting scheme.
function telegramText(record,pickNumber,nowMs=Date.now()){const p=record.publication||{},sport=detectRapidSport(p),odds=num(record.odds??p.odds),prob=num(p.modelProbability),selection=friendlySelectionLabel(p),kickoff=kickoffLine(p),evidence=keyEvidence(p),risk=mainRisk(p);return [
  '🚨 <b>BETPRO AI — PICK PREMATCH</b>',`📌 <b>PICK #${pickNumber} ${pickDayLabel(p.kickoff,nowMs)}</b>`,'',
  `${rapidSportEmoji(sport)} <b>${htmlEscape(p.homeTeam)} vs ${htmlEscape(p.awayTeam)}</b>`,p.competition?`🏆 ${htmlEscape(p.competition)}`:null,kickoff?`<b>${htmlEscape(kickoff)}</b>`:null,'',
  `🎯 <b>${htmlEscape(friendlyMarketLabel(p.market,p))}</b>`,`<b>Selección:</b> ${htmlEscape(selection)}`,odds?`💰 <b>Bet365:</b> ${odds.toFixed(2)}`:null,prob?`🧠 <b>Probabilidad BetPro:</b> ${(prob*100).toFixed(1)}%`:null,'',
  ...(evidence.length?['✅ <b>POR QUÉ NOS GUSTA</b>',...evidence,'']:[]),
  ...(risk?['⚠️ <b>RIESGO PRINCIPAL</b>',htmlEscape(risk),'']:[]),
  '✅ Bet365 verificada · Evidencia histórica/deportiva/mercado · Comité sin vetos','⚠️ Ningún pronóstico garantiza el resultado. Juego responsable.'
].filter(v=>v!==null).join('\n');}
function xText(record,pickNumber,nowMs=Date.now()){const p=record.publication||{},sport=detectRapidSport(p),odds=num(record.odds??p.odds),prob=num(p.modelProbability),selection=friendlySelectionLabel(p),kickoff=kickoffLine(p),tags=[teamTag(p.homeTeam),teamTag(p.awayTeam),competitionTag(p.competition),'#Bet365','#ApuestasDeportivas','#BetProAI'].filter(Boolean),suffix=`\n${[...new Set(tags)].join(' ')}`,core=[`🚨 PICK PREMATCH · BETPRO AI · #${pickNumber} ${pickDayLabel(p.kickoff,nowMs)}`,`${rapidSportEmoji(sport)} ${text(p.homeTeam)} vs ${text(p.awayTeam)}`,p.competition?`🏆 ${text(p.competition)}`:null,kickoff,`🎯 ${friendlyMarketLabel(p.market,p)} · ${selection}`,odds?`💰 Bet365 @${odds.toFixed(2)}`:null,prob?`🧠 Prob. BetPro ${(prob*100).toFixed(1)}%`:null].filter(Boolean).join('\n'),room=Math.max(0,280-suffix.length),trimmed=core.length<=room?core:`${core.slice(0,Math.max(0,room-1)).trim()}…`;return `${trimmed}${suffix}`;}
async function resolveChat(env,channel){let chat=publicTelegramChat(env,channel);if(!chat?.ok){const recovered=await recoverPublicTelegramChat(env,channel);if(recovered?.ok)chat=recovered;}return chat;}
async function sendTelegram(env,channel,message,recordId,nowMs){const key=`betpro:telegram:prematch-auto:${channel}:${safe(recordId)}`,existing=await env.LIVE_KV.get(key);if(existing){let saved={};try{saved=JSON.parse(existing);}catch{}return{ok:true,channel,duplicate:true,...saved};}const chat=await resolveChat(env,channel);if(!chat?.ok||!text(chat.chatId))return{ok:false,channel,error:`${channel.toUpperCase()}_TELEGRAM_CHAT_REQUIRED`};const creds=telegramTokenCandidates(env,channel);if(!creds.length)return{ok:false,channel,error:'TELEGRAM_BOT_TOKEN_REQUIRED'};let last=null;for(const cred of creds){const response=await fetch(`https://api.telegram.org/bot${cred.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});let body={};try{body=await response.json();}catch{}if(response.ok&&body?.ok===true&&body?.result?.message_id!==undefined){const receipt={messageId:body.result.message_id,chatId:text(body?.result?.chat?.id||chat.chatId),publishedAt:new Date(nowMs).toISOString(),tokenSource:cred.source};await env.LIVE_KV.put(key,JSON.stringify(receipt),{expirationTtl:DELIVERY_TTL});return{ok:true,channel,duplicate:false,...receipt};}last={status:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};}return{ok:false,channel,...last};}
async function freeState(env,nowMs){const day=madridDay(nowMs),key=`betpro:telegram:prematch-free-daily:${day}`,raw=await env.LIVE_KV.get(key);let parsed={};try{parsed=raw?JSON.parse(raw):{};}catch{}return{day,key,count:Number(parsed.count)||0,fingerprints:Array.isArray(parsed.fingerprints)?parsed.fingerprints:[]};}
async function reserveFree(env,recordId,nowMs){const state=await freeState(env,nowMs),fp=safe(recordId);if(state.fingerprints.includes(fp))return{...state,fp,allowed:true,duplicate:true};if(state.count>=FREE_DAILY_MAX)return{...state,fp,allowed:false,duplicate:false};return{...state,fp,allowed:true,duplicate:false};}
async function commitFree(env,state,nowMs){if(state.duplicate)return;const fingerprints=[...new Set([...state.fingerprints,state.fp])];await env.LIVE_KV.put(state.key,JSON.stringify({day:state.day,count:fingerprints.length,fingerprints,updatedAt:new Date(nowMs).toISOString()}),{expirationTtl:172800});}
async function sendX(env,record,pickNumber,nowMs){const key=`betpro:x:prematch-auto:${safe(record.recordId)}`,existing=await env.LIVE_KV.get(key);if(existing){let saved={};try{saved=JSON.parse(existing);}catch{}return{ok:true,duplicate:true,...saved};}const result=await publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:POLICY_ID,content:xText(record,pickNumber,nowMs),evidenceReference:text(record?.publication?.evidenceReference||record.evidenceHash||record.recordId),externalEffectsExecuted:false},{...env,BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true'});if(result?.ok&&result.postId){const saved={postId:result.postId,publishedAt:new Date(nowMs).toISOString()};await env.LIVE_KV.put(key,JSON.stringify(saved),{expirationTtl:DELIVERY_TTL});return{...result,...saved};}return result;}
// 2026-09-16 (real CEO forensic report, P0: "Bunyodkor vs Lokomotiv Tashkent... Bet365 verificada"
// published at ~2.08/2.075 but the CEO could not find that match or that price live on Bet365
// España; a separate table-tennis pick the same week published "Bet365 Under 92.5" while the CEO
// observed 77.5 live). Root cause found by reading this exact file: publicationBlockers() above
// only checks `p.bet365Verified!==true` -- a flag stamped once, at candidate-creation time
// (shadow-pick-ledger-exact.js), which can be minutes-to-hours stale by the time this cron actually
// sends the Telegram/X message (PREMATCH_QUOTE_STALE only bounds that gap to 900s by TIMESTAMP, it
// never re-checks the actual quote). live-direct-publication-policy.js already learned this lesson
// on 2026-09-14 (see its own comment) and added a real revalidation immediately before publishing;
// this prematch path never got the same fix. bet365-exact-quote-gate.js/rapid-sports-exact-quote-gate.js
// already exist, are already used at candidate-creation time, and already fail closed on exactly
// this class of drift (BET365_EXACT_ODD_MISMATCH, BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND,
// stale mirror) -- re-running the SAME gate here, right before the send, is what closes the gap
// without inventing new verification logic or loosening the one that already exists.
async function revalidateExactBet365BeforePublish(env,record,nowMs,options={}){
  const p=record.publication||{},family=rapidSportFamily(record);
  if(family){
    const candidate={sport:family,eventId:text(record.fixtureId||p.fixtureId),marketName:text(record.market||p.market),selection:text(record.selection||p.selection),line:p.line??record.line??null,odds:num(record.odds??p.odds)};
    const verifier=options.rapidExactQuoteVerifier||verifyRapidSportsExactBet365Quote;
    return verifier(env,candidate,{nowMs});
  }
  const candidate={fixtureId:text(record.fixtureId||p.fixtureId),homeTeam:text(p.homeTeam),awayTeam:text(p.awayTeam),kickoff:p.kickoff,market:text(record.market||p.market),period:text(p.period)||'full_match',selection:text(record.selection||p.selection),line:p.line??record.line??null,odds:num(record.odds??p.odds),live:false};
  const verifier=options.exactQuoteVerifier||verifyExactBet365Quote;
  return verifier(env,candidate,{nowMs});
}
async function publishOne(env,key,record,nowMs,options={}){const blockers=publicationBlockers(record,nowMs);if(blockers.length)return{ok:false,attempted:false,recordId:record.recordId,blockers};const revalidation=await revalidateExactBet365BeforePublish(env,record,nowMs,options);if(revalidation?.ok!==true)return{ok:false,attempted:false,recordId:record.recordId,blockers:revalidation?.blockers?.length?revalidation.blockers:['BET365_REVALIDATION_FAILED'],revalidation};const pickNumber=record.pickNumber||await ensureDailyPickNumber(env,record,nowMs),message=telegramText(record,pickNumber,nowMs),premium=await sendTelegram(env,'premium',message,record.recordId,nowMs);let free={ok:true,channel:'free',skipped:true,reason:'FREE_QUALITY_THRESHOLD_NOT_MET'},x=null;if((num(record?.publication?.modelProbability)??0)>=FREE_MIN_PROBABILITY){const reservation=await reserveFree(env,record.recordId,nowMs);if(reservation.allowed){free=await sendTelegram(env,'free',message,record.recordId,nowMs);if(free.ok)await commitFree(env,reservation,nowMs);}else free={ok:true,channel:'free',skipped:true,reason:'DAILY_FREE_PREMATCH_LIMIT_REACHED'};}if(premium.ok)x=await sendX(env,record,pickNumber,nowMs);const deliveries=[premium,free];const currentRaw=await env.LIVE_KV.get(key);let current=record;try{if(currentRaw)current=JSON.parse(currentRaw);}catch{}const updated={...current,pickDay:madridDay(nowMs),pickNumber,
  // 2026-09-17 (real CEO report: "sigo sin recibir a Telegram los resultados de todos los picks"):
  // this used to always flip the record out of SHADOW_PENDING_HUMAN_REVIEW here, even when the
  // premium send itself failed (bad token, chat not configured, transient API error). That put the
  // record in APPROVED_STATES, so automatic-shadow-settlement.js later adopted it, computed a real
  // verdict, found no successful original delivery in any pool, and silently marked the result
  // "completed" with zero Telegram messages ever sent -- forever, no retry, no alert. Leaving the
  // state untouched on failure keeps the record eligible for the next runQualifiedPrematchAutoPublication
  // tick (publicationBlockers() only accepts SHADOW_PENDING_HUMAN_REVIEW), which naturally retries
  // the real send -- sendTelegram()'s own dedup key is only written on success, so this never
  // double-sends.
  state:premium.ok===true?'SHADOW_APPROVED_FOR_BOTH':current.state,
  humanReviewRequired:premium.ok===true?false:current.humanReviewRequired,
  humanReviewApproved:premium.ok===true?false:current.humanReviewApproved,
  automaticPublicationPolicy:true,automaticPublicationPolicyReference:POLICY_ID,delivery:{...(current.delivery||{}),publicFanout:deliveries},publicationDelivery:{...(current.publicationDelivery||{}),telegram:deliveries,x:x?.ok?{ok:true,sent:true,postId:x.postId,publishedAt:x.publishedAt}:current?.publicationDelivery?.x},x:x?.ok?{sent:true,postId:x.postId,publishedAt:x.publishedAt}:current.x,auditTrail:[...(Array.isArray(current.auditTrail)?current.auditTrail:[]),{event:'QUALIFIED_PREMATCH_AUTO_PUBLICATION',at:new Date(nowMs).toISOString(),policy:POLICY_ID,premium:{ok:premium.ok,duplicate:premium.duplicate===true},free:{ok:free.ok,skipped:free.skipped===true},x:{ok:x?.ok===true,postId:x?.postId||null}}]};await env.LIVE_KV.put(key,JSON.stringify(updated));return{ok:premium.ok===true,attempted:true,recordId:record.recordId,pickNumber,premium,free,x,state:updated.state};}
function freshSportStats(){return{FOOTBALL:{pending:0,qualified:0,published:0,blockers:{}},ESPORTS:{pending:0,qualified:0,published:0,blockers:{}},TABLE_TENNIS:{pending:0,qualified:0,published:0,blockers:{}},OTHER:{pending:0,qualified:0,published:0,blockers:{}}};}
export async function runQualifiedPrematchAutoPublication(env={},options={}){if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return{ok:false,attempted:false,blockers:['LIVE_KV_REQUIRED']};const nowMs=Number(options.nowMs??Date.now()),listed=await env.LIVE_KV.list({prefix:SHADOW_PREFIX,limit:1000}),eligible=[],bySport=freshSportStats(),funnel={shadowScanned:0,prematchPending:0,qualified:0,published:0,blockers:{},bySport};for(const item of listed?.keys||[]){if(item.name.endsWith(':latest'))continue;funnel.shadowScanned++;const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;let record;try{record=JSON.parse(raw);}catch{continue;}if(isLive(record)||record.state!=='SHADOW_PENDING_HUMAN_REVIEW')continue;const sport=sportBucket(record);funnel.prematchPending++;bySport[sport].pending++;const blockers=publicationBlockers(record,nowMs);if(blockers.length){for(const b of blockers){funnel.blockers[b]=(funnel.blockers[b]||0)+1;bySport[sport].blockers[b]=(bySport[sport].blockers[b]||0)+1;}continue;}funnel.qualified++;bySport[sport].qualified++;eligible.push({key:item.name,record,prob:num(record?.publication?.modelProbability)??0,sport});}eligible.sort((a,b)=>b.prob-a.prob);const results=[];for(const row of eligible.slice(0,12)){const result=await publishOne(env,row.key,row.record,nowMs,options);results.push({...result,sport:row.sport});if(result?.ok)bySport[row.sport].published++;}funnel.published=results.filter(r=>r?.ok).length;const status={ok:results.every(r=>r.ok!==false),at:new Date(nowMs).toISOString(),policy:POLICY_ID,funnel,results};await env.LIVE_KV.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:172800});return status;}
export{POLICY_ID,STATUS_KEY,publicationBlockers,telegramText,xText,sportBucket,pickDayLabel,revalidateExactBet365BeforePublish,publishOne};
export default{runQualifiedPrematchAutoPublication};