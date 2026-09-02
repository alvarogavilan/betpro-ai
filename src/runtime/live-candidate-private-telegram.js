import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { splitTelegramMessage } from '../operations/telegram-message-splitter.js';
import { buildManualPublishKeyboard, manualCandidateId, manualCandidateKey, manualPublicationBaseEligible, CANDIDATE_TTL_SECONDS } from './live-candidate-manual-publish.js';
import { buildCeoLiveConsoleContext, rawLiveEventForCandidate } from './live-candidate-ceo-console.js';
import { getLiveHistoricalContext } from '../intelligence/live-historical-context.js';
import historyCalibrator from '../intelligence/live-history-probability-calibrator.js';
import { revalidateLiveFixtureBeforeTelegram } from './live-candidate-pre-send-revalidation.js';

const NOTIFIED_KEY_PREFIX='betpro:ceo:live-nearmiss:notified:v9:';
const NOTIFIED_TTL_SECONDS=60*60*4;
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const TELEGRAM_CHUNK_LIMIT=3900;
const MIN_LIVE_EDGE=0.03;
const MIN_LIVE_EXPECTED_VALUE=0.05;

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function esc(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function normalize(value){return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
function safeKey(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,220);}
function pct(value){const n=finite(value);return n===null?'—':`${(n*100).toFixed(1)}%`;}
function rawPercent(value){const n=finite(value);if(n===null)return null;return Math.abs(n)<1?n*100:n;}
function signedPct(value){const n=finite(value);return n===null?'—':`${n>=0?'+':''}${(n*100).toFixed(1)}%`;}
function pointAdvantage(value){const n=finite(value);return n===null?'—':`${n>=0?'+':''}${(n*100).toFixed(1)} pts`;}
function price(value){const n=finite(value);return n===null?'—':n.toFixed(2);}
function minuteBucket(value){const n=finite(value);return n===null?'na':String(Math.ceil(Math.max(0,n)/3));}
function marketLabel(value){return({next_goal:'Próximo gol',team_to_score:'Equipo marcará',total_goals_live:'Total goles',first_half_total_goals_live:'Goles 1ª parte',btts_live:'Ambos marcan',corners_live:'Córners',cards_live:'Tarjetas',shots_live:'Tiros',asian_handicap_live:'Hándicap asiático'})[text(value)]||text(value).replaceAll('_',' ')||'Mercado';}
function selectionLabel(value,data={}){const raw=text(value);if(raw==='home')return text(data.homeTeam)||'Local';if(raw==='away')return text(data.awayTeam)||'Visitante';return({over:'Más de',under:'Menos de',yes:'Sí',no:'No',draw:'Empate',none:'Sin gol'})[raw]||raw.replaceAll('_',' ')||'—';}
function exactSelection(data={}){const base=selectionLabel(data.selection,data),line=data.line!==null&&data.line!==undefined&&text(data.line)?` ${text(data.line)}`:'';return `${base}${line}`.trim();}
function scoreGoals(scoreline=''){const match=text(scoreline).match(/^(\d+)\s*-\s*(\d+)$/);return match?Number(match[1])+Number(match[2]):null;}
function additionalGoalsNeeded(data={}){if(!['total_goals_live','first_half_total_goals_live'].includes(text(data.market))||text(data.selection)!=='over')return null;const current=scoreGoals(data.scoreline),line=finite(data.line);if(current===null||line===null)return null;return Math.max(0,Math.floor(line)+1-current);}
function valueLabel(data={}){const edge=finite(data.edge),ev=finite(data.expectedValue);if((ev!==null&&ev>=0.20)||(edge!==null&&edge>=0.10))return'🔥 <b>VALUE MUY ALTO</b>';if((ev!==null&&ev>=0.12)||(edge!==null&&edge>=0.07))return'💎 <b>VALUE ALTO</b>';return'✅ <b>VALUE POSITIVO</b>';}
function valueSummaryLines(data={}){const probability=finite(data.modelProbability),marketProbability=finite(data.impliedProbability)??(finite(data.bet365?.price)>1?1/finite(data.bet365.price):null),fair=finite(data.fairOdds),edge=finite(data.edge),ev=finite(data.expectedValue),rows=[valueLabel(data)];if(probability!==null&&marketProbability!==null)rows.push(`📊 Modelo BetPro <b>${pct(probability)}</b> · Bet365 implica <b>${pct(marketProbability)}</b>`);const valueParts=[fair!==null?`cuota justa <b>${price(fair)}</b>`:null,edge!==null?`ventaja <b>${pointAdvantage(edge)}</b>`:null,ev!==null?`EV <b>${signedPct(ev)}</b>`:null].filter(Boolean);if(valueParts.length)rows.push(`💎 ${valueParts.join(' · ')}`);const calibration=data.historicalCalibration;if(calibration?.applied===true)rows.push(`🧮 Histórico profundo: LIVE ${pct(calibration.liveProbability)} → final <b>${pct(calibration.calibratedProbability)}</b> · peso histórico ${(Number(calibration.historyWeight)*100).toFixed(0)}% · muestra ${Number(calibration.sample)||0}`);return rows;}
function rateText(value,matches){const p=rawPercent(value),m=finite(matches);if(p===null||m===null||m<=0)return null;const hits=Math.max(0,Math.min(m,Math.round((p/100)*m)));return`${hits}/${m} (${p.toFixed(0)}%)`;}
function windowRows(summary={},metric){const rows=[],full=rateText(summary?.[metric],summary?.matches);if(full)rows.push(`total ${full}`);for(const size of [100,50,25,10]){const source=summary?.windows?.[`last${size}`]||(size===10?summary?.recent10:null),rate=rateText(source?.[metric],source?.matches);if(rate&&finite(source?.matches)===size)rows.push(`${size}p ${rate}`);}return rows;}
function thresholdHistoryLine(name,summary={},metric,label,icon='🏠'){const parts=windowRows(summary,metric);if(!parts.length)return null;return`${icon} <b>${esc(name)}</b> · ${esc(label)} · ${parts.join(' · ')}`;}
function formSnapshot(summary={}){const matches=finite(summary.matches),wins=finite(summary.wins),draws=finite(summary.draws),losses=finite(summary.losses);if(matches===null||matches<=0||wins===null&&draws===null&&losses===null)return null;const recent=summary?.windows?.last10||summary?.recent10||{},recentMatches=finite(recent.matches),recentText=recentMatches===10?` · últimos 10: ${finite(recent.wins)??0}V ${finite(recent.draws)??0}E ${finite(recent.losses)??0}D`:'';return`${matches}p: ${wins??0}V ${draws??0}E ${losses??0}D${recentText}`;}
function sampleFormLine(name,summary={},icon='🏠'){const value=formSnapshot(summary);return value?`${icon} <b>${esc(name)}</b> · ${value}`:null;}
function deepSummary(history={},path=[]){let current=history?.deep||null;for(const key of path)current=current?.[key];return current&&typeof current==='object'?current:null;}
function historySummary(history={},path=[],fallback={}){return deepSummary(history,path)||fallback||{};}
function selectedHistorySide(data={},history={}){const selection=normalize(data.selection),awayName=normalize(data.awayTeam),away=selection==='away'||selection===awayName||(awayName&&selection.includes(awayName));return{away,name:away?data.awayTeam:data.homeTeam,opponent:away?data.homeTeam:data.awayTeam,team:historySummary(history,[away?'away':'home'],away?history.away:history.home),opponentSummary:historySummary(history,[away?'home':'away'],away?history.home:history.away)};}
function h2hThresholdLine(history={},metric,label,firstHalf=false){const summary=firstHalf?historySummary(history,['headToHead','firstHalf','homeTeam'],{}):historySummary(history,['headToHead','homeTeam'],{}),matches=finite(summary.matches);if(matches===null||matches<=0)return null;const rate=rateText(summary?.[metric],matches);return rate?`🤝 <b>H2H ${matches} enfrentamientos</b> · ${esc(label)}: <b>${rate}</b>`:null;}
function h2hSelectedTeamLine(data={},history={},firstHalf=false){const selected=selectedHistorySide(data,history),summary=firstHalf?historySummary(history,['headToHead','firstHalf',selected.away?'awayTeam':'homeTeam'],{}):historySummary(history,['headToHead',selected.away?'awayTeam':'homeTeam'],{}),matches=finite(summary.matches),rate=rateText(summary.scoredPct,matches);return rate?`🤝 <b>H2H</b> · ${esc(selected.name)} ${firstHalf?'marcó en 1ª parte':'marcó'}: <b>${rate}</b>`:null;}
function coverageLine(history={}){const home=finite(history.analysedHomeFixtures),away=finite(history.analysedAwayFixtures),h2h=finite(history.analysedHeadToHead);if(home===null&&away===null&&h2h===null)return null;return`🗃 <b>Muestra analizada</b> · local ${home??0} · visitante ${away??0} · H2H ${h2h??0} · últimos 10 solo = forma reciente`;}
function historicalLines(data={},history={}){
  const market=text(data.market),line=finite(data.line),rows=[],home=historySummary(history,['home'],history.home||{}),away=historySummary(history,['away'],history.away||{}),homeFirst=historySummary(history,['firstHalf','home'],history.firstHalf?.home||{}),awayFirst=historySummary(history,['firstHalf','away'],history.firstHalf?.away||{}),coverage=coverageLine(history);if(coverage)rows.push(coverage);
  if(market==='first_half_total_goals_live'){
    const metric=line!==null&&line<=0.5?'over05Pct':line!==null&&line<=1.5?'over15Pct':line!==null&&line<=2.5?'over25Pct':null,label=line!==null&&line<=0.5?'≥1 gol en 1ª parte':line!==null&&line<=1.5?'≥2 goles en 1ª parte':line!==null&&line<=2.5?'≥3 goles en 1ª parte':null;
    if(metric&&label){const homeLine=thresholdHistoryLine(data.homeTeam,homeFirst,metric,label,'🏠'),awayLine=thresholdHistoryLine(data.awayTeam,awayFirst,metric,label,'✈️'),h2h=h2hThresholdLine(history,metric,label,true);if(homeLine)rows.push(homeLine);if(awayLine)rows.push(awayLine);const homeScored=thresholdHistoryLine(data.homeTeam,homeFirst,'scoredPct','marcó en 1ª parte','⚽'),awayScored=thresholdHistoryLine(data.awayTeam,awayFirst,'scoredPct','marcó en 1ª parte','⚽');if(homeScored)rows.push(homeScored);if(awayScored)rows.push(awayScored);if(h2h)rows.push(h2h);}
  }else if(market==='total_goals_live'){
    const metric=line!==null&&line<=0.5?'over05Pct':line!==null&&line<=1.5?'over15Pct':line!==null&&line<=2.5?'over25Pct':line!==null&&line<=3.5?'over35Pct':null,label=line!==null&&line<=0.5?'≥1 gol total':line!==null&&line<=1.5?'≥2 goles totales':line!==null&&line<=2.5?'≥3 goles totales':line!==null&&line<=3.5?'≥4 goles totales':null;
    if(metric&&label){for(const row of [thresholdHistoryLine(data.homeTeam,home,metric,label,'🏠'),thresholdHistoryLine(data.awayTeam,away,metric,label,'✈️'),h2hThresholdLine(history,metric,label,false)])if(row)rows.push(row);}
  }else if(market==='btts_live'){
    for(const row of [thresholdHistoryLine(data.homeTeam,home,'bttsPct','ambos marcaron','🏠'),thresholdHistoryLine(data.awayTeam,away,'bttsPct','ambos marcaron','✈️'),h2hThresholdLine(history,'bttsPct','ambos marcaron',false)])if(row)rows.push(row);
  }else if(['team_to_score','next_goal'].includes(market)){
    const selected=selectedHistorySide(data,history),selectedFirst=selected.away?awayFirst:homeFirst;
    for(const row of [thresholdHistoryLine(selected.name,selected.team,'scoredPct','marcó','⭐'),thresholdHistoryLine(selected.name,selectedFirst,'scoredPct','marcó en 1ª parte','⏱'),h2hSelectedTeamLine(data,history,false),h2hSelectedTeamLine(data,history,true)])if(row)rows.push(row);
  }else{
    const selected=selectedHistorySide(data,history),venueSummary=selected.away?selected.team.away||{}:selected.team.home||{},h2hTeam=historySummary(history,['headToHead',selected.away?'awayTeam':'homeTeam'],{});
    for(const row of [sampleFormLine(selected.name,selected.team,'⭐'),sampleFormLine(`${selected.name} · ${selected.away?'visitante':'local'}`,venueSummary,'📍'),sampleFormLine(selected.opponent,selected.opponentSummary,selected.away?'🏠':'✈️'),sampleFormLine(`H2H · ${selected.name}`,h2hTeam,'🤝')])if(row)rows.push(row);
  }
  return rows.slice(0,7);
}
function pairMetric(label,left,right,formatter=value=>String(value)){const a=finite(left),b=finite(right);if(a===null||b===null)return null;return`${label} ${formatter(a)}–${formatter(b)}`;}
function totalMetric(label,left,right,formatter=value=>String(value)){const a=finite(left),b=finite(right);if(a===null||b===null)return null;return`${label} ${formatter(a+b)}`;}
function selectedSide(data={},home={},away={}){const selection=normalize(data.selection),homeName=normalize(data.homeTeam),awayName=normalize(data.awayTeam);if(selection==='away'||selection===awayName||selection.includes(awayName))return{side:away,other:home,name:data.awayTeam};return{side:home,other:away,name:data.homeTeam};}
function cleanThesis(data={}){const raw=text(data.sportsEvidence?.rationale||data.sportsEvidence?.thesis).replace(/\s+/g,' ');if(!raw||raw.length<24||/[—]{1,}|undefined|null/i.test(raw))return null;return raw.slice(0,180);}
function whyLines(data={},stats={}){
  const home=stats.home||{},away=stats.away||{},market=text(data.market),needed=additionalGoalsNeeded(data),rows=[];
  if(needed!==null)rows.push(needed===1?'La apuesta necesita <b>1 solo gol más</b>.':`La apuesta necesita <b>${needed} goles más</b>.`);
  if(['first_half_total_goals_live','total_goals_live','btts_live','team_to_score','next_goal'].includes(market)){
    const parts=[totalMetric('tiros',home.totalShots,away.totalShots),totalMetric('a puerta',home.shotsOnTarget,away.shotsOnTarget),totalMetric('xG',home.xg,away.xg,n=>n.toFixed(2))].filter(Boolean);if(parts.length>=2)rows.push(`El ritmo ofensivo respalda la entrada: <b>${parts.join(' · ')}</b>.`);
  }else if(market==='asian_handicap_live'){
    const selected=selectedSide(data,home,away),parts=[pairMetric('xG',selected.side.xg,selected.other.xg,n=>n.toFixed(2)),pairMetric('tiros',selected.side.totalShots,selected.other.totalShots),pairMetric('a puerta',selected.side.shotsOnTarget,selected.other.shotsOnTarget),pairMetric('córners',selected.side.corners,selected.other.corners)].filter(Boolean);if(parts.length>=2)rows.push(`<b>${esc(selected.name)}</b> está imponiéndose en la lectura LIVE: <b>${parts.slice(0,3).join(' · ')}</b>.`);
  }else if(market==='corners_live'){
    const parts=[totalMetric('córners',home.corners,away.corners),totalMetric('tiros',home.totalShots,away.totalShots),totalMetric('a puerta',home.shotsOnTarget,away.shotsOnTarget)].filter(Boolean);if(parts.length>=2)rows.push(`La presión del partido sostiene el mercado: <b>${parts.join(' · ')}</b>.`);
  }else if(market==='cards_live'){
    const parts=[totalMetric('faltas',home.fouls,away.fouls),totalMetric('amarillas',home.yellowCards,away.yellowCards),totalMetric('rojas',home.redCards,away.redCards)].filter(Boolean);if(parts.length>=2)rows.push(`La intensidad disciplinaria sostiene el mercado: <b>${parts.join(' · ')}</b>.`);
  }else if(market==='shots_live'){
    const parts=[totalMetric('tiros',home.totalShots,away.totalShots),totalMetric('a puerta',home.shotsOnTarget,away.shotsOnTarget)].filter(Boolean);if(parts.length>=1)rows.push(`La producción ofensiva observada es <b>${parts.join(' · ')}</b>.`);
  }
  const thesis=cleanThesis(data);if(rows.length<2&&thesis)rows.push(thesis);
  return rows.slice(0,2);
}
function compactNews(rows=[]){const item=list(rows)[0];if(!item)return null;return[text(item.title),text(item.summary)].filter(Boolean).join(' · ').slice(0,180)||null;}
function compactIncidents(rows=[]){const items=list(rows).slice(-2);if(!items.length)return null;return items.map(item=>[item.minute!==null&&item.minute!==undefined?`${item.minute}'`:null,item.type,item.detail,item.team,item.player].filter(Boolean).join(' ')).join(' | ');}
function rootSnapshotForOdds(snapshot={}){return snapshot?.result&&typeof snapshot.result==='object'?snapshot.result:snapshot;}
function bet365EventIdForFixture(snapshot={},fixtureId=''){const root=rootSnapshotForOdds(snapshot),matches=list(root?.bet365Verification?.automaticFeed?.diagnostics?.matches),matched=matches.find(row=>text(row?.fixtureId)===text(fixtureId)&&row?.matched===true),pool=[...list(root.verifiedCandidates),...list(root.candidates),...list(root.events)],event=pool.find(row=>text(row?.fixtureId)===text(fixtureId));return text(matched?.eventId||event?.oddsEventId||event?.bet365EventId||event?.eventId)||null;}
function sameCandidateIdentity(candidate={},data={}){const aLine=finite(candidate.line),bLine=finite(data.line),aPeriod=normalize(candidate.period||'live'),bPeriod=normalize(data.period||'live');return normalize(candidate.market)===normalize(data.market)&&normalize(candidate.selection)===normalize(data.selection)&&aLine===bLine&&aPeriod===bPeriod;}
function historicalCalibrationOverrides(snapshot={},baseData={},deepHistory=null,nowMs=Date.now()){
  if(deepHistory?.available!==true)return{};const event=rawLiveEventForCandidate(snapshot,baseData)||{},radar=historyCalibrator.calibrateRadarWithHistoricalContext(event.radar||{},deepHistory,event),candidate=list(radar?.verifiedMarkets).find(item=>sameCandidateIdentity(item,baseData));if(!candidate)return{};const quote=candidate.bet365Quote||{},timestamp=text(quote.timestamp||quote.quoteTimestamp)||baseData?.bet365?.timestamp||null,parsed=Date.parse(timestamp||''),ageSeconds=Number.isFinite(parsed)?Math.max(0,Math.floor((nowMs-parsed)/1000)):baseData?.bet365?.ageSeconds??null,modelProbability=finite(candidate.modelProbability),impliedProbability=finite(candidate.impliedProbability),edge=finite(candidate.edge),expectedValue=finite(candidate.expectedValue);return{modelProbability,impliedProbability,edge,expectedValue,fairOdds:modelProbability&&modelProbability>0?1/modelProbability:null,historicalCalibration:candidate.historicalCalibration||null,probabilitySource:candidate.probabilitySource||null,bet365:{verified:candidate.bet365Verified===true,price:finite(quote.decimalOdd??quote.price??baseData?.bet365?.price),timestamp,ageSeconds}};
}

export function exactPrivatePickReadiness(data={},env={}){const blockers=[];if(!data.visible||!text(data.fixtureId)||!text(data.homeTeam)||!text(data.awayTeam))blockers.push('EXACT_LIVE_FIXTURE_REQUIRED');if(Object.prototype.hasOwnProperty.call(data,'revalidation')&&data.revalidation?.aligned!==true)blockers.push(data.revalidation?.reason||'LIVE_STATE_REVALIDATION_REQUIRED');if(!text(data.market)||!text(data.selection))blockers.push('EXACT_MARKET_SELECTION_REQUIRED');if(!manualPublicationBaseEligible(data))blockers.push('EXACT_FRESH_BET365_REQUIRED');if(data.stats?.coverageSufficient!==true)blockers.push('LIVE_STATS_REQUIRED');if(data.historicalEvidence?.available!==true)blockers.push('HISTORICAL_EVIDENCE_REQUIRED');const probability=finite(data.modelProbability),edge=finite(data.edge),ev=finite(data.expectedValue);if(probability===null||probability<=0||probability>=1)blockers.push('MODEL_PROBABILITY_REQUIRED');if(edge===null||edge<MIN_LIVE_EDGE)blockers.push('LIVE_EDGE_REQUIRED');if(ev===null||ev<MIN_LIVE_EXPECTED_VALUE)blockers.push('LIVE_EXPECTED_VALUE_REQUIRED');if(!text(data.sportsEvidence?.thesis)&&!text(data.sportsEvidence?.rationale))blockers.push('SPORTING_THESIS_REQUIRED');if(!text(env.BETPRO_ADMIN_TOKEN))blockers.push('INTERACTIVE_REVIEW_TOKEN_REQUIRED');return{ready:blockers.length===0,blockers};}
export function nearMissNotificationFingerprint(data={}){return safeKey([data.fixtureId||`${data.homeTeam||''}:${data.awayTeam||''}`,data.scoreline||'',data.market||'',data.selection||'',data.line??'',data.bet365?.verified?'bet365':'no-bet365',data.bet365?.verified?price(data.bet365?.price):'no-price',`m${minuteBucket(data.minute)}`,text(data.blocker)||'no-blocker'].join(':'));}

function fixtureHeaderLines(data={}){
  const details=data.fixtureDetails||{},minute=finite(data.minute),score=text(data.scoreline);
  return[
    '🔔 <b>BETPRO AI · LIVE</b>',
    `⚽ <b>${esc(data.homeTeam)} vs ${esc(data.awayTeam)}</b>`,
    [details.country,data.competition||details.competition].filter(Boolean).length?`🏆 ${esc([details.country,data.competition||details.competition].filter(Boolean).join(' · '))}`:null,
    `⏱ <b>${minute!==null?`${minute}'`:'LIVE'} · ${esc(score||'marcador n/d')}</b>`
  ].filter(value=>value!==null);
}

// Diagnostic mode: no real market identity + fresh Bet365 quote exists yet. No APUESTA block,
// no manual-approval section -- there is nothing exact for a human to approve or reject.
function buildDiagnosticNearMissMessage(data={}){
  const rows=[...fixtureHeaderLines(data),
    '',
    '🚫 <b>NO APROBADO · NO APOSTAR</b>',
    `Todavía no hay identidad de mercado + Bet365 fresca suficiente (bloqueo: <b>${esc(data.blocker||'SIN_BLOQUEO')}</b>).`,
    data.blockerText?esc(data.blockerText):null
  ].filter(value=>value!==null);
  return rows.join('\n');
}

// Manual-eligible mode: an exact market + verified fresh Bet365 quote exist, but BetPro has not
// auto-approved the candidate (e.g. EV/edge still pending). The CEO sees the same exact price and
// decides manually; approving re-checks scoreline and price before ever publishing.
function buildManualEligibleNearMissMessage(data={}){
  const stats=data.stats||{},history=data.historicalEvidence||{},needed=additionalGoalsNeeded(data),historyRows=historicalLines(data,history),why=whyLines(data,stats),homeNews=compactNews(history.homeNews),awayNews=compactNews(history.awayNews),incidents=compactIncidents(data.liveIncidents),bookmakerCount=finite(data.bookmakerCount),minimumBookmakersRequired=finite(data.minimumBookmakersRequired),rows=[...fixtureHeaderLines(data),
    '',
    '🚫 <b>NO APROBADO · NO APOSTAR</b>',
    '👤 <b>TÚ TIENES LA ÚLTIMA PALABRA</b>',
    '',
    '🎯 <b>APUESTA</b>',
    `<b>${esc(marketLabel(data.market))} — ${esc(exactSelection(data))}</b>${needed!==null?` · ${needed===1?'1 gol más':`${needed} goles más`}`:''}`,
    `💰 <b>Bet365 @${price(data.bet365?.price)}</b> · cuota comprobada hace ${esc(data.bet365?.ageSeconds??'—')}s`,
    bookmakerCount!==null&&minimumBookmakersRequired!==null?`📋 Bet365: <b>${price(data.bet365?.price)}</b> · Bet365 obligatoria: <b>${bookmakerCount}/${minimumBookmakersRequired}</b>`:null,
    ...valueSummaryLines(data),
    data.blockerText?`⛔ ${esc(data.blockerText)}`:null
  ].filter(value=>value!==null);
  if(why.length)rows.push('','🧠 <b>POR QUÉ TIENE SENTIDO</b>',...why.map(item=>`• ${item}`));
  if(historyRows.length)rows.push('','📚 <b>HISTÓRICO PROFUNDO</b>',...historyRows);
  const context=[];if(incidents)context.push(`LIVE: ${incidents}`);if(homeNews)context.push(`${data.homeTeam}: ${homeNews}`);if(awayNews)context.push(`${data.awayTeam}: ${awayNews}`);if(context.length)rows.push('','📰 <b>CONTEXTO ÚTIL</b>',...context.slice(0,2).map(item=>`• ${esc(item)}`));
  rows.push('','↻ <i>Al aprobar, BetPro vuelve a comprobar marcador y misma cuota Bet365 que viste. Si la jugada cambió, no publica.</i>','','👤 <b>TU DECISIÓN</b>','🔐 <b>APROBACIÓN MANUAL CEO</b>','APROBAR · DESCARTAR · REVALIDAR ↓');
  return rows.join('\n');
}

export function buildPrivateLiveNearMissMessage(data={},manualEligible=true){
  return manualEligible?buildManualEligibleNearMissMessage(data):buildDiagnosticNearMissMessage(data);
}

async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function telegramCall(fetchImpl,token,method,payload){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
async function telegramSend(fetchImpl,credentials,message,replyMarkup=null,env={}){if(replyMarkup){const publicBase=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(fetchImpl,credentials.token,'setWebhook',{url:`${publicBase}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']});}const chunks=splitTelegramMessage(message,TELEGRAM_CHUNK_LIMIT),messageIds=[];for(let index=0;index<chunks.length;index+=1){const last=index===chunks.length-1,{response,body}=await telegramCall(fetchImpl,credentials.token,'sendMessage',{chat_id:credentials.chatId,text:chunks[index],parse_mode:'HTML',disable_web_page_preview:true,...(last&&replyMarkup?{reply_markup:replyMarkup}:{})});if(!(response.ok&&body?.ok===true))return{ok:false,httpStatus:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED',messageIds,chunksSent:messageIds.length};messageIds.push(body?.result?.message_id??null);}return{ok:true,messageId:messageIds[messageIds.length-1]??null,messageIds,chunks:chunks.length,chatId:String(credentials.chatId)};}
async function loadDeepHistory(env={},snapshot={},baseData={},nowMs=Date.now(),options={}){const event=rawLiveEventForCandidate(snapshot,baseData)||{},homeTeamId=text(event.homeTeamId),awayTeamId=text(event.awayTeamId);if(!homeTeamId||!awayTeamId)return null;try{return await getLiveHistoricalContext(env,{homeTeamId,awayTeamId,fixtureId:event.fixtureId||baseData.fixtureId,season:event.season,limit:2500},{nowMs,fetchImpl:options.fetchImpl,allowProviderFallback:false});}catch{return null;}}

export async function sendPrivateLiveNearMissTelegram(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};const snapshot=await readSnapshot(store);if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),baseData=summarizeLiveCandidateSnapshot(snapshot,env,nowMs);if(!baseData.visible)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_FIXTURE',data:baseData};
  const revalidation=await revalidateLiveFixtureBeforeTelegram(env,baseData,{...options,nowMs});if(revalidation?.aligned!==true)return{ok:true,skipped:true,reason:revalidation?.reason||'LIVE_STATE_REVALIDATION_REQUIRED',revalidation,data:baseData};
  let consoleContext={};try{consoleContext=await buildCeoLiveConsoleContext(snapshot,baseData,env,{...options,nowMs});}catch(error){return{ok:true,skipped:true,reason:'CEO_LIVE_EVIDENCE_ENRICHMENT_FAILED',detail:text(error?.message||error).slice(0,240),data:baseData};}
  const deepHistory=await loadDeepHistory(env,snapshot,baseData,nowMs,options),historicalEvidence={...(consoleContext.historicalEvidence||{}),deep:deepHistory?.summaries||null,analysedHomeFixtures:list(deepHistory?.homeFixtures).length||finite(consoleContext?.historicalEvidence?.home?.matches),analysedAwayFixtures:list(deepHistory?.awayFixtures).length||finite(consoleContext?.historicalEvidence?.away?.matches),analysedHeadToHead:list(deepHistory?.headToHead).length||finite(consoleContext?.historicalEvidence?.headToHead?.matches),analysisPolicy:deepHistory?.warehouse?.analysisPolicy||'FULL_AVAILABLE_VERIFIED_ARCHIVE'},calibration=historicalCalibrationOverrides(snapshot,baseData,deepHistory,nowMs);
  const data={...baseData,...consoleContext,...calibration,historicalEvidence,minute:revalidation.minute??baseData.minute,scoreline:revalidation.scoreline||baseData.scoreline,fixtureDetails:{...(consoleContext.fixtureDetails||{}),...(revalidation.fixtureDetails||{})},revalidation},readiness=exactPrivatePickReadiness(data,env);if(!readiness.ready)return{ok:true,skipped:true,reason:'CEO_EXACT_BET365_PICK_NOT_READY',blockers:readiness.blockers,data};
  const fingerprint=nearMissNotificationFingerprint(data);if(!fingerprint)return{ok:true,skipped:true,reason:'LIVE_PICK_FINGERPRINT_REQUIRED',data};const key=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;if(await store.get(key))return{ok:true,skipped:true,reason:'LIVE_PICK_ALREADY_NOTIFIED',fingerprint,data};
  const credentials=privateReviewTelegramCredentialPairs(env);if(!credentials.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',fingerprint,data};const candidateId=manualCandidateId(fingerprint),keyboard=await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN,candidateId),bet365EventId=bet365EventIdForFixture(snapshot,data.fixtureId);
  await store.put(manualCandidateKey(candidateId),JSON.stringify({...data,id:candidateId,fingerprint,bet365EventId:bet365EventId||null,storedAt:new Date(nowMs).toISOString()}),{expirationTtl:CANDIDATE_TTL_SECONDS});
  const message=buildPrivateLiveNearMissMessage(data,true),fetchImpl=options.fetchImpl||fetch,attempts=[];for(const credential of credentials){const sent=await telegramSend(fetchImpl,credential,message,keyboard,env);attempts.push({tokenSource:credential.tokenSource,chatIdSource:credential.chatIdSource,ok:sent.ok===true,httpStatus:sent.httpStatus??null,error:sent.error??null,chunks:sent.chunks??null});if(sent.ok===true){await store.put(key,JSON.stringify({fingerprint,candidateId,manualPublishEnabled:true,fixtureId:data.fixtureId||null,bet365EventId:bet365EventId||null,market:data.market||null,selection:data.selection||null,line:data.line??null,bet365Price:data.bet365?.price??null,scoreline:data.scoreline||null,minute:data.minute??null,notifiedAt:new Date(nowMs).toISOString(),messageId:sent.messageId,messageIds:sent.messageIds||[],chunks:sent.chunks||1,chatId:sent.chatId}),{expirationTtl:NOTIFIED_TTL_SECONDS});return{ok:true,skipped:false,fingerprint,candidateId,bet365EventId:bet365EventId||null,manualPublishEnabled:true,messageId:sent.messageId,messageIds:sent.messageIds||[],chunks:sent.chunks||1,credentialSources:{token:credential.tokenSource,chatId:credential.chatIdSource},attempts,data};}}
  return{ok:false,skipped:false,reason:'ALL_PRIVATE_TELEGRAM_DESTINATIONS_FAILED',fingerprint,candidateId,manualPublishEnabled:true,attempts,data};
}

export{NOTIFIED_KEY_PREFIX,NOTIFIED_TTL_SECONDS,TELEGRAM_CHUNK_LIMIT,MIN_LIVE_EDGE,MIN_LIVE_EXPECTED_VALUE,additionalGoalsNeeded,valueLabel,valueSummaryLines,windowRows,historicalLines,whyLines,bet365EventIdForFixture,loadDeepHistory,historicalCalibrationOverrides,sameCandidateIdentity};
export default{sendPrivateLiveNearMissTelegram,buildPrivateLiveNearMissMessage,nearMissNotificationFingerprint,exactPrivatePickReadiness};