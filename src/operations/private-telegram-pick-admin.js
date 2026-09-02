import { buildProfessionalTipsterNarrative } from '../editorial/professional-tipster-narrative.js';
import { localizeKickoff } from '../editorial/kickoff-localization.js';
import { reservePrivateReviewNotification,releasePrivateReviewNotification } from './private-review-delivery-policy.js';
import { normalizeTelegramDestinations,publishApprovedPickToPublicTelegram,resolvePublicTelegramDestination } from './live-telegram-fanout.js';
import { splitTelegramMessage,TELEGRAM_TEXT_LIMIT } from './telegram-message-splitter.js';
import marketTaxonomy from '../ingestion/prematch-market-taxonomy.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';

const JSON_HEADERS={ 'content-type':'application/json; charset=utf-8','cache-control':'no-store' };
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const X_HASHTAGS='#BetProAI #FutbolEnDirecto #ApuestasDeportivas';
function text(value){ return String(value??'').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function json(body,status=200){ return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS}); }
function html(value){ return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function pctText(value){ const n=Number(value); if(!Number.isFinite(n))return null; return (Math.abs(n)<=1?n*100:n).toFixed(1); }
function compact(value,max=180){ const raw=text(value).replace(/\s+/g,' '); return raw.length<=max?raw:`${raw.slice(0,max-1).trim()}…`; }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length)return false; let mismatch=0; for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function safety(externalEffectsExecuted=false){ return {humanReviewRequired:true,automaticApproval:false,telegramPrivateOnly:false,x:false,betting:false,payments:false,externalEffectsExecuted}; }
async function readJson(request){ try{ const body=await request.json(); return body&&typeof body==='object'&&!Array.isArray(body)?body:null; }catch{return null;} }
async function latestRecord(env){ if(!env?.LIVE_KV?.get)return null; const pointerRaw=await env.LIVE_KV.get('betpro:shadow:picks:latest'); if(!pointerRaw)return null; let pointer; try{pointer=JSON.parse(pointerRaw);}catch{return null;} const key=text(pointer?.key); if(!key)return null; const raw=await env.LIVE_KV.get(key); if(!raw)return null; try{return {key,record:JSON.parse(raw)};}catch{return null;} }
function publicationFrom(record,body={}){ const stored=record?.publication&&typeof record.publication==='object'?record.publication:{}; return {...stored,...body,recordId:text(record?.recordId||stored.recordId),fixtureId:stored.fixtureId||record?.fixtureId||body.fixtureId,homeTeam:text(stored.homeTeam||body.homeTeam),awayTeam:text(stored.awayTeam||body.awayTeam),competition:text(stored.competition||body.competition),market:text(record?.market||stored.market||body.market),selection:text(record?.selection||stored.selection||body.selection),line:record?.line??stored.line??body.line??'',odds:number(record?.odds??stored.odds??body.odds),bookmaker:text(stored.bookmaker||body.bookmaker||'Bet365'),sportsThesis:text(stored.sportsThesis||body.sportsThesis),bet365Verified:stored.bet365Verified===true||body.bet365Verified===true,committeeApproved:stored.committeeApproved===true||body.committeeApproved===true,live:stored.live===true||body.live===true||text(stored.status||body.status).toLowerCase().includes('live'),status:text(stored.status||body.status),minute:number(stored.minute??body.minute),score:text(stored.score||body.score),entryCondition:text(stored.entryCondition||body.entryCondition),invalidationCondition:text(stored.invalidationCondition||body.invalidationCondition)}; }
function appendAudit(record,event,at,details={}){ return [...(Array.isArray(record?.auditTrail)?record.auditTrail:[]),{event,at,...details}]; }
async function persist(env,latest,updated){ await env.LIVE_KV.put(latest.key,JSON.stringify(updated)); await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key:latest.key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state})); }
function deepEvidence(pub){ const e=pub?.evidence||{}; return Boolean(pub?.sportsThesis&&text(pub.sportsThesis).length>=80&&e.historical&&(e.sporting||e.statistical)&&e.market); }
function approvalExpectedValuePct(pub={}){ return number(pub.expectedValue); }
function approvalMarketAgeSeconds(record={},now=Date.now()){ const observed=Date.parse(text(record.observedAt)); return Number.isFinite(observed)?Math.max(0,(now-observed)/1000):null; }
function validate(record,pub,body){ const blockers=[]; if(body?.approved!==true)blockers.push('EXPLICIT_HUMAN_APPROVAL_REQUIRED'); if(text(record?.state)!=='SHADOW_PENDING_HUMAN_REVIEW')blockers.push('RECORD_NOT_PENDING_HUMAN_REVIEW'); if(record?.humanReviewRequired!==true)blockers.push('HUMAN_REVIEW_REQUIRED'); if(!pub.homeTeam||!pub.awayTeam)blockers.push('TEAMS_REQUIRED'); if(!pub.market||!pub.selection)blockers.push('MARKET_SELECTION_REQUIRED'); if(pub.odds===null||pub.odds<=1)blockers.push('VALID_ODDS_REQUIRED'); if(pub.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED'); if(pub.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED'); const evPct=approvalExpectedValuePct(pub); if(evPct===null||evPct<2)blockers.push('EXPECTED_VALUE_BELOW_APPROVAL_FLOOR'); const age=approvalMarketAgeSeconds(record); if(age===null||age>900)blockers.push('MARKET_EVIDENCE_STALE'); const minOdd=number(pub.minimumAcceptableOdd); if(minOdd!==null&&pub.odds!==null&&pub.odds<minOdd)blockers.push('BET365_ODDS_BELOW_MINIMUM'); if(pub.odds>=3.5&&!deepEvidence(pub))blockers.push('HIGH_ODDS_REINFORCED_EVIDENCE_REQUIRED'); return [...new Set(blockers)]; }

const MARKET_LABELS={match_winner:'Resultado final (1X2)',h2h:'Resultado final (1X2)',draw_no_bet:'Empate no válido',double_chance:'Doble oportunidad',asian_handicap:'Hándicap asiático',spreads:'Hándicap',totals:'Total de goles',over_under:'Total de goles',total_goals_live:'Total de goles LIVE',first_half_total_goals_live:'Goles 1ª parte',btts:'Ambos equipos marcan',both_teams_to_score:'Ambos equipos marcan',btts_live:'Ambos marcan',team_totals:'Goles del equipo',corners:'Córners',corners_live:'Córners LIVE',cards:'Tarjetas',cards_live:'Tarjetas LIVE',shots:'Tiros',shots_live:'Tiros LIVE',next_goal:'Próximo gol',asian_handicap_live:'Hándicap asiático LIVE',player_props:'Rendimiento de jugador'};
const SELECTION_LABELS={home:'Victoria local',away:'Victoria visitante',draw:'Empate',yes:'Sí',no:'No',over:'Más de',under:'Menos de'};
const DEPARTMENT_LABELS={historical:'Histórico',history:'Histórico',sporting:'Lectura deportiva',sports:'Lectura deportiva',market:'Mercado',news:'Noticias y contexto',devils_advocate:'Revisión crítica',risk:'Control de riesgos'};
// Restores the English-boilerplate-to-Spanish translations dropped by 5fb4c834: some
// upstream committee-vote reasons are template strings emitted in English (e.g. "Historical
// sample available.", "Selection-specific ... evidence.") and must never reach the CEO-facing
// dossier untranslated.
const TRANSLATIONS=[[/Selection-specific/gi,'Específico para la selección'],[/Historical sample available/gi,'La muestra histórica está disponible'],[/\bsupported\b/gi,'disponible'],[/\bavailable\b/gi,'disponible']];
function sanitize(value){ let output=text(value).replace(/API[- ]?Football|Odds[- ]?API(?:\.io)?|The Odds API|Bet API/gi,'la fuente de datos verificada').replace(/\bdevils_advocate\b/gi,'revisión crítica'); for(const [pattern,replacement] of TRANSLATIONS)output=output.replace(pattern,replacement); return output.replace(/\s+([.,;:])/g,'$1').replace(/\s{2,}/g,' ').trim(); }
function friendlyMarket(value){ const raw=text(value),key=raw.toLowerCase(); return MARKET_LABELS[key]||raw.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()); }
function isLineBearingMarket(pub){ const family=marketTaxonomy.canonicalMarketFamily(pub.family||pub.market); return marketTaxonomy.LINE_REQUIRED_FAMILIES.has(family)||marketTaxonomy.TWO_WAY_HANDICAP_FAMILIES.has(family); }
function friendlySelection(value,pub){ const raw=text(value),key=raw.toLowerCase(); let base=SELECTION_LABELS[key]||(key==='home_team'?pub.homeTeam:key==='away_team'?pub.awayTeam:key==='home'?pub.homeTeam:key==='away'?pub.awayTeam:raw.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())); if(key==='home'&&pub.live)base=pub.homeTeam||base;if(key==='away'&&pub.live)base=pub.awayTeam||base; return isLineBearingMarket(pub)&&pub.line!==null&&pub.line!==undefined&&text(pub.line)?`${base} ${pub.line}`:base; }
function kickoffLines(pub){ if(!pub.kickoff)return ['🕒 <b>Prepartido</b>']; const localized=localizeKickoff(pub.kickoff,pub.venueTimeZone); if(!localized.ok)return ['🕒 <b>Prepartido</b>']; return [localized.venue?`🕒 <b>Prepartido</b> · ${html(localized.venue)}`:'🕒 <b>Prepartido</b>',`🇪🇸 <b>Hora España:</b> ${html(localized.madrid)}`]; }
function narrativeInput(pub){ return {...pub,modelProbability:pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability,edge:pub.edge??pub.marketIntelligence?.selectedEdge,evidence:{historical:pub.evidence?.historical,sporting:pub.evidence?.statistical||pub.evidence?.sporting,market:pub.evidence?.market,liveStatistics:pub.evidence?.liveStatistics}}; }
function meaningful(value){ const raw=sanitize(value); return raw&&raw!=='—'&&!/^(undefined|null|n\/a)$/i.test(raw)?raw:''; }
// Restores the real, hierarchical 5/10/20 + venue-relevant band breakdown summarizeForm()
// already computes (intelligence-evidence-join.js) -- PR #808 review, 2026-07-30 incident.
// Every count here is the REAL number of matches found, never the nominal target: if only 13
// games exist, "últimos 20" shows 13, with an explicit note, rather than silently presenting a
// smaller real sample as if it were the full requested depth.
function formatBandLine(label,band,nominal){
  if(!band)return `• ${label}: no disponible en este expediente (formato de datos anterior).`;
  if(!band.matches)return `• ${label}: sin partidos verificados en la muestra.`;
  const note=nominal&&band.matches<nominal?` <i>(muestra real: ${html(band.matches)} de ${html(nominal)} solicitados)</i>`:'';
  return `• ${label}${note}: ${html(band.matches)} partidos · ${html(band.wins)}V-${html(band.draws)}E-${html(band.losses)}D · ${html(band.goalsFor)}-${html(band.goalsAgainst)} goles (media ${html(band.averageGoalsFor)}-${html(band.averageGoalsAgainst)})`;
}
function formBandsSection(pub){
  const sporting=pub.evidence?.sporting||pub.evidence?.statistical||{},homeForm=sporting.homeForm,awayForm=sporting.awayForm;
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
// Restores the evidenceParagraph() computation dropped by the "decision-first" rewrite --
// PR #808 review, 2026-07-30/08-03 incidents. 'historical' additionally surfaces the verified
// competition round/leg (knockoutStage) and, for a two-legged tie's second leg, either the real
// verified first-leg score+aggregate (firstLegContext.verified) or an explicit disclosure that it
// could not be verified -- never a fabricated or silently-omitted eliminatoria narrative.
function evidenceParagraph(kind,value){
  if(!value)return '';
  if(typeof value!=='object')return sanitize(value);
  const parts=[],recent=value.recentSample||{},h2h=value.headToHead||{};
  if(kind==='historical'){
    if(recent.homeMatches||recent.awayMatches)parts.push(`La muestra reúne ${recent.homeMatches||0} partidos recientes del local y ${recent.awayMatches||0} del visitante.`);
    if(recent.homeMatchesAvailable>recent.homeMatches||recent.awayMatchesAvailable>recent.awayMatches)parts.push(`La profundidad histórica real disponible es de ${recent.homeMatchesAvailable||0} partidos del local y ${recent.awayMatchesAvailable||0} del visitante.`);
    if(h2h.matches)parts.push(`El historial directo aporta ${h2h.matches} enfrentamientos finalizados.`);
    if(value.sampleSize)parts.push(`La base histórica total comprende ${value.sampleSize} observaciones.`);
    if(value.knockoutStage?.isTwoLeggedTie)parts.push(`Ronda de competición verificada por el proveedor: ${sanitize(value.knockoutStage.round)}${value.knockoutStage.isSecondLeg?' (partido de vuelta)':value.knockoutStage.isFirstLeg?' (partido de ida)':''}.`);
    if(value.knockoutStage?.isSecondLeg){
      if(value.firstLegContext?.verified)parts.push(`Ida verificada: ${sanitize(value.firstLegContext.firstLegHomeTeam)} ${value.firstLegContext.firstLegScore} ${sanitize(value.firstLegContext.firstLegAwayTeam)}. Global antes de la vuelta: ${value.firstLegContext.aggregateHomeGoals}-${value.firstLegContext.aggregateAwayGoals}.`);
      else parts.push('El resultado de la ida no pudo verificarse con los datos disponibles; no se presenta ninguna tesis de eliminatoria basada en él.');
    }
  }
  if(kind==='sporting'){
    if(value.shots!==undefined)parts.push(`Se registran ${value.shots} tiros.`);
    if(value.shotsOnTarget!==undefined)parts.push(`${value.shotsOnTarget} fueron a puerta.`);
    if(value.corners!==undefined)parts.push(`El partido acumula ${value.corners} córners.`);
    if(value.recentForm)parts.push(`La forma reciente se valora como ${sanitize(value.recentForm)}.`);
    if(value.homeAdvantage===true)parts.push('La condición de local aporta contexto favorable, sin garantizar el resultado.');
  }
  if(kind==='market'){
    if(value.bookmakers)parts.push(`La señal fue contrastada entre ${value.bookmakers} operadores.`);
    if(value.impliedProbability!==undefined)parts.push(`La cuota implica aproximadamente un ${(Number(value.impliedProbability)*100).toFixed(1)}%.`);
    if(value.modelProbability!==undefined)parts.push(`La estimación propia alcanza el ${(Number(value.modelProbability)*100).toFixed(1)}%.`);
    if(value.edge!==undefined)parts.push(`La ventaja estimada es de ${(Number(value.edge)*100).toFixed(1)} puntos porcentuales.`);
  }
  return parts.join(' ');
}
function contextLines(pub){ const context=pub.context||pub.news||pub.environment||{},news=Array.isArray(pub.newsItems)?pub.newsItems:Array.isArray(context.news)?context.news:[],rows=[];for(const item of news.slice(0,4)){if(item?.verified===true||item?.sourceVerified===true||typeof item==='string'){const rendered=meaningful(item?.summary||item);if(rendered)rows.push(`• ${html(rendered)}`);}}return rows; }
function committeeRows(pub){ const votes=Array.isArray(pub?.committee?.votes)?pub.committee.votes:[]; const rows=votes.slice(0,6).map(v=>{if(typeof v!=='object'){const reason=meaningful(v);return reason?`✅ ${html(reason)}`:null;}const reason=meaningful(v.reason||v.summary);if(!reason)return null;const key=text(v.department||v.name).toLowerCase(),label=DEPARTMENT_LABELS[key]||'Revisión especializada',approved=v.veto===true||v.approved===false?'❌':'✅';return`${approved} <b>${html(label)}:</b> ${html(reason)}`;}).filter(Boolean);return rows.length?rows:['✅ Evidencia, Value y riesgos revisados sin vetos activos.']; }
// OBJETIVO 4 (2026-08-03): renders the real, per-selection average odd + de-vigged implied
// probability computed upstream (odds-api-io-bet365-adapter.js's discardedMarketConsensus) for
// an alternative market that ALSO reached genuine consensus on this same fixture -- never a
// fabricated number, only what was actually observed across the real consensus bookmakers.
// "Motor de decisión y selección" fix (2026-08-03): a discarded-market entry can also be a
// FULLY MODELED real alternative (pick-pipeline-orchestrator.js's evaluatedAlternative()) --
// its own real modelProbabilityPct/expectedValuePct are rendered directly, checked first since
// this is strictly better evidence than the market-implied-only `selections[]` shape.
function discardedMarketDetailLine(item,pub){
  if(item.modelProbabilityPct!==null&&item.modelProbabilityPct!==undefined){
    const itemPub={...pub,market:item.market,family:item.market,line:item.line};
    const label=friendlySelection(item.selection,itemPub);
    const oddText=item.odd!==null&&item.odd!==undefined?` @${html(item.odd)}`:'';
    const evText=item.expectedValuePct!==null&&item.expectedValuePct!==undefined?`${item.expectedValuePct>=0?'+':''}${html(item.expectedValuePct)}%`:'—';
    return `${html(label)}${oddText} — modelo: ${html(item.modelProbabilityPct)}% prob. · EV ${evText}`;
  }
  if(!Array.isArray(item.selections)||!item.selections.length)return null;
  const itemPub={...pub,market:item.market,family:item.market,line:item.line};
  const parts=item.selections.filter(entry=>entry.averageOdd!==null&&entry.averageOdd!==undefined).map(entry=>{
    const label=friendlySelection(entry.selection,itemPub);
    const prob=entry.impliedProbabilityPct!==null&&entry.impliedProbabilityPct!==undefined?` (${html(entry.impliedProbabilityPct)}%)`:'';
    return `${html(label)} ${html(entry.averageOdd)}${prob}`;
  });
  return parts.length?parts.join(' · '):null;
}
function discardedRows(pub){
  const values=pub.discardedMarkets||pub.marketIntelligence?.discardedMarkets||pub.marketIntelligence?.discardedCandidates;
  if(!Array.isArray(values)||!values.length)return ['• No se afirma que otros mercados fueran comparados: el candidato recibido contiene únicamente la alternativa seleccionada.'];
  return values.slice(0,8).map(item=>{
    if(typeof item==='string'){const v=meaningful(item);return v?`• ${html(v)}`:null;}
    const reason=meaningful(item.reason||item.rejectionReason||(Array.isArray(item.rejectionReasons)?item.rejectionReasons.join(', '):''));
    const detail=discardedMarketDetailLine(item,pub);
    if(!reason&&!detail)return null;
    const depthNote=Number.isFinite(item.bookmakerCount)?` <i>(${html(item.bookmakerCount)} casas en consenso real)</i>`:'';
    const detailLine=detail?` — ${detail}`:'';
    return `• <b>${html(friendlyMarket(item.market||item.name||'Alternativa'))}${depthNote}:</b>${detailLine}${reason?` ${html(reason)}`:''}`;
  }).filter(Boolean);
}
function stripInternalTerms(message,pub){
  const homeTeam=text(pub.homeTeam)||'el equipo local',awayTeam=text(pub.awayTeam)||'el equipo visitante';
  return text(message).replace(/\bhome\b/gi,homeTeam).replace(/\baway\b/gi,awayTeam);
}
function valueRows(pub){ const rows=[],prob=pctText(pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability),fair=number(pub.fairOdds),ev=approvalExpectedValuePct(pub),minOdd=number(pub.minimumAcceptableOdd);if(prob!==null)rows.push(`<b>Probabilidad BetPro:</b> ${html(prob)}%`);if(fair!==null)rows.push(`<b>Cuota justa:</b> ${html(fair.toFixed(2))}`);if(ev!==null)rows.push(`<b>EV:</b> ${html(`${ev>=0?'+':''}${ev.toFixed(1)}%`)}`);if(minOdd!==null)rows.push(`<b>Precio mínimo válido:</b> ${html(minOdd.toFixed(2))}`);return rows; }
// baseLines() keeps the "decision-first" title/APUESTA/VALUE framing introduced by
// 5fb4c834, but restores the evidence-quality sections that rewrite silently dropped
// (each pinned by tests/private-telegram-pick-admin.test.js against the pre-5fb4c834
// reference implementation): the two distinct probability/quality lines (2026-07-30
// incident), the full 5/10/20 form-band breakdown, the historical/sporting/market
// evidenceParagraph() sections (including knockoutStage/firstLegContext handling), and
// the real per-selection/modeled discarded-market detail lines (OBJETIVO 3/4, PR #808).
function baseLines(record,pub,title){
  const n=buildProfessionalTipsterNarrative(narrativeInput(pub)),
        live=pub.live===true||text(pub.status).toLowerCase().includes('live'),
        openingText=meaningful(n.opening),
        thesisText=meaningful(pub.sportsThesis||n.thesis),
        valueNarrative=meaningful(n.value),
        risk=meaningful((Array.isArray(pub.risks)&&pub.risks[0])||n.risk),
        bandsSection=formBandsSection(pub),
        sportingText=evidenceParagraph('sporting',pub.evidence?.statistical||pub.evidence?.sporting),
        historicalText=evidenceParagraph('historical',pub.evidence?.historical),
        marketText=evidenceParagraph('market',pub.evidence?.market),
        context=contextLines(pub),
        discarded=discardedRows(pub),
        probPct=pctText(pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability),
        qualityPct=pctText(pub.confidence);
  const lines=[
    title,'',
    `⚽ <b>${html(pub.homeTeam)} vs ${html(pub.awayTeam)}</b>`,
    pub.competition?`🏆 ${html(pub.competition)}`:null,
    ...(live?[`⏱ <b>LIVE${pub.minute!==null&&pub.minute!==undefined?` ${html(pub.minute)}'`:''}</b>${pub.score?` · ${html(pub.score)}`:''}`]:kickoffLines(pub)),
    '',
    '🎯 <b>APUESTA</b>',
    `<b>${html(friendlyMarket(pub.market))} — ${html(friendlySelection(pub.selection,pub))}</b>`,
    `💰 <b>Bet365 @${html(pub.odds)}</b>`,
    // 2026-07-30 incident: probability of the selection and the expediente's data-completeness
    // quality must always be two separate, separately labeled lines -- never a single
    // "confidence" figure that reads as the odds of winning.
    probPct!==null?`<b>Probabilidad estimada de acierto:</b> ${html(probPct)}%`:null,
    qualityPct!==null?`<b>Calidad técnica del expediente:</b> ${html(qualityPct)}% <i>(no es la probabilidad de acierto)</i>`:null,
    '',
    ...(valueRows(pub).length?['🔥 <b>VALUE</b>',...valueRows(pub),'']:[]),
    ...(openingText?['🧭 <b>LECTURA DIFERENCIAL</b>',html(openingText),'']:[]),
    ...(thesisText?['🧠 <b>TESIS PROFESIONAL</b>',html(thesisText),'']:[]),
    ...(valueNarrative?['💎 <b>DÓNDE ESTÁ EL VALOR</b>',html(valueNarrative),'']:[]),
    ...(sportingText?['📊 <b>EVIDENCIA DEPORTIVA Y ESTADÍSTICA</b>',html(sportingText),'']:[]),
    ...(bandsSection.length?['📈 <b>PROFUNDIDAD HISTÓRICA POR BLOQUES (5/10/20)</b>',...bandsSection,'']:[]),
    ...(historicalText?['📚 <b>EVIDENCIA HISTÓRICA</b>',html(historicalText),'']:[]),
    ...(marketText?['💹 <b>EVIDENCIA DE MERCADO</b>',html(marketText),'']:[]),
    ...(context.length?['📰 <b>CONTEXTO VERIFICADO</b>',...context,'']:[])
  ];
  if(live&&(pub.entryCondition||pub.invalidationCondition)){
    lines.push('📡 <b>CONDICIONES LIVE</b>');
    if(pub.entryCondition)lines.push(`✅ Entrar solo si: ${html(sanitize(pub.entryCondition))}`);
    if(pub.invalidationCondition)lines.push(`⛔ Invalidar si: ${html(sanitize(pub.invalidationCondition))}`);
    lines.push('');
  }
  if(risk)lines.push('⚠️ <b>RIESGO SIN MAQUILLAJE</b>',html(risk),'');
  if(discarded.length)lines.push('🚫 <b>ALTERNATIVAS Y DESCARTES</b>',...discarded,'');
  lines.push(
    '🏛 <b>COMITÉ</b>',
    ...committeeRows(pub),
    pub.committee?.vetoes?.length?`❌ <b>Vetos:</b> ${html(pub.committee.vetoes.map(sanitize).filter(Boolean).join(' · '))}`:'✅ <b>Vetos activos:</b> Ninguno',
    '',
    '🏁 <b>CONCLUSIÓN BETPRO AI</b>',
    html(meaningful(n.conclusion)||'La entrada solo es válida mientras se mantengan el precio, la identidad del mercado y las condiciones verificadas.'),
    '',
    '✅ Cuota verificada en Bet365',
    '👤 Revisión humana obligatoria antes de publicar'
  );
  return stripInternalTerms(lines.filter(v=>v!==null&&v!==undefined).join('\n').replace(/\n{3,}/g,'\n\n'),pub);
}
export function buildDetailedPrivatePickMessage(record,pub){ return `${baseLines(record,pub,'✅ <b>BETPRO AI · PICK APROBADO</b>')}\n\n👤 Aprobado por Álvaro\n18+ · Juego responsable.`; }
export function buildPendingReviewMessage(record,pub){ return `${baseLines(record,pub,'🔔 <b>BETPRO AI · REVISIÓN FINAL</b>')}\n\nDecide solo sobre la apuesta exacta y la cuota Bet365 mostradas arriba.`; }

function telegramCredentials(env={}){ const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID),canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID); if(alertToken&&alertChatId)return {token:alertToken,chatId:alertChatId,tokenSource:'BETPRO_ALERT_BOT_TOKEN',chatIdSource:'BETPRO_ALERT_CHAT_ID'}; if(canonicalToken&&canonicalChatId)return {token:canonicalToken,chatId:canonicalChatId,tokenSource:'TELEGRAM_BOT_TOKEN',chatIdSource:'TELEGRAM_CHAT_ID'}; return {token:alertToken||canonicalToken,chatId:alertChatId||canonicalChatId,tokenSource:alertToken?'BETPRO_ALERT_BOT_TOKEN':canonicalToken?'TELEGRAM_BOT_TOKEN':null,chatIdSource:alertChatId?'BETPRO_ALERT_CHAT_ID':canonicalChatId?'TELEGRAM_CHAT_ID':null}; }
async function telegramCall(token,method,payload){ const response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}); let body=null; try{body=await response.json();}catch{} return {ok:response.ok&&body?.ok===true,status:response.status,body}; }
async function hmac(secret,value){ const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']); const signed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)); return [...new Uint8Array(signed)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,12); }
async function reviewId(recordId){ const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(recordId)); return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,16); }
async function sendPrivateTelegram(env,message,replyMarkup){ const credentials=telegramCredentials(env),{token,chatId}=credentials;if(!token)return{ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'};if(!chatId)return{ok:false,error:'TELEGRAM_CHAT_ID_REQUIRED'};const chunks=splitTelegramMessage(message);let final=null;for(let i=0;i<chunks.length;i+=1){const isLast=i===chunks.length-1,result=await telegramCall(token,'sendMessage',{chat_id:chatId,text:chunks[i],parse_mode:'HTML',disable_web_page_preview:true,...(isLast&&replyMarkup?{reply_markup:replyMarkup}:{})});const errorCode=number(result.body?.error_code);if(!result.ok)return{ok:false,error:'TELEGRAM_SEND_FAILED',httpStatus:result.status,errorCode,detail:text(result.body?.description),chunkIndex:i,chunkCount:chunks.length};final=result;}const messageId=number(final?.body?.result?.message_id);if(messageId===null)return{ok:false,error:'TELEGRAM_MESSAGE_ID_MISSING',httpStatus:final?.status??0,detail:text(final?.body?.description)};return{ok:true,messageId,chatId:String(final.body?.result?.chat?.id??chatId),credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},chunkCount:chunks.length}; }
function isLive(pub={}){ return pub.live===true||text(pub.status).toLowerCase().includes('live'); }
function destinationsForAction(action){ if(action==='f')return['free'];if(action==='p')return['premium'];return['free','premium']; }
function destinationText(destinations){ if(destinations.length===1&&destinations[0]==='free')return'Gratis';if(destinations.length===1&&destinations[0]==='premium')return'Premium';return'Gratis y Premium'; }
async function reviewKeyboard(secret,id){ const freeSig=await hmac(secret,`f:${id}`),premiumSig=await hmac(secret,`p:${id}`),bothSig=await hmac(secret,`b:${id}`),rejectSig=await hmac(secret,`r:${id}`);return{inline_keyboard:[[{text:'🆓 APROBAR → GRATIS',callback_data:`pick:f:${id}:${freeSig}`}],[{text:'⭐ APROBAR → PREMIUM',callback_data:`pick:p:${id}:${premiumSig}`}],[{text:'🚀 APROBAR → AMBOS',callback_data:`pick:b:${id}:${bothSig}`}],[{text:'❌ DESCARTAR',callback_data:`pick:r:${id}:${rejectSig}`}]]}; }
export async function sendPendingReviewTelegram(env,record,key){ const credentials=telegramCredentials(env),pub=publicationFrom(record,{});if(!credentials.token||!credentials.chatId||!env?.LIVE_KV?.put)return{ok:false,error:'TELEGRAM_REVIEW_NOT_CONFIGURED'};const reservation=await reservePrivateReviewNotification(env,record,pub);if(!reservation.ok)return reservation;if(reservation.duplicate)return{ok:true,idempotent:true,duplicate:true,reason:'REVIEW_OPPORTUNITY_ALREADY_NOTIFIED',fingerprint:reservation.fingerprint};const id=await reviewId(record.recordId),secret=text(env.BETPRO_ADMIN_TOKEN);try{await env.LIVE_KV.put(`betpro:telegram:review:${id}`,JSON.stringify({key,recordId:record.recordId}),{expirationTtl:172800});const base=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(credentials.token,'setWebhook',{url:`${base}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']});const sent=await sendPrivateTelegram(env,buildPendingReviewMessage(record,pub),await reviewKeyboard(secret,id));if(!sent.ok){await releasePrivateReviewNotification(env,reservation);return sent;}return{...sent,reviewId:id,fingerprint:reservation.fingerprint};}catch(error){await releasePrivateReviewNotification(env,reservation);return{ok:false,error:'TELEGRAM_REVIEW_SEND_FAILED',detail:text(error?.message||error)};} }
async function answerCallback(token,id,value,alert=false){ if(id)await telegramCall(token,'answerCallbackQuery',{callback_query_id:id,text:text(value).slice(0,190),show_alert:alert}); }
function publicFanoutReadiness(env={},destinations=[]){ const blockers=[];for(const channel of destinations){const resolved=resolvePublicTelegramDestination(env,channel);if(!resolved.ok)blockers.push(resolved.reason||'PUBLIC_TELEGRAM_NOT_CONFIGURED');}if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)blockers.push('LIVE_KV_REQUIRED');return[...new Set(blockers)]; }
function xPublishingConfigured(env={}){ return ['BETPRO_X_CONSUMER_KEY','BETPRO_X_CONSUMER_SECRET','BETPRO_X_ACCESS_TOKEN','BETPRO_X_ACCESS_TOKEN_SECRET'].every(key=>Boolean(text(env[key]))); }
function buildApprovedXContent(record={},pub={}){ const minute=pub.minute!==null&&pub.minute!==undefined?`${pub.minute}'`:'LIVE',selection=`${friendlyMarket(pub.market)} · ${friendlySelection(pub.selection,pub)}`,odds=number(pub.odds??record.odds),ev=approvalExpectedValuePct(pub),prob=pctText(pub.modelProbability??pub.probability??pub.evidence?.market?.modelProbability),lines=['🚨 PICK LIVE · BETPRO AI',`⚽ ${pub.homeTeam} vs ${pub.awayTeam}${isLive(pub)?` · ${minute}${pub.score?` · ${pub.score}`:''}`:''}`,`🎯 ${selection}`,`💰 Bet365 @${odds?.toFixed?.(2)||odds}`,prob!==null||ev!==null?`🔥${prob!==null?` P ${Number(prob).toFixed(0)}%`:''}${ev!==null?` · EV ${ev>=0?'+':''}${ev.toFixed(1)}%`:''}`:null,X_HASHTAGS].filter(Boolean);let out=lines.join('\n');if(out.length<=280)return out;out=[...lines.slice(0,4),lines[4],X_HASHTAGS].filter(Boolean).join('\n');return out.slice(0,280); }
async function publishApprovedPickToX(env={},record={},pub={}){ if(!xPublishingConfigured(env))return{ok:true,skipped:true,reason:'X_NOT_CONFIGURED',externalEffectsExecuted:false};const key=`betpro:x:approved-published:${text(record.recordId)}`;if(env?.LIVE_KV?.get&&await env.LIVE_KV.get(key))return{ok:true,skipped:true,duplicate:true,idempotent:true,reason:'X_ALREADY_PUBLISHED',externalEffectsExecuted:false};const result=await publishApprovedXPost({state:'PENDING_HUMAN_REVIEW',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:`telegram:${text(record.recordId)}`,evidenceReference:text(pub.evidenceReference||record.evidenceHash||record.recordId),content:buildApprovedXContent(record,pub),externalEffectsExecuted:false},env);if(result.ok&&env?.LIVE_KV?.put)await env.LIVE_KV.put(key,JSON.stringify({postId:result.postId,publishedAt:new Date().toISOString(),recordId:record.recordId}),{expirationTtl:604800});return result; }
async function publishApproved(record,pub,env,source,destinationInput){ const destinations=normalizeTelegramDestinations(destinationInput),configurationBlockers=publicFanoutReadiness(env,destinations);if(configurationBlockers.length)return{ok:false,error:'PUBLIC_TELEGRAM_NOT_CONFIGURED',blockers:configurationBlockers,privateResult:null,fanout:null,source};const now=new Date().toISOString(),decision={decision:'APPROVE',reviewer:'Alvaro',source,destinations,decidedAt:now},approvedRecord={...record,state:'SHADOW_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:decision},message=buildDetailedPrivatePickMessage(approvedRecord,pub),existingApproval=record?.telegram?.approvalMessageId!==null&&record?.telegram?.approvalMessageId!==undefined&&record?.telegram?.approvalChatId?{ok:true,messageId:record.telegram.approvalMessageId,chatId:record.telegram.approvalChatId,idempotent:true}:null,privateResult=existingApproval||await sendPrivateTelegram(env,message);if(!privateResult.ok)return{ok:false,error:privateResult.error,privateResult,fanout:null,source};const fanout=await publishApprovedPickToPublicTelegram(env,approvedRecord,pub,message,{destinations});if(!fanout.ok)return{ok:false,error:'PUBLIC_TELEGRAM_FANOUT_FAILED',blockers:['APPROVED_TELEGRAM_DELIVERY_INCOMPLETE'],privateResult,fanout,source,partial:fanout.results.some(item=>item.ok===true)};return{ok:true,privateResult,fanout,source,approvedRecord,decision}; }
function fanoutFailureText(delivery={}){const rows=delivery.fanout?.results||[];const failed=rows.filter(item=>item.ok!==true);if(!failed.length)return delivery.blockers?.[0]||delivery.error||'No se pudo completar la publicación.';return failed.map(item=>`${item.channel==='free'?'Gratis':'Premium'}: ${text(item.error||item.reason||item.credentialAttempts?.slice(-1)?.[0]?.error||'fallo').replaceAll('_',' ').toLowerCase()}`).join(' · '); }

export async function handleTelegramPickReviewWebhook(request,env={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);const update=await readJson(request),callback=update?.callback_query,data=text(callback?.data),credentials=telegramCredentials(env);if(!callback||!data.startsWith('pick:'))return json({ok:true,ignored:true});if(!credentials.token)return json({ok:true,ignored:true,reason:'TELEGRAM_BOT_TOKEN_REQUIRED'});if(text(callback?.message?.chat?.id)!==text(credentials.chatId)){await answerCallback(credentials.token,callback.id,'Este chat no está autorizado para revisar picks.',true);return json({ok:true,ignored:true,reason:'CHAT_MISMATCH'});}const[,action,id,sig]=data.split(':'),expected=await hmac(text(env.BETPRO_ADMIN_TOKEN),`${action}:${id}`);if(!sameText(sig,expected)){await answerCallback(credentials.token,callback.id,'Botón no válido o caducado.',true);return json({ok:true,ignored:true,reason:'SIGNATURE_MISMATCH'});}const mappingRaw=await env?.LIVE_KV?.get?.(`betpro:telegram:review:${id}`);if(!mappingRaw){await answerCallback(credentials.token,callback.id,'Este pick ya no está disponible.',true);return json({ok:true,ignored:true,reason:'MAPPING_NOT_FOUND'});}let mapping;try{mapping=JSON.parse(mappingRaw);}catch{await answerCallback(credentials.token,callback.id,'Este pick ya no está disponible.',true);return json({ok:true,ignored:true,reason:'MAPPING_INVALID'});}const raw=await env.LIVE_KV.get(mapping.key);if(!raw){await answerCallback(credentials.token,callback.id,'Este pick ya no está disponible.',true);return json({ok:true,ignored:true,reason:'RECORD_NOT_FOUND'});}const record=JSON.parse(raw);if(record.state!=='SHADOW_PENDING_HUMAN_REVIEW'){await answerCallback(credentials.token,callback.id,'Este pick ya fue procesado.');return json({ok:true,idempotent:true});}const now=new Date().toISOString();if(action==='r'){const updated={...record,state:'HUMAN_REJECTED',humanReviewApproved:false,humanReviewRejectedAt:now,humanReviewRejectionReason:'REJECTED_FROM_TELEGRAM',humanReviewDecision:{decision:'REJECT',reviewer:'Alvaro',source:'telegram_button',decidedAt:now},auditTrail:appendAudit(record,'HUMAN_REJECTED',now,{source:'telegram_button'})};await persist(env,{key:mapping.key,record},updated);await answerCallback(credentials.token,callback.id,'Pick descartado.');await telegramCall(credentials.token,'editMessageReplyMarkup',{chat_id:credentials.chatId,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});return json({ok:true,state:updated.state});}if(!['f','p','b'].includes(action)){await answerCallback(credentials.token,callback.id,'Acción no válida.',true);return json({ok:false,error:'INVALID_REVIEW_ACTION'},400);}const pub=publicationFrom(record,{}),blockers=validate(record,pub,{approved:true});if(blockers.length){await answerCallback(credentials.token,callback.id,'El pick ya no cumple el estándar.',true);return json({ok:true,blocked:true,blockers});}const destinations=destinationsForAction(action),delivery=await publishApproved(record,pub,env,'telegram_button',destinations);if(!delivery.ok){if(delivery.privateResult?.ok===true){const fanoutResults=delivery.fanout?.results||[],updated={...record,telegram:{...(record.telegram||{}),approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},auditTrail:appendAudit(record,'PRIVATE_REVIEW_PARTIAL_PUBLIC_FANOUT',now,{source:'telegram_button',destinations,publicFanout:fanoutResults})};await persist(env,{key:mapping.key,record},updated);}await answerCallback(credentials.token,callback.id,`No publicado · ${fanoutFailureText(delivery)}`,true);return json({ok:false,error:delivery.error,blockers:delivery.blockers||delivery.fanout?.blockers||[],partial:delivery.partial===true,privateResult:delivery.privateResult,fanout:delivery.fanout},424);}const fanoutResults=delivery.fanout?.results||[],decision=delivery.decision,xResult=destinations.includes('free')?await publishApprovedPickToX(env,record,pub):{ok:true,skipped:true,reason:'FREE_DESTINATION_NOT_SELECTED',externalEffectsExecuted:false};if(xResult.ok!==true){const pending={...record,telegram:{...(record.telegram||{}),approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},x:{...(record.x||{}),sent:false,lastError:xResult,updatedAt:now},auditTrail:appendAudit(record,'APPROVED_TELEGRAM_X_PENDING_RETRY',now,{source:'telegram_button',destinations,publicFanout:fanoutResults,x:xResult})};await persist(env,{key:mapping.key,record},pending);await answerCallback(credentials.token,callback.id,'Telegram enviado. X quedó pendiente de reintento.',true);return json({ok:false,error:'X_PUBLICATION_FAILED_AFTER_TELEGRAM',fanout:delivery.fanout,x:xResult},424);}const updated={...record,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewRequired:false,humanReviewApproved:true,humanReviewApprovedAt:now,humanReviewDecision:decision,publication:pub,telegram:{...(record.telegram||{}),sent:true,sentAt:now,messageId:delivery.privateResult.messageId,chatId:delivery.privateResult.chatId,approvalMessageId:delivery.privateResult.messageId,approvalChatId:delivery.privateResult.chatId,publicFanout:fanoutResults},x:{...(record.x||{}),sent:xResult.skipped!==true,postId:xResult.postId||null,publishedAt:xResult.skipped!==true?now:null,result:xResult},externalEffectsExecuted:true,auditTrail:appendAudit(record,'HUMAN_APPROVED_TELEGRAM_SENT',now,{source:'telegram_button',messageId:delivery.privateResult.messageId,destinations,publicFanout:fanoutResults})};await persist(env,{key:mapping.key,record},updated);const freeSkipped=fanoutResults.some(item=>item.channel==='free'&&item.reason==='DAILY_FREE_LIVE_LIMIT_REACHED');await answerCallback(credentials.token,callback.id,freeSkipped?'Pick aprobado. Gratis alcanzó el máximo diario; enviado a Premium.':`Pick aprobado y enviado a ${destinationText(destinations)}.`);await telegramCall(credentials.token,'editMessageReplyMarkup',{chat_id:credentials.chatId,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});return json({ok:true,state:updated.state,fanout:delivery.fanout,x:xResult}); }

function settlementFrom(record,body){ const closingOdds=number(body?.closingOdds),capturedOdds=number(record?.odds??record?.publication?.odds),outcome=text(body?.outcome).toUpperCase(),blockers=[];if(!['WON','LOST','VOID'].includes(outcome))blockers.push('VALID_OUTCOME_REQUIRED');if(closingOdds===null||closingOdds<=1)blockers.push('VALID_CLOSING_ODDS_REQUIRED');if(capturedOdds===null||capturedOdds<=1)blockers.push('VALID_CAPTURED_ODDS_REQUIRED');if(record?.settlement?.settled===true)blockers.push('PICK_ALREADY_SETTLED');if(!['HUMAN_APPROVED_TELEGRAM_SENT','HUMAN_APPROVED'].includes(text(record?.state)))blockers.push('APPROVED_PICK_REQUIRED');return{blockers,outcome,closingOdds,capturedOdds,clv:blockers.length?null:Number(((capturedOdds/closingOdds)-1).toFixed(6))}; }
function readiness(env){ const c=telegramCredentials(env),free=resolvePublicTelegramDestination(env,'free'),premium=resolvePublicTelegramDestination(env,'premium');return{botToken:Boolean(c.token),privateChatId:Boolean(c.chatId),freeChatId:free.ok,premiumChatId:premium.ok,availableDestinations:[...(free.ok?['free']:[]),...(premium.ok?['premium']:[])],tokenSource:c.tokenSource,chatIdSource:c.chatIdSource,ready:Boolean(c.token&&c.chatId&&(free.ok||premium.ok))}; }
export async function handleTelegramWebhookDiagnosticsAdmin(request,env={}){ if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);const credentials=telegramCredentials(env);if(!credentials.token)return json({ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED',tokenConfigured:false},424);const result=await telegramCall(credentials.token,'getWebhookInfo',{});if(!result.ok)return json({ok:false,error:'TELEGRAM_GET_WEBHOOK_INFO_FAILED',httpStatus:result.status},424);const info=result.body?.result||{};return json({ok:true,tokenConfigured:true,tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,url:text(info.url)||null,expectedPath:'/api/telegram/pick-review-webhook',hasCustomCertificate:info.has_custom_certificate===true,pendingUpdateCount:Number(info.pending_update_count||0),lastErrorDate:info.last_error_date?new Date(info.last_error_date*1000).toISOString():null,lastErrorMessage:text(info.last_error_message)||null,maxConnections:info.max_connections??null,allowedUpdates:Array.isArray(info.allowed_updates)?info.allowed_updates:[]}); }
export async function handlePrivateTelegramPickAdmin(request,env={}){ if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety:safety()},401);if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED',safety:safety()},424);const url=new URL(request.url),latest=await latestRecord(env);if(!latest)return json({ok:false,error:'NO_SHADOW_PICK_AVAILABLE',safety:safety()},404);const previewPub=publicationFrom(latest.record,{});if(request.method==='GET'&&url.pathname==='/api/admin/picks/review/latest')return json({ok:true,record:latest.record,safety:safety()});if(request.method==='GET'&&url.pathname==='/api/admin/picks/review/preview')return json({ok:true,recordId:latest.record.recordId,telegramHtml:buildPendingReviewMessage(latest.record,previewPub),telegramReadiness:readiness(env),safety:safety()});if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety:safety()},405);const body=await readJson(request)||{};if(url.pathname==='/api/admin/picks/review/request'){const sent=await sendPendingReviewTelegram(env,latest.record,latest.key);return json(sent,sent.ok?200:424);}const requestedId=text(body.recordId);if(requestedId&&requestedId!==text(latest.record?.recordId))return json({ok:false,error:'RECORD_ID_MISMATCH',safety:safety()},409);const now=new Date().toISOString();if(url.pathname==='/api/admin/picks/review/reject'){if(text(latest.record?.state)!=='SHADOW_PENDING_HUMAN_REVIEW')return json({ok:false,error:'RECORD_NOT_PENDING_HUMAN_REVIEW'},409);const reason=text(body.reason);if(!reason)return json({ok:false,error:'REJECTION_REASON_REQUIRED'},400);const updated={...latest.record,state:'HUMAN_REJECTED',humanReviewApproved:false,humanReviewRejectedAt:now,humanReviewRejectionReason:reason,humanReviewDecision:{decision:'REJECT',reviewer:'Alvaro',source:'admin',reason,decidedAt:now},auditTrail:appendAudit(latest.record,'HUMAN_REJECTED',now,{reason})};await persist(env,latest,updated);return json({ok:true,state:updated.state});}if(url.pathname==='/api/admin/picks/settle'){const settlement=settlementFrom(latest.record,body);if(settlement.blockers.length)return json({ok:false,error:'PICK_NOT_SETTLEABLE',blockers:settlement.blockers},409);const updated={...latest.record,state:'SETTLED',closingOdds:settlement.closingOdds,outcome:settlement.outcome,clv:settlement.clv,settlement:{settled:true,settledAt:now,...settlement},auditTrail:appendAudit(latest.record,'PICK_SETTLED',now,{outcome:settlement.outcome,clv:settlement.clv})};await persist(env,latest,updated);return json({ok:true,state:updated.state,settlement:updated.settlement});}if(url.pathname!=='/api/admin/picks/review-and-send')return json({ok:false,error:'method_not_allowed'},405);if(latest.record?.telegram?.sent===true)return json({ok:true,idempotent:true,record:latest.record,safety:safety(true)});const pub=publicationFrom(latest.record,body),blockers=validate(latest.record,pub,body);if(blockers.length)return json({ok:false,error:'PICK_NOT_SENDABLE',blockers},409);const destinations=normalizeTelegramDestinations(body.destinations??body.destination),delivery=await publishApproved(latest.record,pub,env,'admin',destinations);if(!delivery.ok)return json({ok:false,error:delivery.error,blockers:delivery.blockers||delivery.fanout?.blockers||[],privateResult:delivery.privateResult,fanout:delivery.fanout},424);const fanoutResults=delivery.fanout?.results||[],decision=delivery.decision,updated={...latest.record,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewRequired:false,humanReviewApproved:true,humanReviewApprovedAt:now,humanReviewDecision:decision,publication:pub,telegram:{sent:true,sentAt:now,messageId:delivery.privateResult.messageId,chatId:delivery.privateResult.chatId,publicFanout:fanoutResults},externalEffectsExecuted:true,auditTrail:appendAudit(latest.record,'HUMAN_APPROVED_TELEGRAM_SENT',now,{messageId:delivery.privateResult.messageId,destinations,publicFanout:fanoutResults})};await persist(env,latest,updated);return json({ok:true,state:updated.state,telegram:updated.telegram,fanout:delivery.fanout,safety:safety(true)}); }
export {splitTelegramMessage,TELEGRAM_TEXT_LIMIT};
export default {handlePrivateTelegramPickAdmin,handleTelegramPickReviewWebhook,handleTelegramWebhookDiagnosticsAdmin,sendPendingReviewTelegram,buildDetailedPrivatePickMessage,buildPendingReviewMessage,splitTelegramMessage,TELEGRAM_TEXT_LIMIT};
