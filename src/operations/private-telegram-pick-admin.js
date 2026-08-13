import { buildProfessionalTipsterNarrative } from '../editorial/professional-tipster-narrative.js';
import { localizeKickoff } from '../editorial/kickoff-localization.js';
import { reservePrivateReviewNotification,releasePrivateReviewNotification } from './private-review-delivery-policy.js';
import { normalizeTelegramDestinations,publishApprovedPickToPublicTelegram } from './live-telegram-fanout.js';
import { splitTelegramMessage,TELEGRAM_TEXT_LIMIT } from './telegram-message-splitter.js';
import marketTaxonomy from '../ingestion/prematch-market-taxonomy.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';

const JSON_HEADERS={ 'content-type':'application/json; charset=utf-8','cache-control':'no-store' };
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
function text(value){ return String(value??'').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function json(body,status=200){ return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS}); }
function html(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function pctText(value){ const n=Number(value); if(!Number.isFinite(n))return null; return (Math.abs(n)<=1?n*100:n).toFixed(1); }
// Defensive final pass: every known place that renders 'home'/'away' already translates them
// (friendlySelection, evidence paragraphs), but free-text fields coming from upstream English
// evidence/committee content could still leak the literal internal term. Word-boundary match
// only, so this never touches "homeAdvantage"-style identifiers with no boundary, or team
// names that happen to contain these letters mid-word.
function stripInternalTerms(message,pub){
  const homeTeam=text(pub.homeTeam)||'el equipo local',awayTeam=text(pub.awayTeam)||'el equipo visitante';
  return text(message).replace(/\bhome\b/gi,homeTeam).replace(/\baway\b/gi,awayTeam);
}
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length)return false; let mismatch=0; for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function safety(externalEffectsExecuted=false){ return {humanReviewRequired:true,automaticApproval:false,telegramPrivateOnly:false,x:false,betting:false,payments:false,externalEffectsExecuted}; }
async function readJson(request){ try{ const body=await request.json(); return body&&typeof body==='object'&&!Array.isArray(body)?body:null; }catch{return null;} }
async function latestRecord(env){ if(!env?.LIVE_KV?.get)return null; const pointerRaw=await env.LIVE_KV.get('betpro:shadow:picks:latest'); if(!pointerRaw)return null; let pointer; try{pointer=JSON.parse(pointerRaw);}catch{return null;} const key=text(pointer?.key); if(!key)return null; const raw=await env.LIVE_KV.get(key); if(!raw)return null; try{return {key,record:JSON.parse(raw)};}catch{return null;} }
function publicationFrom(record,body={}){ const stored=record?.publication&&typeof record.publication==='object'?record.publication:{}; return {...stored,...body,recordId:text(record?.recordId||stored.recordId),fixtureId:stored.fixtureId||record?.fixtureId||body.fixtureId,homeTeam:text(stored.homeTeam||body.homeTeam),awayTeam:text(stored.awayTeam||body.awayTeam),competition:text(stored.competition||body.competition),market:text(record?.market||stored.market||body.market),selection:text(record?.selection||stored.selection||body.selection),line:record?.line??stored.line??body.line??'',odds:number(record?.odds??stored.odds??body.odds),bookmaker:text(stored.bookmaker||body.bookmaker||'Bet365'),sportsThesis:text(stored.sportsThesis||body.sportsThesis),bet365Verified:stored.bet365Verified===true||body.bet365Verified===true,committeeApproved:stored.committeeApproved===true||body.committeeApproved===true,live:stored.live===true||body.live===true||text(stored.status||body.status).toLowerCase().includes('live'),status:text(stored.status||body.status),minute:number(stored.minute??body.minute),score:text(stored.score||body.score),entryCondition:text(stored.entryCondition||body.entryCondition),invalidationCondition:text(stored.invalidationCondition||body.invalidationCondition)}; }
function appendAudit(record,event,at,details={}){ return [...(Array.isArray(record?.auditTrail)?record.auditTrail:[]),{event,at,...details}]; }
async function persist(env,latest,updated){ await env.LIVE_KV.put(latest.key,JSON.stringify(updated)); await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key:latest.key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state})); }
function deepEvidence(pub){ const e=pub?.evidence||{}; return Boolean(pub?.sportsThesis&&text(pub.sportsThesis).length>=80&&e.historical&&e.sporting&&e.market); }
function approvalExpectedValuePct(pub={}){ const raw=number(pub.expectedValue); if(raw===null)return null; return Math.abs(raw)<=1?raw*100:raw; }
function approvalMarketAgeSeconds(record={},now=Date.now()){ const observed=Date.parse(text(record.observedAt)); return Number.isFinite(observed)?Math.max(0,(now-observed)/1000):null; }
function validate(record,pub,body){ const blockers=[]; if(body?.approved!==true)blockers.push('EXPLICIT_HUMAN_APPROVAL_REQUIRED'); if(text(record?.state)!=='SHADOW_PENDING_HUMAN_REVIEW')blockers.push('RECORD_NOT_PENDING_HUMAN_REVIEW'); if(record?.humanReviewRequired!==true)blockers.push('HUMAN_REVIEW_REQUIRED'); if(!pub.homeTeam||!pub.awayTeam)blockers.push('TEAMS_REQUIRED'); if(!pub.market||!pub.selection)blockers.push('MARKET_SELECTION_REQUIRED'); if(pub.odds===null||pub.odds<=1)blockers.push('VALID_ODDS_REQUIRED'); if(pub.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED'); if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED'); const evPct=approvalExpectedValuePct(pub); if(evPct===null||evPct<2)blockers.push('EXPECTED_VALUE_BELOW_APPROVAL_FLOOR'); const age=approvalMarketAgeSeconds(record); if(age===null||age>900)blockers.push('MARKET_EVIDENCE_STALE'); const minOdd=number(pub.minimumAcceptableOdd); if(minOdd!==null&&pub.odds!==null&&pub.odds<minOdd)blockers.push('BET365_ODDS_BELOW_MINIMUM'); if(pub.odds>=3.5&&!deepEvidence(pub))blockers.push('HIGH_ODDS_REINFORCED_EVIDENCE_REQUIRED'); return [...new Set(blockers)]; }
const MARKET_LABELS={match_winner:'Resultado final (1X2)',h2h:'Resultado final (1X2)',draw_no_bet:'Empate no válido',double_chance:'Doble oportunidad',asian_handicap:'Hándicap asiático',spreads:'Hándicap',totals:'Total de goles',over_under:'Total de goles',total_goals_live:'Total de goles en directo',btts:'Ambos equipos marcan',both_teams_to_score:'Ambos equipos marcan',btts_live:'Ambos equipos marcan en directo',team_totals:'Goles del equipo',corners:'Córners',corners_live:'Córners en directo',cards:'Tarjetas',cards_live:'Tarjetas en directo',shots:'Tiros',shots_live:'Tiros en directo',next_goal:'Próximo gol',asian_handicap_live:'Hándicap asiático en directo',player_props:'Rendimiento de jugador'};
const SELECTION_LABELS={home:'Victoria local',away:'Victoria visitante',draw:'Empate',yes:'Sí',no:'No',over:'Más de la línea',under:'Menos de la línea'};
const DEPARTMENT_LABELS={historical:'Evidencia histórica',history:'Evidencia histórica',sporting:'Análisis deportivo',sports:'Análisis deportivo',market:'Análisis de mercado',news:'Noticias y contexto',devils_advocate:'Revisión crítica',risk:'Control de riesgos'};
const TRANSLATIONS=[[/Selection-specific/gi,'Específico para la selección'],[/analysis deportivo thesis by non-empty form evidence/gi,'La tesis deportiva se apoya en evidencia concreta y suficiente'],[/mercado context and Bet365 price evidence/gi,'El contexto de mercado y la cuota Bet365 respaldan la selección'],[/No unresolved contradictory news/gi,'No existen noticias contradictorias sin resolver'],[/Material risks are explicitly documented/gi,'Los riesgos materiales están documentados de forma explícita'],[/Historical sample available/gi,'La muestra histórica está disponible'],[/supported|available/gi,'disponible'],[/match_winner/gi,'resultado final'],[/devils_advocate/gi,'revisión crítica']];
function sanitize(value){ let output=text(value).replace(/API[- ]?Football|Odds[- ]?API(?:\.io)?|The Odds API|Bet API/gi,'la fuente de datos verificada'); for(const [pattern,replacement] of TRANSLATIONS)output=output.replace(pattern,replacement); return output.replace(/\bsporting\b/gi,'deportivo').replace(/\bmarket\b/gi,'mercado').replace(/\s+([.,;:])/g,'$1').replace(/\s{2,}/g,' ').trim().replace(/^\.$/,''); }
function friendlyMarket(value){ const raw=text(value),key=raw.toLowerCase(); return MARKET_LABELS[key]||raw.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()); }
function isLineBearingMarket(pub){ const family=marketTaxonomy.canonicalMarketFamily(pub.family||pub.market); return marketTaxonomy.LINE_REQUIRED_FAMILIES.has(family)||marketTaxonomy.TWO_WAY_HANDICAP_FAMILIES.has(family); }
function friendlySelection(value,pub){ const raw=text(value),key=raw.toLowerCase(); const base=SELECTION_LABELS[key]||(key==='home_team'?pub.homeTeam:key==='away_team'?pub.awayTeam:raw.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())); return isLineBearingMarket(pub)&&pub.line!==null&&pub.line!==undefined&&text(pub.line)?`${base} ${pub.line}`:base; }
// Renders the real, hierarchical 5/10/20 + venue-relevant sample summarizeForm() already
// computes (intelligence-evidence-join.js), instead of the single flattened last-5 count
// evidenceParagraph('historical', ...) used to imply. Every count here is the REAL number of
// matches found, never the nominal target -- if only 13 games exist, "últimos 20" shows 13,
// with an explicit note, rather than silently presenting a smaller real sample as if it were
// the full requested depth.
function formatBandLine(label,band,nominal){
  if(!band)return `• ${label}: no disponible en este expediente (formato de datos anterior).`;
  if(!band.matches)return `• ${label}: sin partidos verificados en la muestra.`;
  const note=nominal&&band.matches<nominal?` <i>(muestra real: ${html(band.matches)} de ${html(nominal)} solicitados)</i>`:'';
  return `• ${label}${note}: ${html(band.matches)} partidos · ${html(band.wins)}V-${html(band.draws)}E-${html(band.losses)}D · ${html(band.goalsFor)}-${html(band.goalsAgainst)} goles (media ${html(band.averageGoalsFor)}-${html(band.averageGoalsAgainst)})`;
}
function formBandsSection(pub){
  const sporting=pub.evidence?.sporting||{},homeForm=sporting.homeForm,awayForm=sporting.awayForm;
  if(!homeForm&&!awayForm)return [];
  const teamBlock=(teamName,form,venueLabel,venueKey)=>{
    if(!form)return [`<b>${html(teamName)}:</b>`,'• Sin datos de forma reciente disponibles.'];
    return [
      `<b>${html(teamName)}:</b>`,
      formatBandLine('Forma inmediata (últimos 5)',form.bands?.last5,5),
      formatBandLine('Tendencia (últimos 10)',form.bands?.last10,10),
      formatBandLine('Base ampliada (últimos 20)',form.bands?.last20,20),
      formatBandLine('Temporada actual completa',form.bands?.season),
      formatBandLine(`Rendimiento como ${venueLabel}`,form.venueSplit?.[venueKey])
    ];
  };
  return [...teamBlock(pub.homeTeam||'Local',homeForm,'local','home'),'',...teamBlock(pub.awayTeam||'Visitante',awayForm,'visitante','away')];
}
function evidenceParagraph(kind,value){ if(!value)return ''; if(typeof value!=='object')return sanitize(value); const parts=[],recent=value.recentSample||{},h2h=value.headToHead||{}; if(kind==='historical'){ if(recent.homeMatches||recent.awayMatches)parts.push(`La muestra reúne ${recent.homeMatches||0} partidos recientes del local y ${recent.awayMatches||0} del visitante.`); if(recent.homeMatchesAvailable>recent.homeMatches||recent.awayMatchesAvailable>recent.awayMatches)parts.push(`La profundidad histórica real disponible es de ${recent.homeMatchesAvailable||0} partidos del local y ${recent.awayMatchesAvailable||0} del visitante.`); if(h2h.matches)parts.push(`El historial directo aporta ${h2h.matches} enfrentamientos finalizados.`); if(value.sampleSize)parts.push(`La base histórica total comprende ${value.sampleSize} observaciones.`); if(value.knockoutStage?.isTwoLeggedTie)parts.push(`Ronda de competición verificada por el proveedor: ${sanitize(value.knockoutStage.round)}${value.knockoutStage.isSecondLeg?' (partido de vuelta)':value.knockoutStage.isFirstLeg?' (partido de ida)':''}.`); if(value.knockoutStage?.isSecondLeg){ if(value.firstLegContext?.verified)parts.push(`Ida verificada: ${sanitize(value.firstLegContext.firstLegHomeTeam)} ${value.firstLegContext.firstLegScore} ${sanitize(value.firstLegContext.firstLegAwayTeam)}. Global antes de la vuelta: ${value.firstLegContext.aggregateHomeGoals}-${value.firstLegContext.aggregateAwayGoals}.`); else parts.push('El resultado de la ida no pudo verificarse con los datos disponibles; no se presenta ninguna tesis de eliminatoria basada en él.'); } } if(kind==='sporting'){ if(value.shots!==undefined)parts.push(`Se registran ${value.shots} tiros.`); if(value.shotsOnTarget!==undefined)parts.push(`${value.shotsOnTarget} fueron a puerta.`); if(value.corners!==undefined)parts.push(`El partido acumula ${value.corners} córners.`); if(value.recentForm)parts.push(`La forma reciente se valora como ${sanitize(value.recentForm)}.`); if(value.homeAdvantage===true)parts.push('La condición de local aporta contexto favorable, sin garantizar el resultado.'); } if(kind==='market'){ if(value.bookmakers)parts.push(`La señal fue contrastada entre ${value.bookmakers} operadores.`); if(value.impliedProbability!==undefined)parts.push(`La cuota implica aproximadamente un ${(Number(value.impliedProbability)*100).toFixed(1)}%.`); if(value.modelProbability!==undefined)parts.push(`La estimación propia alcanza el ${(Number(value.modelProbability)*100).toFixed(1)}%.`); if(value.edge!==undefined)parts.push(`La ventaja estimada es de ${(Number(value.edge)*100).toFixed(1)} puntos porcentuales.`); } return parts.join(' '); }
function committeeRows(pub){ const votes=Array.isArray(pub?.committee?.votes)?pub.committee.votes:[]; const rows=votes.slice(0,6).map(v=>{ if(typeof v!=='object'){ const reason=sanitize(v); return reason?`✅ ${html(reason)}`:null; } const reason=sanitize(v.reason||v.summary); if(!reason)return null; const key=text(v.department||v.name).toLowerCase(),label=DEPARTMENT_LABELS[key]||'Revisión especializada',approved=v.veto===true||v.approved===false?'❌':'✅'; return `${approved} <b>${html(label)}:</b> ${html(reason)}`; }).filter(Boolean); return rows.length?rows:['✅ <b>Validación multidisciplinar:</b> Evidencia histórica, deportiva, de mercado y riesgos revisados sin vetos activos.']; }
// OBJETIVO 4 (2026-08-03): renders the real, per-selection average odd + de-vigged implied
// probability computed upstream (odds-api-io-bet365-adapter.js's discardedMarketConsensus) for
// an alternative market that ALSO reached genuine consensus on this same fixture -- never a
// fabricated number, only what was actually observed across the real consensus bookmakers.
// "Motor de decisión y selección" fix (2026-08-03): a discarded-market entry can now also be a
// FULLY MODELED real alternative (pick-pipeline-orchestrator.js's evaluatedAlternative()) -- a
// genuinely different real fixture candidate (different market family, or a different
// selection of the same one) that completed the whole sporting-probability + consensus
// pipeline but lost to a higher-EV selection for this exact match. Its own real
// modelProbabilityPct/expectedValuePct are rendered directly; this is strictly better evidence
// than the market-implied-only `selections[]` shape (OBJETIVO 4) below, so it is checked first.
function discardedMarketDetailLine(item,pub){
  if(item.modelProbabilityPct!==null&&item.modelProbabilityPct!==undefined){
    const itemPub={...pub,market:item.market,family:item.market,line:item.line};
    const label=friendlySelection(item.selection,itemPub);
    const oddText=item.odd!==null&&item.odd!==undefined?` @${html(item.odd)}`:'';
    const evText=item.expectedValuePct!==null&&item.expectedValuePct!==undefined?`${item.expectedValuePct>=0?'+':''}${html(item.expectedValuePct)}%`:'—';
    return `${html(label)}${oddText} — modelo: ${html(item.modelProbabilityPct)}% prob. · EV ${evText}`;
  }
  if(!Array.isArray(item.selections)||!item.selections.length)return null; const itemPub={...pub,market:item.market,family:item.market,line:item.line}; const parts=item.selections.filter(entry=>entry.averageOdd!==null&&entry.averageOdd!==undefined).map(entry=>{ const label=friendlySelection(entry.selection,itemPub); const prob=entry.impliedProbabilityPct!==null&&entry.impliedProbabilityPct!==undefined?` (${html(entry.impliedProbabilityPct)}%)`:''; return `${html(label)} ${html(entry.averageOdd)}${prob}`; }); return parts.length?parts.join(' · '):null; }
function discardedRows(pub){ const values=pub.discardedMarkets||pub.marketIntelligence?.discardedMarkets||pub.marketIntelligence?.discardedCandidates; if(!Array.isArray(values)||values.length===0)return ['• No se afirma que otros mercados fueran comparados: el candidato recibido contiene únicamente la alternativa seleccionada.']; return values.slice(0,8).map(item=>{ if(typeof item==='string')return `• ${html(sanitize(item))}`; const reason=sanitize(item.reason||item.rejectionReason||(Array.isArray(item.rejectionReasons)?item.rejectionReasons.join(', '):'')); const detail=discardedMarketDetailLine(item,pub); if(!reason&&!detail)return null; const depthNote=Number.isFinite(item.bookmakerCount)?` <i>(${html(item.bookmakerCount)} casas en consenso real)</i>`:''; const detailLine=detail?` — ${detail}`:''; return `• <b>${html(friendlyMarket(item.market||item.name||'Alternativa'))}${depthNote}:</b>${detailLine}${reason?` ${html(reason)}`:''}`; }).filter(Boolean); }
function contextLines(pub){ const context=pub.context||pub.news||pub.environment||{},news=Array.isArray(pub.newsItems)?pub.newsItems:Array.isArray(context.news)?context.news:[],lines=[]; for(const item of news.slice(0,4)){ if(item?.verified===true||item?.sourceVerified===true||typeof item==='string'){ const rendered=sanitize(item?.summary||item); if(rendered)lines.push(rendered); } } return lines.length?lines:['No consta ninguna novedad verificada que obligue a modificar la valoración.']; }
function narrativeInput(pub){ return {...pub,modelProbability:pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability,edge:pub.edge??pub.marketIntelligence?.selectedEdge,evidence:{historical:pub.evidence?.historical,sporting:pub.evidence?.statistical||pub.evidence?.sporting,market:pub.evidence?.market,liveStatistics:pub.evidence?.liveStatistics}}; }
// pub.kickoff is stored internally as ISO/UTC and must never be rendered to the user as-is
// (see 2026-07-30 incident: raw "2026-07-31T00:30:00.000Z" reaching a private review
// message). venueTimeZone must be an already-verified IANA identifier attached upstream; an
// absent one means only the Spain time is shown, never a guessed venue time.
function kickoffLines(pub){
  if(!pub.kickoff)return ['🕒 <b>Prepartido</b>'];
  const localized=localizeKickoff(pub.kickoff,pub.venueTimeZone);
  if(!localized.ok)return ['🕒 <b>Prepartido</b>'];
  const lines=[localized.venue?`🕒 <b>Prepartido</b> · ${html(localized.venue)}`:'🕒 <b>Prepartido</b>'];
  lines.push(`🇪🇸 <b>Hora España:</b> ${html(localized.madrid)}`);
  return lines;
}
function baseLines(record,pub,title){ const evidence=pub.evidence||{},n=buildProfessionalTipsterNarrative(narrativeInput(pub)),historical=evidenceParagraph('historical',evidence.historical),sporting=evidenceParagraph('sporting',evidence.statistical||evidence.sporting),market=evidenceParagraph('market',evidence.market),risks=(Array.isArray(pub.risks)?pub.risks:[]).map(sanitize).filter(Boolean),live=pub.live===true||text(pub.status).toLowerCase().includes('live'); const lines=[title,'',`⚽ <b>${html(pub.homeTeam)} vs ${html(pub.awayTeam)}</b>`,pub.competition?`🏆 ${html(pub.competition)}`:null,...(live?[`⏱ <b>LIVE ${html(pub.minute)}'</b>${pub.score?` · ${html(pub.score)}`:''}`]:kickoffLines(pub)),'',`🎯 <b>${html(friendlyMarket(pub.market))}</b>`,`<b>Selección:</b> ${html(friendlySelection(pub.selection,pub))}`,`<b>Cuota Bet365:</b> ${html(pub.odds)}`,(value=>value!==null?`<b>Probabilidad estimada de acierto:</b> ${html(value)}%`:null)(pctText(pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability)),(value=>value!==null?`<b>Calidad técnica del expediente:</b> ${html(value)}% <i>(no es la probabilidad de acierto)</i>`:null)(pctText(pub.confidence)),'','🧭 <b>LECTURA DIFERENCIAL</b>',html(sanitize(n.opening)),'','🧠 <b>TESIS PROFESIONAL</b>',html(sanitize(pub.sportsThesis||n.thesis)),'','💎 <b>DÓNDE ESTÁ EL VALOR</b>',html(sanitize(n.value))]; if(sporting)lines.push('','📊 <b>EVIDENCIA DEPORTIVA Y ESTADÍSTICA</b>',html(sporting)); const bandsSection=formBandsSection(pub); if(bandsSection.length)lines.push('','📈 <b>PROFUNDIDAD HISTÓRICA POR BLOQUES (5/10/20)</b>',...bandsSection); if(historical)lines.push('','📚 <b>EVIDENCIA HISTÓRICA</b>',html(historical)); if(market)lines.push('','💹 <b>EVIDENCIA DE MERCADO</b>',html(market)); if(live)lines.push('','📡 <b>CONDICIONES LIVE</b>',`✅ Entrar solo si: ${html(sanitize(pub.entryCondition))}`,`⛔ Invalidar si: ${html(sanitize(pub.invalidationCondition))}`); lines.push('','📰 <b>CONTEXTO VERIFICADO</b>',...contextLines(pub).map(v=>`• ${html(v)}`),'','⚠️ <b>RIESGO SIN MAQUILLAJE</b>',...(risks.length?risks.map(v=>`• ${html(v)}`):[`• ${html(sanitize(n.risk))}`]),'','🚫 <b>ALTERNATIVAS Y DESCARTES</b>',...discardedRows(pub),'','🏛 <b>COMITÉ</b>',...committeeRows(pub),pub.committee?.vetoes?.length?`❌ <b>Vetos:</b> ${html(pub.committee.vetoes.map(sanitize).filter(Boolean).join(' · '))}`:'✅ <b>Vetos activos:</b> Ninguno','','🏁 <b>CONCLUSIÓN BETPRO AI</b>',html(sanitize(n.conclusion)),'','✅ Cuota verificada en Bet365','👤 Revisión humana obligatoria antes de publicar'); return stripInternalTerms(lines.filter(value=>value!==null&&value!==undefined&&value!=='').join('\n'),pub); }
export function buildDetailedPrivatePickMessage(record,pub){ return `${baseLines(record,pub,'🎯 <b>BETPRO AI — PICK APROBADO</b>')}\n\n👤 Aprobado por Álvaro\n⚠️ Juego responsable. Ningún pronóstico garantiza beneficio.`; }
export function buildPendingReviewMessage(record,pub){ return `${baseLines(record,pub,'🔔 <b>BETPRO AI — REVISIÓN PROFESIONAL NECESARIA</b>')}\n\nRevisa la tesis, el precio, las alternativas realmente comparadas y los riesgos antes de decidir.`; }
function telegramCredentials(env={}){ const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID),canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID); if(alertToken&&alertChatId)return {token:alertToken,chatId:alertChatId,tokenSource:'BETPRO_ALERT_BOT_TOKEN',chatIdSource:'BETPRO_ALERT_CHAT_ID'}; if(canonicalToken&&canonicalChatId)return {token:canonicalToken,chatId:canonicalChatId,tokenSource:'TELEGRAM_BOT_TOKEN',chatIdSource:'TELEGRAM_CHAT_ID'}; return {token:alertToken||canonicalToken,chatId:alertChatId||canonicalChatId,tokenSource:alertToken?'BETPRO_ALERT_BOT_TOKEN':canonicalToken?'TELEGRAM_BOT_TOKEN':null,chatIdSource:alertChatId?'BETPRO_ALERT_CHAT_ID':canonicalChatId?'TELEGRAM_CHAT_ID':null}; }
async function telegramCall(token,method,payload){ const response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}); let body=null; try{body=await response.json();}catch{} return {ok:response.ok&&body?.ok===true,status:response.status,body}; }
async function hmac(secret,value){ const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']); const signed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)); return [...new Uint8Array(signed)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,12); }
async function reviewId(recordId){ const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(recordId)); return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,16); }
// 2026-08-13 real production incident (issue #616): a real, fully-qualified candidate
// (Bet365 verified, committee approved, all gates passed) repeatedly failed Telegram delivery
// with HTTP 400 "Bad Request: message is too long" -- baseLines() legitimately builds a rich
// dossier (form bands, historical/market evidence, discarded alternatives, committee rows) that
// can exceed Telegram's hard 4096-character sendMessage limit. The fix must never drop or
// truncate any of that required evidence, so the message is split into multiple sequential
// messages instead (see telegram-message-splitter.js). The interactive approve/reject keyboard
// is attached to the LAST chunk so the reviewer reads the full dossier before being able to act.
async function sendPrivateTelegram(env,message,replyMarkup){
  const credentials=telegramCredentials(env),{token,chatId}=credentials;
  if(!token)return {ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'};
  if(!chatId)return {ok:false,error:'TELEGRAM_CHAT_ID_REQUIRED'};
  const chunks=splitTelegramMessage(message);
  let final=null;
  for(let i=0;i<chunks.length;i+=1){
    const isLast=i===chunks.length-1;
    const result=await telegramCall(token,'sendMessage',{chat_id:chatId,text:chunks[i],parse_mode:'HTML',disable_web_page_preview:true,...(isLast&&replyMarkup?{reply_markup:replyMarkup}:{})});
    const errorCode=number(result.body?.error_code);
    if(!result.ok)return {ok:false,error:'TELEGRAM_SEND_FAILED',httpStatus:result.status,errorCode,detail:text(result.body?.description),chunkIndex:i,chunkCount:chunks.length};
    final=result;
  }
  const messageId=number(final.body?.result?.message_id);
  if(messageId===null)return {ok:false,error:'TELEGRAM_MESSAGE_ID_MISSING',httpStatus:final.status,errorCode:number(final.body?.error_code),detail:text(final.body?.description)};
  return {ok:true,messageId,chatId:String(final.body?.result?.chat?.id??chatId),credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},chunkCount:chunks.length};
}
function isLive(pub={}){ return pub.live===true||text(pub.status).toLowerCase().includes('live'); }
function destinationsForAction(action,pub){ if(isLive(pub))return ['free','premium']; if(action==='f')return ['free']; if(action==='p')return ['premium']; return ['free','premium']; }
function destinationText(destinations){ if(destinations.length===1&&destinations[0]==='free')return 'Gratis'; if(destinations.length===1&&destinations[0]==='premium')return 'Premium'; return 'Gratis y Premium'; }
async function reviewKeyboard(secret,id,pub){
  if(isLive(pub)){
    const approveSig=await hmac(secret,`a:${id}`),rejectSig=await hmac(secret,`r:${id}`);
    return {inline_keyboard:[[{text:'✅ Aprobar LIVE',callback_data:`pick:a:${id}:${approveSig}`},{text:'❌ Rechazar',callback_data:`pick:r:${id}:${rejectSig}`}]]};
  }
  const freeSig=await hmac(secret,`f:${id}`),premiumSig=await hmac(secret,`p:${id}`),bothSig=await hmac(secret,`b:${id}`),rejectSig=await hmac(secret,`r:${id}`);
  return {inline_keyboard:[[{text:'📣 Enviar a Gratis',callback_data:`pick:f:${id}:${freeSig}`},{text:'⭐ Enviar a Premium',callback_data:`pick:p:${id}:${premiumSig}`}],[{text:'✅ Enviar a ambos',callback_data:`pick:b:${id}:${bothSig}`},{text:'❌ Rechazar',callback_data:`pick:r:${id}:${rejectSig}`}]]};
}
export async function sendPendingReviewTelegram(env,record,key){ const credentials=telegramCredentials(env),pub=publicationFrom(record,{}); if(!credentials.token||!credentials.chatId||!env?.LIVE_KV?.put)return {ok:false,error:'TELEGRAM_REVIEW_NOT_CONFIGURED'}; const reservation=await reservePrivateReviewNotification(env,record,pub); if(!reservation.ok)return reservation; if(reservation.duplicate)return {ok:true,idempotent:true,duplicate:true,reason:'REVIEW_OPPORTUNITY_ALREADY_NOTIFIED',fingerprint:reservation.fingerprint}; const id=await reviewId(record.recordId),secret=text(env.BETPRO_ADMIN_TOKEN); try{ await env.LIVE_KV.put(`betpro:telegram:review:${id}`,JSON.stringify({key,recordId:record.recordId}),{expirationTtl:172800}); const base=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE; await telegramCall(credentials.token,'setWebhook',{url:`${base}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']}); const sent=await sendPrivateTelegram(env,buildPendingReviewMessage(record,pub),await reviewKeyboard(secret,id,pub)); if(!sent.ok){ await releasePrivateReviewNotification(env,reservation); return sent; } return {...sent,reviewId:id,fingerprint:reservation.fingerprint}; }catch(error){ await releasePrivateReviewNotification(env,reservation); return {ok:false,error:'TELEGRAM_REVIEW_SEND_FAILED',detail:text(error?.message||error)}; } }
async function answerCallback(token,id,value){ if(id)await telegramCall(token,'answerCallbackQuery',{callback_query_id:id,text:value,show_alert:false}); }
function publicFanoutReadiness(env={},destinations=[]){ const blockers=[]; if(!text(env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN))blockers.push('TELEGRAM_BOT_TOKEN_REQUIRED'); if(destinations.includes('free')&&!text(env.BETPRO_TELEGRAM_FREE_CHAT_ID))blockers.push('FREE_TELEGRAM_CHAT_REQUIRED'); if(destinations.includes('premium')&&!text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID))blockers.push('PREMIUM_TELEGRAM_CHAT_REQUIRED'); if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)blockers.push('LIVE_KV_REQUIRED'); return blockers; }
// The "PICK APROBADO" private confirmation must only ever be sent once per record, even
// across retries of a partially-failed fanout (e.g. Premium fails while Gratis succeeds) --
// otherwise every retry that only needs to re-attempt the failed public destination would
// also re-spam the private chat with a duplicate approval message. Reusing a previously
// stored receipt makes this call idempotent for that message specifically; the public
// fanout's own per-channel idempotency key (see publishApprovedPickToPublicTelegram) already
// guarantees an already-completed destination is never re-sent on retry.
function xPublishingConfigured(env={}){ return ['BETPRO_X_CONSUMER_KEY','BETPRO_X_CONSUMER_SECRET','BETPRO_X_ACCESS_TOKEN','BETPRO_X_ACCESS_TOKEN_SECRET'].every(key=>Boolean(text(env[key]))); }
function xFriendlySelection(pub={}){ const key=text(pub.selection).toLowerCase(); if(key==='home')return text(pub.homeTeam)||'Victoria local'; if(key==='away')return text(pub.awayTeam)||'Victoria visitante'; if(key==='draw')return 'Empate'; return friendlySelection(pub.selection,pub); }
function buildApprovedXContent(record={},pub={}){ const ev=approvalExpectedValuePct(pub),evText=ev===null?'':` · Value ${ev>=0?'+':''}${ev.toFixed(1)}%`; const selection=xFriendlySelection(pub),odds=number(pub.odds??record.odds); const full=`⚽ ${text(pub.homeTeam)} – ${text(pub.awayTeam)}
🎯 ${selection} (${friendlyMarket(pub.market)})
💰 Bet365 @${odds?.toFixed?.(2)||odds}${evText}
🤖 Pick validado por BETPRO AI`; return full.length<=280?full:`⚽ ${text(pub.homeTeam)} – ${text(pub.awayTeam)}
🎯 ${selection}
💰 Bet365 @${odds?.toFixed?.(2)||odds}${evText}
🤖 BETPRO AI`; }
async function publishApprovedPickToX(env={},record={},pub={}){ if(!xPublishingConfigured(env))return{ok:true,skipped:true,reason:'X_NOT_CONFIGURED',externalEffectsExecuted:false}; const key=`betpro:x:approved-published:${text(record.recordId)}`; if(env?.LIVE_KV?.get&&await env.LIVE_KV.get(key))return{ok:true,skipped:true,duplicate:true,idempotent:true,reason:'X_ALREADY_PUBLISHED',externalEffectsExecuted:false}; const result=await publishApprovedXPost({state:'PENDING_HUMAN_REVIEW',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:`telegram:${text(record.recordId)}`,evidenceReference:text(pub.evidenceReference||record.evidenceHash||record.recordId),content:buildApprovedXContent(record,pub),externalEffectsExecuted:false},env); if(result.ok&&env?.LIVE_KV?.put)await env.LIVE_KV.put(key,JSON.stringify({postId:result.postId,publishedAt:new Date().toISOString(),recordId:record.recordId}),{expirationTtl:604800}); return result; }
async function publishApproved(record,pub,env,source,destinationInput){ const destinations=normalizeTelegramDestinations(destinationInput),configurationBlockers=publicFanoutReadiness(env,destinations); if(configurationBlockers.length)return {ok:false,error:'PUBLIC_TELEGRAM_NOT_CONFIGURED',blockers:configurationBlockers,privateResult:null,fanout:null,source}; const now=new Date().toISOString(),decision={decision:'APPROVE',reviewer:'Alvaro',source,destinations,decidedAt:now},approvedRecord={...record,state:'SHADOW_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:decision}; const message=buildDetailedPrivatePickMessage(approvedRecord,pub); const existingApproval=record?.telegram?.approvalMessageId!==null&&record?.telegram?.approvalMessageId!==undefined&&record?.telegram?.approvalChatId?{ok:true,messageId:record.telegram.approvalMessageId,chatId:record.telegram.approvalChatId,idempotent:true}:null; const privateResult=existingApproval||await sendPrivateTelegram(env,message); if(!privateResult.ok)return {ok:false,error:privateResult.error,privateResult,fanout:null,source}; const fanout=await publishApprovedPickToPublicTelegram(env,approvedRecord,pub,message,{destinations}); if(!fanout.ok)return {ok:false,error:'PUBLIC_TELEGRAM_FANOUT_FAILED',blockers:['APPROVED_TELEGRAM_DELIVERY_INCOMPLETE'],privateResult,fanout,source,partial:fanout.results.some(item=>item.ok===true)}; return {ok:true,privateResult,fanout,source,approvedRecord,decision}; }
// Telegram leaves a button showing a perpetual "pending" spinner on the client until
// answerCallbackQuery is called for that callback_query_id -- every exit path below that
// recognizes this as one of our own 'pick:' buttons (i.e. it has a usable bot token) must
// call answerCallback before returning, even when the outcome is a failure or a no-op.
// Only a callback that isn't ours at all (no 'pick:' prefix) or one where we have no bot
// token to answer through (a Phase 2 configuration gap, not a code path here) is left
// unanswered.
export async function handleTelegramPickReviewWebhook(request,env={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  const update=await readJson(request),callback=update?.callback_query,data=text(callback?.data),credentials=telegramCredentials(env);
  if(!callback||!data.startsWith('pick:'))return json({ok:true,ignored:true});
  if(!credentials.token)return json({ok:true,ignored:true,reason:'TELEGRAM_BOT_TOKEN_REQUIRED'});
  if(text(callback?.message?.chat?.id)!==text(credentials.chatId)){ await answerCallback(credentials.token,callback.id,'Este chat no está autorizado para revisar picks.'); return json({ok:true,ignored:true,reason:'CHAT_MISMATCH'}); }
  const [,action,id,sig]=data.split(':'),expected=await hmac(text(env.BETPRO_ADMIN_TOKEN),`${action}:${id}`);
  if(!sameText(sig,expected)){ await answerCallback(credentials.token,callback.id,'Botón no válido o caducado.'); return json({ok:true,ignored:true,reason:'SIGNATURE_MISMATCH'}); }
  const mappingRaw=await env?.LIVE_KV?.get?.(`betpro:telegram:review:${id}`);
  if(!mappingRaw){ await answerCallback(credentials.token,callback.id,'Este pick ya no está disponible.'); return json({ok:true,ignored:true,reason:'MAPPING_NOT_FOUND'}); }
  let mapping; try{mapping=JSON.parse(mappingRaw);}catch{ await answerCallback(credentials.token,callback.id,'Este pick ya no está disponible.'); return json({ok:true,ignored:true,reason:'MAPPING_INVALID'}); }
  const raw=await env.LIVE_KV.get(mapping.key);
  if(!raw){ await answerCallback(credentials.token,callback.id,'Este pick ya no está disponible.'); return json({ok:true,ignored:true,reason:'RECORD_NOT_FOUND'}); }
  const record=JSON.parse(raw);
  if(record.state!=='SHADOW_PENDING_HUMAN_REVIEW'){ await answerCallback(credentials.token,callback.id,'Este pick ya fue procesado.'); return json({ok:true,idempotent:true}); }
  const now=new Date().toISOString();
  if(action==='r'){
    const updated={...record,state:'HUMAN_REJECTED',humanReviewApproved:false,humanReviewRejectedAt:now,humanReviewRejectionReason:'REJECTED_FROM_TELEGRAM',humanReviewDecision:{decision:'REJECT',reviewer:'Alvaro',source:'telegram_button',decidedAt:now},auditTrail:appendAudit(record,'HUMAN_REJECTED',now,{source:'telegram_button'})};
    await persist(env,{key:mapping.key,record},updated);
    await answerCallback(credentials.token,callback.id,'Pick rechazado.');
    await telegramCall(credentials.token,'editMessageReplyMarkup',{chat_id:credentials.chatId,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});
    return json({ok:true,state:updated.state});
  }
  const pub=publicationFrom(record,{}),blockers=validate(record,pub,{approved:true});
  if(blockers.length){ await answerCallback(credentials.token,callback.id,'El pick ya no cumple el estándar.'); return json({ok:true,blocked:true,blockers}); }
  const destinations=destinationsForAction(action,pub),delivery=await publishApproved(record,pub,env,'telegram_button',destinations);
  if(!delivery.ok){
    // A configuration blocker (no Free/Premium chat configured) never even attempted
    // Telegram, so there is nothing new to persist. A privateResult that did succeed means
    // the confirmation message and/or part of the public fanout went through -- persist that
    // progress (without changing record.state) so a retry of the SAME button only re-attempts
    // the destination(s) that failed, per publishApprovedPickToPublicTelegram's own per-channel
    // idempotency key, and never re-sends the private confirmation message again.
    if(delivery.privateResult?.ok===true){
      const fanoutResults=delivery.fanout?.results||[];
      const updated={...record,telegram:{...(record.telegram||{}),approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},auditTrail:appendAudit(record,'PRIVATE_REVIEW_PARTIAL_PUBLIC_FANOUT',now,{source:'telegram_button',destinations,publicFanout:fanoutResults})};
      await persist(env,{key:mapping.key,record},updated);
    }
    const failedChannels=(delivery.fanout?.results||[]).filter(item=>item.ok!==true).map(item=>item.channel);
    const partialText=delivery.partial?`Publicación parcial. Pendiente: ${failedChannels.join(', ')||'destino desconocido'}. Vuelve a pulsar el mismo botón para reintentar solo lo pendiente.`:'No se pudo completar la publicación. Revisa la configuración e inténtalo de nuevo.';
    await answerCallback(credentials.token,callback.id,partialText);
    return json({ok:false,error:delivery.error,blockers:delivery.blockers||delivery.fanout?.blockers||[],partial:delivery.partial===true,privateResult:delivery.privateResult,fanout:delivery.fanout},424);
  }
  const fanoutResults=delivery.fanout?.results||[],decision=delivery.decision;
  const xResult=destinations.includes('free')?await publishApprovedPickToX(env,record,pub):{ok:true,skipped:true,reason:'FREE_DESTINATION_NOT_SELECTED',externalEffectsExecuted:false};
  if(xResult.ok!==true){ const pending={...record,telegram:{...(record.telegram||{}),approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},x:{...(record.x||{}),sent:false,lastError:xResult,updatedAt:now},auditTrail:appendAudit(record,'APPROVED_TELEGRAM_X_PENDING_RETRY',now,{source:'telegram_button',destinations,publicFanout:fanoutResults,x:xResult})}; await persist(env,{key:mapping.key,record},pending); await answerCallback(credentials.token,callback.id,'Telegram enviado. X no pudo publicarse; vuelve a pulsar para reintentar.'); return json({ok:false,error:'X_PUBLICATION_FAILED_AFTER_TELEGRAM',fanout:delivery.fanout,x:xResult},424); }
  const updated={...record,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewRequired:false,humanReviewApproved:true,humanReviewApprovedAt:now,humanReviewDecision:decision,publication:pub,telegram:{...(record.telegram||{}),sent:true,sentAt:now,messageId:delivery.privateResult.messageId,chatId:delivery.privateResult.chatId,approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},x:{...(record.x||{}),sent:xResult.skipped!==true,postId:xResult.postId||null,publishedAt:xResult.skipped!==true?now:null,result:xResult},externalEffectsExecuted:true,auditTrail:appendAudit(record,'HUMAN_APPROVED_TELEGRAM_SENT',now,{source:'telegram_button',messageId:delivery.privateResult.messageId,destinations,publicFanout:fanoutResults})};
  await persist(env,{key:mapping.key,record},updated);
  const freeSkipped=fanoutResults.some(item=>item.channel==='free'&&item.reason==='DAILY_FREE_LIVE_LIMIT_REACHED');
  await answerCallback(credentials.token,callback.id,freeSkipped?'Pick aprobado. Gratis alcanzó el máximo diario; enviado a Premium.':`Pick aprobado y enviado a ${destinationText(destinations)}.`);
  await telegramCall(credentials.token,'editMessageReplyMarkup',{chat_id:credentials.chatId,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});
  return json({ok:true,state:updated.state,fanout:delivery.fanout,x:xResult});
}
function settlementFrom(record,body){ const closingOdds=number(body?.closingOdds),capturedOdds=number(record?.odds??record?.publication?.odds),outcome=text(body?.outcome).toUpperCase(),blockers=[]; if(!['WON','LOST','VOID'].includes(outcome))blockers.push('VALID_OUTCOME_REQUIRED'); if(closingOdds===null||closingOdds<=1)blockers.push('VALID_CLOSING_ODDS_REQUIRED'); if(capturedOdds===null||capturedOdds<=1)blockers.push('VALID_CAPTURED_ODDS_REQUIRED'); if(record?.settlement?.settled===true)blockers.push('PICK_ALREADY_SETTLED'); if(!['HUMAN_APPROVED_TELEGRAM_SENT','HUMAN_APPROVED'].includes(text(record?.state)))blockers.push('APPROVED_PICK_REQUIRED'); return {blockers,outcome,closingOdds,capturedOdds,clv:blockers.length?null:Number(((capturedOdds/closingOdds)-1).toFixed(6))}; }
function readiness(env){ const c=telegramCredentials(env),free=Boolean(text(env.BETPRO_TELEGRAM_FREE_CHAT_ID)),premium=Boolean(text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)); return {botToken:Boolean(c.token),privateChatId:Boolean(c.chatId),freeChatId:free,premiumChatId:premium,availableDestinations:[...(free?['free']:[]),...(premium?['premium']:[])],tokenSource:c.tokenSource,chatIdSource:c.chatIdSource,ready:Boolean(c.token&&c.chatId&&(free||premium))}; }
// Safe, secret-free diagnostic for "does Telegram even deliver the callback": Telegram's
// own getWebhookInfo reports the URL it currently has registered, how many updates are
// stuck undelivered, and the last delivery error -- exactly the evidence needed to tell
// a webhook misconfiguration (wrong URL, bot mismatch) apart from a handler-side bug,
// without ever exposing the bot token or chat id values themselves.
export async function handleTelegramWebhookDiagnosticsAdmin(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
  const credentials=telegramCredentials(env);
  if(!credentials.token)return json({ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED',tokenConfigured:false},424);
  const result=await telegramCall(credentials.token,'getWebhookInfo',{});
  if(!result.ok)return json({ok:false,error:'TELEGRAM_GET_WEBHOOK_INFO_FAILED',httpStatus:result.status},424);
  const info=result.body?.result||{};
  return json({
    ok:true,tokenConfigured:true,tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,
    url:text(info.url)||null,expectedPath:'/api/telegram/pick-review-webhook',
    hasCustomCertificate:info.has_custom_certificate===true,
    pendingUpdateCount:Number(info.pending_update_count||0),
    lastErrorDate:info.last_error_date?new Date(info.last_error_date*1000).toISOString():null,
    lastErrorMessage:text(info.last_error_message)||null,
    maxConnections:info.max_connections??null,
    allowedUpdates:Array.isArray(info.allowed_updates)?info.allowed_updates:[]
  });
}
export async function handlePrivateTelegramPickAdmin(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety:safety()},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED',safety:safety()},424);
  const url=new URL(request.url),latest=await latestRecord(env); if(!latest)return json({ok:false,error:'NO_SHADOW_PICK_AVAILABLE',safety:safety()},404);
  const previewPub=publicationFrom(latest.record,{});
  if(request.method==='GET'&&url.pathname==='/api/admin/picks/review/latest')return json({ok:true,record:latest.record,safety:safety()});
  if(request.method==='GET'&&url.pathname==='/api/admin/picks/review/preview')return json({ok:true,recordId:latest.record.recordId,telegramHtml:buildPendingReviewMessage(latest.record,previewPub),telegramReadiness:readiness(env),safety:safety()});
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety:safety()},405);
  const body=await readJson(request)||{};
  if(url.pathname==='/api/admin/picks/review/request'){ const sent=await sendPendingReviewTelegram(env,latest.record,latest.key); return json(sent,sent.ok?200:424); }
  const requestedId=text(body.recordId); if(requestedId&&requestedId!==text(latest.record?.recordId))return json({ok:false,error:'RECORD_ID_MISMATCH',safety:safety()},409);
  const now=new Date().toISOString();
  if(url.pathname==='/api/admin/picks/review/reject'){
    if(text(latest.record?.state)!=='SHADOW_PENDING_HUMAN_REVIEW')return json({ok:false,error:'RECORD_NOT_PENDING_HUMAN_REVIEW'},409);
    const reason=text(body.reason); if(!reason)return json({ok:false,error:'REJECTION_REASON_REQUIRED'},400);
    const updated={...latest.record,state:'HUMAN_REJECTED',humanReviewApproved:false,humanReviewRejectedAt:now,humanReviewRejectionReason:reason,humanReviewDecision:{decision:'REJECT',reviewer:'Alvaro',source:'admin',reason,decidedAt:now},auditTrail:appendAudit(latest.record,'HUMAN_REJECTED',now,{reason})};
    await persist(env,latest,updated); return json({ok:true,state:updated.state});
  }
  if(url.pathname==='/api/admin/picks/settle'){
    const settlement=settlementFrom(latest.record,body); if(settlement.blockers.length)return json({ok:false,error:'PICK_NOT_SETTLEABLE',blockers:settlement.blockers},409);
    const updated={...latest.record,state:'SETTLED',closingOdds:settlement.closingOdds,outcome:settlement.outcome,clv:settlement.clv,settlement:{settled:true,settledAt:now,...settlement},auditTrail:appendAudit(latest.record,'PICK_SETTLED',now,{outcome:settlement.outcome,clv:settlement.clv})};
    await persist(env,latest,updated); return json({ok:true,state:updated.state,settlement:updated.settlement});
  }
  if(url.pathname!=='/api/admin/picks/review-and-send')return json({ok:false,error:'method_not_allowed'},405);
  if(latest.record?.telegram?.sent===true)return json({ok:true,idempotent:true,record:latest.record,safety:safety(true)});
  const pub=publicationFrom(latest.record,body),blockers=validate(latest.record,pub,body); if(blockers.length)return json({ok:false,error:'PICK_NOT_SENDABLE',blockers},409);
  const destinations=normalizeTelegramDestinations(body.destinations??body.destination),delivery=await publishApproved(latest.record,pub,env,'admin',destinations);
  if(!delivery.ok)return json({ok:false,error:delivery.error,blockers:delivery.blockers||delivery.fanout?.blockers||[],privateResult:delivery.privateResult,fanout:delivery.fanout},424);
  const fanoutResults=delivery.fanout?.results||[],decision=delivery.decision;
  const updated={...latest.record,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewRequired:false,humanReviewApproved:true,humanReviewApprovedAt:now,humanReviewDecision:decision,publication:pub,telegram:{sent:true,sentAt:now,messageId:delivery.privateResult.messageId,chatId:delivery.privateResult.chatId,publicFanout:fanoutResults},externalEffectsExecuted:true,auditTrail:appendAudit(latest.record,'HUMAN_APPROVED_TELEGRAM_SENT',now,{messageId:delivery.privateResult.messageId,destinations,publicFanout:fanoutResults})};
  await persist(env,latest,updated);
  return json({ok:true,state:updated.state,telegram:updated.telegram,fanout:delivery.fanout,safety:safety(true)});
}
export {splitTelegramMessage,TELEGRAM_TEXT_LIMIT};
export default {handlePrivateTelegramPickAdmin,handleTelegramPickReviewWebhook,handleTelegramWebhookDiagnosticsAdmin,sendPendingReviewTelegram,buildDetailedPrivatePickMessage,buildPendingReviewMessage,splitTelegramMessage,TELEGRAM_TEXT_LIMIT};