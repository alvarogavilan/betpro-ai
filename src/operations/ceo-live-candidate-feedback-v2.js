import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';
import * as base from './ceo-live-candidate-feedback.js';

const NOTIFIED_KEY_PREFIX='betpro:ceo:live-feedback:notified:v2:';
const NOTIFIED_TTL_SECONDS=60*60*6;
const CANDIDATE_TTL_SECONDS=60*60*24*30;
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function finite(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function normalize(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function html(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function pct(value){const n=finite(value);return n===null?null:Math.round(n*10)/10;}
function jsonDate(value){const ms=Date.parse(text(value));return Number.isFinite(ms)?new Date(ms).toISOString().slice(0,10):null;}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value,ttl=CANDIDATE_TTL_SECONDS){await store.put(key,JSON.stringify(value),{expirationTtl:ttl});}
function rawId(value){const v=text(value);return v.includes(':')?v.split(':').pop():v;}
function playerId(row={}){return rawId(row?.player?.id??row?.id??row?.externalId??row?.canonicalId);}
function playerName(row={}){return text(row?.player?.name??row?.name);}
function rosterItems(roster){return list(roster?.items);}
function rosterUsage(player={}){
  let appearances=0,starts=0,minutes=0;
  for(const stat of list(player.statistics)){
    const games=object(stat.games);appearances+=Number(games.appearences??games.appearances??0)||0;starts+=Number(games.lineups??0)||0;minutes+=Number(games.minutes??0)||0;
  }
  return{appearances,starts,minutes,startRate:appearances>0?starts/appearances:null};
}
function lineupForTeam(lineups=[],teamName=''){
  const target=normalize(teamName),exact=list(lineups).find(row=>normalize(row?.team?.name)===target);
  if(exact)return exact;
  return list(lineups).find(row=>{const name=normalize(row?.team?.name);return name&&target&&(name.includes(target)||target.includes(name));})||null;
}
function lineupRegularity(lineup={},roster=null){
  const starters=list(lineup?.startXI).map(item=>item?.player||item).filter(Boolean),rosterMap=new Map(rosterItems(roster).map(item=>[playerId(item),item]).filter(([id])=>id));
  const rows=starters.map(item=>{const id=playerId(item),known=rosterMap.get(id),usage=known?rosterUsage(known):{appearances:0,starts:0,minutes:0,startRate:null};return{id,name:playerName(item)||playerName(known),...usage,regular:usage.appearances>=5&&usage.startRate!==null&&usage.startRate>=0.5};});
  const matched=rows.filter(row=>row.appearances>0),regular=matched.filter(row=>row.regular);
  return{starters:starters.length,matched:matched.length,regular:regular.length,regularPct:matched.length?Math.round((regular.length/matched.length)*1000)/10:null,regularNames:regular.map(row=>row.name).filter(Boolean).slice(0,8),rows};
}
function selectedMarket(event={},candidate={}){const source=[event?.radar?.bestVerifiedMarket,...list(event?.radar?.rankedVerifiedMarkets),...list(event?.radar?.recommendedMarkets)];return source.find(item=>normalize(item?.market)===normalize(candidate.market)&&normalize(item?.selection)===normalize(candidate.selection))||source[0]||{};}
function liveMetrics(event={},selected={}){
  const evidence=object(selected.evidence),values=object(event?.radar?.values),home=object(values.home),away=object(values.away);
  const metric=(name,side)=>finite(evidence?.[`${side}${name[0].toUpperCase()}${name.slice(1)}`]??object(values[side])?.[name]);
  return{
    minute:finite(evidence.minute??event.minute),period:text(selected.period||event?.radar?.period||event?.period)||'live',
    totalShotsOnTarget:finite(evidence.totalShotsOnTarget)??((metric('shotsOnTarget','home')??0)+(metric('shotsOnTarget','away')??0)),
    homeShotsOnTarget:metric('shotsOnTarget','home'),awayShotsOnTarget:metric('shotsOnTarget','away'),
    totalShots:finite(evidence.totalShots)??((metric('totalShots','home')??0)+(metric('totalShots','away')??0)),
    homeTotalShots:metric('totalShots','home'),awayTotalShots:metric('totalShots','away'),
    totalXg:finite(evidence.totalXg)??((metric('xg','home')??0)+(metric('xg','away')??0)),homeXg:metric('xg','home'),awayXg:metric('xg','away'),
    totalCorners:finite(evidence.totalCorners)??((metric('corners','home')??0)+(metric('corners','away')??0)),
    totalCards:finite(evidence.totalCards),totalFouls:finite(evidence.totalFouls),momentumScore:finite(event?.radar?.momentumScore),signalCount:finite(event?.radar?.signalCount),dominantSide:text(event?.radar?.dominantSide)||null
  };
}
function currentContext(event={},candidate={}){
  const ctx=object(event.liveHistoricalContext),fixture=object(ctx.currentFixture),lineups=list(fixture.lineups),homeLineup=lineupForTeam(lineups,candidate.homeTeam),awayLineup=lineupForTeam(lineups,candidate.awayTeam);
  const home=lineupRegularity(homeLineup,ctx.homeRoster),away=lineupRegularity(awayLineup,ctx.awayRoster),injuries=list(fixture.injuries),weather=object(fixture.weather),newsHome=list(ctx?.homeNews?.items),newsAway=list(ctx?.awayNews?.items);
  return{homeLineup:home,awayLineup:away,formationHome:text(homeLineup?.formation)||null,formationAway:text(awayLineup?.formation)||null,injuries:injuries.length,newsHome:newsHome.length,newsAway:newsAway.length,latestNewsDate:[...newsHome,...newsAway].map(item=>Date.parse(text(item?.publishedAt||item?.date||item?.observedAt))).filter(Number.isFinite).sort((a,b)=>b-a)[0]||null,referee:text(fixture.referee)||null,stadium:text(fixture.venueName||fixture?.venue?.name)||null,humidityPct:finite(weather.humidity),temperatureC:finite(weather.temperature??weather.temp),weather:text(weather.description||weather.condition)||null};
}
function firstHalfContext(event={}){const first=object(event?.liveHistoricalContext?.summaries?.firstHalf);return{home:object(first.home),away:object(first.away)};}
function marketEvidence(event={},candidate={}){
  const selected=selectedMarket(event,candidate),market=normalize(candidate.market),period=normalize(candidate.period),live=liveMetrics(event,selected),firstHalf=firstHalfContext(event),current=currentContext(event,candidate),ctx=object(event.liveHistoricalContext),h2hMatches=Number(ctx?.summaries?.headToHead?.matches||list(ctx.headToHead).length||0);
  const firstHalfRelevant=period==='1h'||market.includes('first half')||market.includes('first_half');
  return{live,firstHalfRelevant,firstHalf,current,h2hMatches,historicalHomeMatches:Number(ctx?.summaries?.home?.matches||0),historicalAwayMatches:Number(ctx?.summaries?.away?.matches||0),generatedAt:text(ctx.generatedAt)||null};
}
function n(value){return finite(value)===null?'n/d':String(value);}
function liveReasonLines(candidate={},evidence={}){
  const l=object(evidence.live),rows=[];
  if(l.minute!==null)rows.push(`• Minuto/periodo: <b>${html(l.minute)}' · ${html(l.period)}</b>`);
  if(l.totalShotsOnTarget!==null)rows.push(`• Tiros a puerta: <b>${html(l.totalShotsOnTarget)}</b>${l.homeShotsOnTarget!==null&&l.awayShotsOnTarget!==null?` (${html(l.homeShotsOnTarget)}-${html(l.awayShotsOnTarget)})`:''}.`);
  if(l.totalShots!==null)rows.push(`• Tiros totales: <b>${html(l.totalShots)}</b>${l.homeTotalShots!==null&&l.awayTotalShots!==null?` (${html(l.homeTotalShots)}-${html(l.awayTotalShots)})`:''}.`);
  if(l.totalXg!==null&&l.totalXg>0)rows.push(`• xG acumulado: <b>${html(Math.round(l.totalXg*100)/100)}</b>${l.homeXg!==null&&l.awayXg!==null?` (${html(l.homeXg)}-${html(l.awayXg)})`:''}.`);
  if(normalize(candidate.market).includes('corner')&&l.totalCorners!==null)rows.push(`• Córners: <b>${html(l.totalCorners)}</b>.`);
  if(normalize(candidate.market).includes('card')&&(l.totalCards!==null||l.totalFouls!==null))rows.push(`• Disciplina: <b>${n(l.totalCards)} tarjetas · ${n(l.totalFouls)} faltas</b>.`);
  if(l.momentumScore!==null)rows.push(`• Momentum BetPro: <b>${html(l.momentumScore)}/100</b> · ${html(l.signalCount??0)} señales.`);
  return rows.slice(0,6);
}
function firstHalfLine(label,row={}){const matches=Number(row.matches||0);if(!matches)return`• ${label} 1H: sin muestra válida al descanso.`;return`• <b>${label} 1H</b>: ${matches} partidos · gol 1H en ${n(row.over05Pct)}% · 2+ goles 1H ${n(row.over15Pct)}% · marca ${n(row.scoredPct)}% · encaja ${n(row.concededPct)}% · recientes 10: gol 1H ${n(row?.recent10?.over05Pct)}%.`;}
function lineupLine(label,row={},formation=null){if(!row.starters)return`• ${label}: alineación actual no archivada/verificada.`;return`• <b>${label} XI</b>${formation?` (${html(formation)})`:''}: ${row.matched}/${row.starters} titulares con histórico; ${row.regular} regulares${row.regularPct!==null?` (${html(row.regularPct)}%)`:''}${row.regularNames.length?` · ${row.regularNames.map(html).join(', ')}`:''}.`;}
function historyLines(candidate={},evidence={}){
  const rows=[];
  if(evidence.firstHalfRelevant){rows.push(firstHalfLine(candidate.homeTeam,evidence.firstHalf.home),firstHalfLine(candidate.awayTeam,evidence.firstHalf.away));}
  else rows.push(`• Base equipos: <b>${evidence.historicalHomeMatches}</b> partidos ${html(candidate.homeTeam)} · <b>${evidence.historicalAwayMatches}</b> ${html(candidate.awayTeam)}.`);
  rows.push(lineupLine(candidate.homeTeam,evidence.current.homeLineup,evidence.current.formationHome),lineupLine(candidate.awayTeam,evidence.current.awayLineup,evidence.current.formationAway));
  rows.push(`• H2H: <b>${evidence.h2hMatches}</b> partidos disponibles; se usa como contexto secundario, nunca como requisito de muestra.`);
  if(evidence.current.injuries||evidence.current.newsHome||evidence.current.newsAway)rows.push(`• Contexto plantilla: ${evidence.current.injuries} bajas/lesiones archivadas en fixture · noticias ${evidence.current.newsHome}+${evidence.current.newsAway}${evidence.current.latestNewsDate?` · corte ${jsonDate(evidence.current.latestNewsDate)}`:''}.`);
  if(evidence.current.referee)rows.push(`• Árbitro: <b>${html(evidence.current.referee)}</b>.`);
  if(evidence.current.stadium)rows.push(`• Estadio: ${html(evidence.current.stadium)}.`);
  if(evidence.current.humidityPct!==null||evidence.current.temperatureC!==null||evidence.current.weather)rows.push(`• Entorno: ${evidence.current.temperatureC!==null?`${html(evidence.current.temperatureC)} ºC`:''}${evidence.current.humidityPct!==null?` · humedad ${html(evidence.current.humidityPct)}%`:''}${evidence.current.weather?` · ${html(evidence.current.weather)}`:''}.`);
  return rows;
}
function buildMessage(candidate={},evidence={}){
  const rows=['🧪 <b>BETPRO AI — LIVE PARA VEREDICTO CEO</b>','⚠️ Prueba privada: no se publica por este voto.','',`⚽ <b>${html(candidate.homeTeam)} — ${html(candidate.awayTeam)}</b>${candidate.scoreline?` · ${html(candidate.scoreline)}`:''}`,`🎯 <b>${html(candidate.market||'mercado pendiente')} · ${html(candidate.selection||'selección pendiente')}${candidate.line!==null&&candidate.line!==undefined?` ${html(candidate.line)}`:''}</b>`];
  if(candidate.bet365Odd!==null&&candidate.bet365Odd!==undefined)rows.push(`Bet365: <b>${html(candidate.bet365Odd)}</b>${candidate.quoteTimestamp?` · ${html(candidate.quoteTimestamp)}`:''}`);
  rows.push('','🔥 <b>POR QUÉ LO VEO AHORA</b>',...liveReasonLines(candidate,evidence));
  if(candidate.shortThesis)rows.push(`• Lectura: ${html(candidate.shortThesis)}`);
  rows.push('','📚 <b>EVIDENCIA ESPECÍFICA DEL MERCADO</b>',...historyLines(candidate,evidence));
  if(candidate.modelProbability!==null&&candidate.modelProbability!==undefined)rows.push('',`Modelo: ${(Number(candidate.modelProbability)*100).toFixed(1)}% · cuota justa ${candidate.fairOdds!==null&&candidate.fairOdds!==undefined?Number(candidate.fairOdds).toFixed(2):'n/d'} · value ${candidate.expectedValuePct!==null&&candidate.expectedValuePct!==undefined?Number(candidate.expectedValuePct).toFixed(1)+'%':'n/d'}.`);
  rows.push(`🤖 <b>BetPro:</b> ${html(candidate.provisionalVerdict||'SIN VEREDICTO')}`,`🧱 Gate actual: <code>${html(candidate.blockers?.[0]||'NINGUNO')}</code>`,'','Tu voto queda guardado para comparar BetPro ↔ CEO ↔ resultado final.');
  return rows.join('\n');
}
async function telegramCall(token,method,payload,fetchImpl=fetch){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
function fingerprint(candidate={},evidence={}){return base.candidateFingerprint({...candidate,marketSpecificEvidence:{live:evidence.live,firstHalf:evidence.firstHalf,current:{homeLineup:evidence.current.homeLineup,awayLineup:evidence.current.awayLineup},h2hMatches:evidence.h2hMatches}});}
export async function sendCeoLiveCandidatePreview(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const[snapshot,laneStatus,privateReview]=await Promise.all([readJson(store,base.SNAPSHOT_KEY),readJson(store,base.PICK_LANE_STATUS_KEY),readJson(store,base.PRIVATE_REVIEW_STATUS_KEY)]);
  if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  if(privateReview?.reviewRequested===true&&privateReview?.messageReceiptPresent===true)return{ok:true,skipped:true,reason:'OFFICIAL_PRIVATE_REVIEW_ALREADY_DELIVERED'};
  const candidate=base.selectCeoLiveCandidate(snapshot,object(laneStatus?.live));if(!candidate?.homeTeam||!candidate?.awayTeam)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_CANDIDATE'};
  const allEvents=[...list(snapshot.verifiedCandidates),...list(snapshot.candidates),...list(snapshot.events)],event=allEvents.find(item=>text(item?.fixtureId)===text(candidate.fixtureId))||{},evidence=marketEvidence(event,candidate),id=fingerprint(candidate,evidence),notifiedKey=`${NOTIFIED_KEY_PREFIX}${id}`;
  if(await store.get(notifiedKey))return{ok:true,skipped:true,reason:'CEO_CANDIDATE_ALREADY_NOTIFIED',id};
  const record={...candidate,id,fingerprint:id,marketSpecificEvidence:evidence,observedAt:text(snapshot.generatedAt)||new Date(options.nowMs||Date.now()).toISOString(),sourceSnapshotKey:base.SNAPSHOT_KEY};
  await writeJson(store,`${base.CANDIDATE_KEY_PREFIX}${id}`,record);await writeJson(store,base.LATEST_CANDIDATE_KEY,{id,fingerprint:id,observedAt:record.observedAt});
  const credentials=privateReviewTelegramCredentialPairs(env)[0];if(!credentials)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',id};
  const keyboard=await base.feedbackKeyboard(env.BETPRO_ADMIN_TOKEN,id),publicBase=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE,fetchImpl=options.fetchImpl||fetch;
  await telegramCall(credentials.token,'setWebhook',{url:`${publicBase}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']},fetchImpl);
  const{response,body}=await telegramCall(credentials.token,'sendMessage',{chat_id:credentials.chatId,text:buildMessage(record,evidence),parse_mode:'HTML',disable_web_page_preview:true,reply_markup:keyboard},fetchImpl);
  if(!response.ok||body?.ok!==true)return{ok:false,error:'CEO_LIVE_FEEDBACK_TELEGRAM_SEND_FAILED',httpStatus:response.status,detail:text(body?.description),id};
  await writeJson(store,notifiedKey,{id,notifiedAt:new Date(options.nowMs||Date.now()).toISOString(),messageId:body?.result?.message_id??null},NOTIFIED_TTL_SECONDS);
  return{ok:true,skipped:false,id,messageId:body?.result?.message_id??null,marketSpecificEvidence:true,blocker:record.blockers?.[0]||null};
}

export const handleCeoLiveFeedbackCallback=base.handleCeoLiveFeedbackCallback;
export{lineupRegularity,liveMetrics,firstHalfContext,marketEvidence,buildMessage};
export default{sendCeoLiveCandidatePreview,handleCeoLiveFeedbackCallback};
