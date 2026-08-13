from pathlib import Path

def repl(path, old, new, count=1):
    p=Path(path); s=p.read_text()
    if old not in s: raise SystemExit(f'anchor missing in {path}: {old[:100]}')
    p.write_text(s.replace(old,new,count))

# EV floor.
repl('src/opportunities/opportunity-normalizer.js',"const RADAR_STATES = ['OPPORTUNITY', 'ANALYZE', 'WATCH', 'IGNORED', 'BLOCKED'];","const RADAR_STATES = ['OPPORTUNITY', 'ANALYZE', 'WATCH', 'IGNORED', 'BLOCKED'];\nconst MIN_ACTIONABLE_EXPECTED_VALUE_PCT = 2;")
repl('src/opportunities/opportunity-normalizer.js',"  if (scores.expectedValue <= 0) {\n    reasonCodes.push('NON_POSITIVE_EXPECTED_VALUE');\n    blockedReasons.push('NON_POSITIVE_EXPECTED_VALUE');\n  }","  if (scores.expectedValue <= 0) {\n    reasonCodes.push('NON_POSITIVE_EXPECTED_VALUE');\n    blockedReasons.push('NON_POSITIVE_EXPECTED_VALUE');\n  } else if (scores.expectedValue < MIN_ACTIONABLE_EXPECTED_VALUE_PCT) {\n    reasonCodes.push('INSUFFICIENT_EXPECTED_VALUE');\n    blockedReasons.push('INSUFFICIENT_EXPECTED_VALUE');\n  }")
repl('src/opportunities/opportunity-normalizer.js',"module.exports = { RADAR_STATES, normalizeOpportunity, normalizeRadarState, normalizeRuleStatus, normalizeDecimalOdd };","module.exports = { RADAR_STATES, MIN_ACTIONABLE_EXPECTED_VALUE_PCT, normalizeOpportunity, normalizeRadarState, normalizeRuleStatus, normalizeDecimalOdd };")

# Telegram public bot fallback.
repl('src/operations/live-telegram-fanout.js',"function escapeHtml(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }","function escapeHtml(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }\nfunction telegramBotTokens(env={}){ return [...new Set([text(env.TELEGRAM_BOT_TOKEN),text(env.BETPRO_ALERT_BOT_TOKEN)].filter(Boolean))]; }")
repl('src/operations/live-telegram-fanout.js',"  if(!text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN))blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');","  if(!telegramBotTokens(env).length)blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED');")
repl('src/operations/live-telegram-fanout.js',"async function telegramSend(fetchImpl,token,chatId,message){\n  const chunks=splitTelegramMessage(message);\n  let last=null;\n  for(const chunk of chunks){\n    const sent=await telegramSendOne(fetchImpl,token,chatId,chunk);\n    if(!sent.ok)return sent;\n    last=sent;\n  }\n  return last;\n}","async function telegramSend(fetchImpl,token,chatId,message){\n  const chunks=splitTelegramMessage(message);\n  let last=null,sentChunks=0;\n  for(const chunk of chunks){\n    const sent=await telegramSendOne(fetchImpl,token,chatId,chunk);\n    if(!sent.ok)return {...sent,sentChunks};\n    sentChunks+=1;last=sent;\n  }\n  return {...last,sentChunks};\n}\nasync function telegramSendWithFallback(fetchImpl,tokens,chatId,message){\n  let last={ok:false,error:'TELEGRAM_SEND_FAILED',sentChunks:0};\n  for(let index=0;index<tokens.length;index+=1){\n    const sent=await telegramSend(fetchImpl,tokens[index],chatId,message);\n    if(sent.ok)return {...sent,tokenFallbackUsed:index>0,tokenAttempt:index+1};\n    last={...sent,tokenFallbackUsed:index>0,tokenAttempt:index+1};\n    if((sent.sentChunks||0)>0)break;\n  }\n  return last;\n}")
repl('src/operations/live-telegram-fanout.js',"  const token=text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN),fetchImpl=options.fetchImpl||fetch;","  const tokens=telegramBotTokens(env),fetchImpl=options.fetchImpl||fetch;")
repl('src/operations/live-telegram-fanout.js',"    const sent=await telegramSend(fetchImpl,token,chatId,rendered);","    const sent=await telegramSendWithFallback(fetchImpl,tokens,chatId,rendered);")

# One canonical review message only.
repl('src/operations/private-review-telegram-sender.js',"    if(result?.ok===true){\n      const alertCopy=await sendValidatedPickAlertCopy(env,record,key,credentials,{fetchImpl:options.fetchImpl});\n      return{...last,alertCopy};\n    }","    if(result?.ok===true){\n      return{...last,alertCopy:{ok:true,skipped:true,reason:'CANONICAL_PRIVATE_REVIEW_IS_ONLY_NOTIFICATION'}};\n    }")

# Compact X renderer with EV and CTA.
repl('src/publication/multichannel-pick-renderer.js',"    bookmaker:text(input.bookmaker||'Bet365'),confidence:number(input.confidence),riskLevel:text(input.riskLevel),","    bookmaker:text(input.bookmaker||'Bet365'),confidence:number(input.confidence),riskLevel:text(input.riskLevel),expectedValue:number(input.expectedValuePct??input.expectedValue??input.intelligence?.expectedValuePct??input.marketAnalysis?.expectedValuePct),")
repl('src/publication/multichannel-pick-renderer.js',"function renderX(pick){ const e=narrative(pick); const live=pick.live?`LIVE ${pick.minute}' ${pick.score}`:'PREPARTIDO'; return compact(`${live} | ${core(pick)}. ${e.opening} ${e.value} #BetProAI`,280); }","function renderX(pick){ const live=pick.live?`🔴 LIVE ${pick.minute}'${pick.score?` · ${pick.score}`:''}`:'⚡ PICK BETPRO'; const ev=pick.expectedValue!==null?` · EV ${pick.expectedValue>=0?'+':''}${pick.expectedValue.toFixed(1)}%`:''; return compact(`${live}\\n⚽ ${pick.homeTeam} vs ${pick.awayTeam}\\n🎯 ${marketLabel(pick)}: ${selectionLabel(pick)} @${pick.odds} Bet365${ev}\\n\\n✅ Cuota verificada. Análisis completo en nuestro Telegram Gratis.\\n#BetProAI`,280); }")

# Private review: EV revalidation, Spanish dossier, X linked to Free and webhook 200.
p=Path('src/operations/private-telegram-pick-admin.js'); s=p.read_text()
s=s.replace("import { splitTelegramMessage,TELEGRAM_TEXT_LIMIT } from './telegram-message-splitter.js';","import { splitTelegramMessage,TELEGRAM_TEXT_LIMIT } from './telegram-message-splitter.js';\nimport { renderPickForChannel } from '../publication/multichannel-pick-renderer.js';\nimport { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';",1)
anchor="function appendAudit(record,event,at,details={}){ return [...(Array.isArray(record?.auditTrail)?record.auditTrail:[]),{event,at,...details}]; }"
if anchor not in s: raise SystemExit('appendAudit anchor missing')
s=s.replace(anchor,"function publicationExpectedValuePct(pub={},record={}){ return number(pub.expectedValuePct??pub.expectedValue??pub.intelligence?.expectedValuePct??pub.intelligence?.expectedValue??pub.marketAnalysis?.expectedValuePct??pub.evidence?.market?.expectedValuePct??record.expectedValuePct??record.expectedValue??record.intelligence?.expectedValuePct); }\n"+anchor,1)
old="if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED'); if(pub.odds>=3.5&&!deepEvidence(pub))blockers.push('HIGH_ODDS_REINFORCED_EVIDENCE_REQUIRED'); return blockers;"
new="if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED'); const expectedValuePct=publicationExpectedValuePct(pub,record); if(expectedValuePct!==null&&expectedValuePct<2)blockers.push('INSUFFICIENT_EXPECTED_VALUE'); if(pub.odds>=3.5&&!deepEvidence(pub))blockers.push('HIGH_ODDS_REINFORCED_EVIDENCE_REQUIRED'); return blockers;"
if old not in s: raise SystemExit('validate anchor missing')
s=s.replace(old,new,1)
old="[/devils_advocate/gi,'revisión crítica']]"
new="[/devils_advocate/gi,'revisión crítica'],[/market consensus/gi,'consenso de mercado'],[/historical evidence/gi,'evidencia histórica'],[/sporting evidence/gi,'evidencia deportiva'],[/verified evidence/gi,'evidencia verificada'],[/recent form/gi,'forma reciente'],[/sample size/gi,'tamaño de muestra'],[/bookmakers/gi,'casas de apuestas'],[/confidence/gi,'confianza'],[/expected value/gi,'valor esperado'],[/implied probability/gi,'probabilidad implícita'],[/model probability/gi,'probabilidad estimada'],[/wins/gi,'victorias'],[/draws/gi,'empates'],[/losses/gi,'derrotas']]"
if old not in s: raise SystemExit('translation anchor missing')
s=s.replace(old,new,1)
old="return `• ${label}${note}: ${html(band.matches)} partidos · ${html(band.wins)}V-${html(band.draws)}E-${html(band.losses)}D · ${html(band.goalsFor)}-${html(band.goalsAgainst)} goles (media ${html(band.averageGoalsFor)}-${html(band.averageGoalsAgainst)})`;"
new="return `• ${label}${note}: ${html(band.matches)} partidos · ${html(band.wins)} victorias · ${html(band.draws)} empates · ${html(band.losses)} derrotas · ${html(band.goalsFor)} goles a favor · ${html(band.goalsAgainst)} en contra (media ${html(band.averageGoalsFor)}-${html(band.averageGoalsAgainst)})`;"
if old not in s: raise SystemExit('band anchor missing')
s=s.replace(old,new,1)
base="function baseLines(record,pub,title){"
helper="function priceValueLines(pub,record={}){ const odd=number(pub.odds??record.odds),model=number(pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability),ev=publicationExpectedValuePct(pub,record),implied=odd&&odd>1?100/odd:null,fair=model&&model>0?(model<=1?1/model:100/model):null,edge=model!==null&&implied!==null?(model<=1?model*100:model)-implied:null; return ['💶 <b>PRECIO Y VALOR</b>',implied!==null?`• Probabilidad implícita Bet365: ${html(implied.toFixed(1))}%`:null,model!==null?`• Probabilidad estimada BETPRO: ${html((model<=1?model*100:model).toFixed(1))}%`:null,edge!==null?`• Ventaja del modelo: ${html(`${edge>=0?'+':''}${edge.toFixed(1)}`)} puntos`:null,ev!==null?`• EV teórico: ${html(`${ev>=0?'+':''}${ev.toFixed(1)}`)}%`:null,fair!==null?`• Cuota justa estimada: ${html(fair.toFixed(2))}`:null].filter(Boolean); }\n"
if base not in s: raise SystemExit('base anchor missing')
s=s.replace(base,helper+base,1)
target="`<b>Cuota Bet365:</b> ${html(pub.odds)}`,(value=>value!==null?`<b>Probabilidad estimada de acierto:</b> ${html(value)}%`:null)"
if target not in s: raise SystemExit('price insertion anchor missing')
s=s.replace(target,"`<b>Cuota Bet365:</b> ${html(pub.odds)}`,...priceValueLines(pub,record),'',(value=>value!==null?`<b>Probabilidad estimada de acierto:</b> ${html(value)}%`:null)",1)
pubanchor="async function publishApproved(record,pub,env,source,destinationInput){"
xhelper="""async function publishXAlongsideFree(record,pub,env,source,fanout){
  const freeResult=(fanout?.results||[]).find(item=>item.channel==='free');
  if(!freeResult||freeResult.ok!==true||freeResult.skipped===true)return {ok:true,skipped:true,reason:freeResult?.reason||'FREE_TELEGRAM_NOT_PUBLISHED'};
  const key=`betpro:x:approved-published:${text(record.recordId)}`;
  if(env?.LIVE_KV?.get){const existing=await env.LIVE_KV.get(key);if(existing){try{return {...JSON.parse(existing),ok:true,idempotent:true,duplicate:true};}catch{return {ok:true,idempotent:true,duplicate:true};}}}
  const rendered=renderPickForChannel({...pub,recordId:record.recordId,humanReviewApproved:true},'x');
  if(!rendered.ok)return {ok:false,error:'X_PICK_NOT_RENDERABLE',blockers:rendered.blockers||[]};
  const result=await publishApprovedXPost({content:rendered.content,state:'PENDING_HUMAN_REVIEW',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:`telegram:${text(record.recordId)}`,evidenceReference:text(record.evidenceHash||record.recordId),externalEffectsExecuted:false},env);
  if(result.ok&&env?.LIVE_KV?.put)await env.LIVE_KV.put(key,JSON.stringify({ok:true,postId:result.postId,publishedAt:new Date().toISOString()}),{expirationTtl:604800});
  return result;
}
"""
if pubanchor not in s: raise SystemExit('publish anchor missing')
s=s.replace(pubanchor,xhelper+pubanchor,1)
old="if(!fanout.ok)return {ok:false,error:'PUBLIC_TELEGRAM_FANOUT_FAILED',blockers:['APPROVED_TELEGRAM_DELIVERY_INCOMPLETE'],privateResult,fanout,source,partial:fanout.results.some(item=>item.ok===true)}; return {ok:true,privateResult,fanout,source,approvedRecord,decision};"
new="if(!fanout.ok)return {ok:false,error:'PUBLIC_TELEGRAM_FANOUT_FAILED',blockers:['APPROVED_TELEGRAM_DELIVERY_INCOMPLETE'],privateResult,fanout,xResult:null,source,partial:fanout.results.some(item=>item.ok===true)}; const xResult=destinations.includes('free')?await publishXAlongsideFree(record,pub,env,source,fanout):{ok:true,skipped:true,reason:'PREMIUM_ONLY'}; if(!xResult.ok)return {ok:false,error:'X_PUBLICATION_FAILED',blockers:xResult.blockers||['X_PUBLICATION_FAILED'],privateResult,fanout,xResult,source,partial:true}; return {ok:true,privateResult,fanout,xResult,source,approvedRecord,decision};"
if old not in s: raise SystemExit('publish body anchor missing')
s=s.replace(old,new,1)
old="return json({ok:false,error:delivery.error,blockers:delivery.blockers||delivery.fanout?.blockers||[],partial:delivery.partial===true,privateResult:delivery.privateResult,fanout:delivery.fanout},424);"
if old not in s: raise SystemExit('424 anchor missing')
s=s.replace(old,"return json({ok:false,handled:true,error:delivery.error,blockers:delivery.blockers||delivery.fanout?.blockers||[],partial:delivery.partial===true,privateResult:delivery.privateResult,fanout:delivery.fanout,xResult:delivery.xResult||null},200);",1)
old="telegram:{...(record.telegram||{}),sent:true,sentAt:now,messageId:delivery.privateResult.messageId,chatId:delivery.privateResult.chatId,approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},externalEffectsExecuted:true"
if old not in s: raise SystemExit('receipt anchor missing')
s=s.replace(old,"telegram:{...(record.telegram||{}),sent:true,sentAt:now,messageId:delivery.privateResult.messageId,chatId:delivery.privateResult.chatId,approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},x:delivery.xResult||record.x||null,externalEffectsExecuted:true",1)
p.write_text(s)

# Keep unrelated fixtures above the new quality floor.
p=Path('tests/operations/private-telegram-pick-admin-message-split.test.js'); s=p.read_text(); p.write_text(s.replace('expectedValue:0.12,edge:0.08','expectedValue:4.2,edge:0.08',1))
p=Path('tests/ingestion/prematch-evidence-join-major-club-abbreviations.test.js'); s=p.read_text(); old="return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, 2, 1, 7 * (i + 1)));"
if old in s: p.write_text(s.replace(old,"const homeSide = teamId === HOME_ID;\n  return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, homeSide ? 3 : 1, homeSide ? 0 : 2, 7 * (i + 1)));",1))

# Focused regression file.
Path('tests/operations/telegram-x-quality-v2.test.js').write_text(r'''import test from 'node:test';
import assert from 'node:assert/strict';
import { publishApprovedPickToPublicTelegram } from '../../src/operations/live-telegram-fanout.js';
import { renderPickForChannel } from '../../src/publication/multichannel-pick-renderer.js';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {normalizeOpportunity,MIN_ACTIONABLE_EXPECTED_VALUE_PCT}=require('../../src/opportunities/opportunity-normalizer.js');
function kv(){const m=new Map();return{async get(k){return m.get(k)??null},async put(k,v){m.set(k,String(v))}}}
test('Telegram fanout falls back before any chunk is sent',async()=>{const calls=[];const fetchImpl=async(url)=>{calls.push(String(url));if(String(url).includes('primary-test-token'))return new Response(JSON.stringify({ok:false,description:'Forbidden'}),{status:403,headers:{'content-type':'application/json'}});return new Response(JSON.stringify({ok:true,result:{message_id:77}}),{status:200,headers:{'content-type':'application/json'}})};const record={recordId:'r',state:'SHADOW_APPROVED',humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE'}};const pub={homeTeam:'A',awayTeam:'B',market:'match_winner',selection:'home',odds:2,bet365Verified:true,committeeApproved:true};const result=await publishApprovedPickToPublicTelegram({TELEGRAM_BOT_TOKEN:'primary-test-token',BETPRO_ALERT_BOT_TOKEN:'fallback-test-token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',LIVE_KV:kv()},record,pub,'ok',{destinations:['free'],fetchImpl});assert.equal(result.ok,true);assert.equal(result.results[0].tokenFallbackUsed,true);assert.ok(calls.some(x=>x.includes('primary-test-token')));assert.ok(calls.some(x=>x.includes('fallback-test-token')));});
test('sub-2% EV is blocked',()=>{assert.equal(MIN_ACTIONABLE_EXPECTED_VALUE_PCT,2);const o=normalizeOpportunity({eventId:'e',market:'match_winner',selection:'away',odd:2.9,expectedValue:0.1,expectedEdge:1,confidence:90,dataQuality:90,overallScore:90,risk:20,ruleStatus:'PASSED'});assert.equal(o.blocked,true);assert.ok(o.blockedReasons.includes('INSUFFICIENT_EXPECTED_VALUE'));});
test('X pick copy is short, Spanish and includes EV',()=>{const pick={recordId:'r',homeTeam:'Club Cienciano',awayTeam:'Botafogo',market:'match_winner',selection:'away',odds:2.9,expectedValue:7.3,bookmaker:'Bet365',bet365Verified:true,committeeApproved:true,humanReviewApproved:true,sportsThesis:'La selección se sostiene en evidencia deportiva suficiente, precio verificado y una lectura cuantitativa consistente para revisión profesional.',evidence:{historical:{ok:true},sporting:{ok:true},market:{ok:true}}};const r=renderPickForChannel(pick,'x');assert.equal(r.ok,true);assert.ok(r.content.length<=280);assert.match(r.content,/PICK BETPRO/);assert.match(r.content,/EV \+7\.3%/);assert.match(r.content,/Telegram Gratis/);assert.doesNotMatch(r.content,/match_winner|away/);});
''')
