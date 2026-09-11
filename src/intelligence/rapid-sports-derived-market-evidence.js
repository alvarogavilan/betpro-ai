import {loadSettled,loadPrematch,splitEval} from './rapid-sports-threshold-opportunities.js';
import {readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent} from '../ingestion/bet365-multisport-raw-mirror.js';
import {normalizeRecord} from './rapid-sports-history-warehouse.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const playerId=p=>lower(p?.name||p?.display||p?.nickname);
const aliases=p=>[p?.display,p?.name,p?.nickname].map(lower).filter(Boolean);
const pairKey=e=>[playerId(e.home),playerId(e.away)].filter(Boolean).sort().join('::');
const MAP_SERIES_FORMATS=new Set(['CS2','LOL','DOTA','VALORANT']);

function marketKind(m={},event={}){
  const n=lower(m.marketName),s=lower(m.selection),line=num(m.line),sport=lower(event.sport).replace('-','_'),format=text(event.format).toUpperCase();
  if(/map handicap|maps handicap|handicap maps|map spread/.test(n))return{kind:'MAP_HANDICAP',line};
  if(/total maps|maps total|number of maps/.test(n))return{kind:'TOTAL_MAPS',line};
  if(/set handicap|sets handicap|handicap sets|set spread/.test(n))return{kind:'SET_HANDICAP',line};
  if(/total sets|sets total|number of sets/.test(n))return{kind:'TOTAL_SETS',line};
  if((n==='spread'||n==='spreads')&&sport==='esports'&&MAP_SERIES_FORMATS.has(format))return{kind:'MAP_HANDICAP',line,providerAlias:'Spread'};
  if((n==='totals'||n==='total')&&sport==='esports'&&MAP_SERIES_FORMATS.has(format))return{kind:'TOTAL_MAPS',line,providerAlias:'Totals'};
  if((n==='spread'||n==='spreads')&&sport==='table_tennis')return{kind:'SET_HANDICAP',line,providerAlias:'Spread'};
  if((n==='totals'||n==='total')&&sport==='table_tennis')return{kind:'TOTAL_POINTS',line,providerAlias:'Totals'};
  if(/\+1\.5/.test(s)&&/map/.test(n))return{kind:'MAP_HANDICAP',line:line??1.5};
  if(/\+1\.5/.test(s)&&/set/.test(n))return{kind:'SET_HANDICAP',line:line??1.5};
  return null;
}
function selectedParticipantId(event={},market={}){
  const s=lower(market.selection),h=playerId(event.home),a=playerId(event.away);
  if(s==='home'||s==='1'||s==='player 1')return h||null;
  if(s==='away'||s==='2'||s==='player 2')return a||null;
  if(aliases(event.home).some(x=>x&&s.includes(x)))return h||null;
  if(aliases(event.away).some(x=>x&&s.includes(x)))return a||null;
  return null;
}
function sideFromSelection(event={},market={}){
  const s=lower(market.selection),selected=selectedParticipantId(event,market),h=playerId(event.home),a=playerId(event.away);
  if(selected&&selected===h)return'HOME';
  if(selected&&selected===a)return'AWAY';
  if(s==='home'||s==='1')return'HOME';
  if(s==='away'||s==='2')return'AWAY';
  if(/over/.test(s))return'OVER';if(/under/.test(s))return'UNDER';
  return null;
}
function settledScore(r={}){const h=num(r?.score?.home),a=num(r?.score?.away);return h===null||a===null?null:{home:h,away:a,total:h+a};}
function settledTotalPoints(r={}){return num(r?.pointHistory?.totalPoints);}
function historicalSideForSelected(record={},selectedId){
  if(!selectedId)return null;
  const h=playerId(record.home),a=playerId(record.away);
  if(h===selectedId)return'HOME';
  if(a===selectedId)return'AWAY';
  return null;
}
function outcomeFor(record={},event={},market={}){
  const k=marketKind(market,event),side=sideFromSelection(event,market);if(!k||!side)return null;
  let line=num(market.line??k.line);
  if(k.kind==='TOTAL_POINTS'){
    const total=settledTotalPoints(record);if(total===null||line===null)return null;if(total===line)return null;return side==='OVER'?total>line:side==='UNDER'?total<line:null;
  }
  const score=settledScore(record);if(!score)return null;
  if(k.kind==='TOTAL_MAPS'||k.kind==='TOTAL_SETS'){
    if(line===null)return null;if(score.total===line)return null;return side==='OVER'?score.total>line:side==='UNDER'?score.total<line:null;
  }
  if(line===null){const m=lower(market.selection).match(/([+-]\d+(?:\.\d+)?)/);line=m?Number(m[1]):null;}
  if(line===null)return null;
  const selectedId=selectedParticipantId(event,market);
  const historicalSide=selectedId?historicalSideForSelected(record,selectedId):side;
  if(!historicalSide)return null;
  const selected=historicalSide==='HOME'?score.home:historicalSide==='AWAY'?score.away:null,opp=historicalSide==='HOME'?score.away:historicalSide==='AWAY'?score.home:null;if(selected===null||opp===null)return null;
  const adjusted=selected+line;if(adjusted===opp)return null;return adjusted>opp;
}
function compatibleSeries(record={},event={}){
  if(text(event.sport)!=='esports')return true;
  const current=text(event.seriesFormat).toUpperCase();
  if(!current||current==='UNKNOWN'||!event.seriesFormatExplicit)return true;
  const historical=text(record.seriesFormat).toUpperCase();
  if(current==='BO3')return historical==='BO3'||historical==='BO3_OBSERVED';
  if(current==='BO5')return historical==='BO5'||historical==='BO5_OBSERVED';
  if(current==='BO1')return historical==='BO1';
  return historical===current;
}
function compatibleHistory(history=[],event={}){
  const competition=text(event.competition),format=text(event.format),pair=pairKey(event),home=playerId(event.home),away=playerId(event.away);
  const scored=history.filter(r=>settledScore(r));
  const competitionRows=scored.filter(r=>text(r.competition)===competition&&(!format||text(r.format)===format)&&compatibleSeries(r,event));
  const participantRows=competitionRows.filter(r=>[playerId(r.home),playerId(r.away)].some(x=>x===home||x===away));
  const h2hRows=competitionRows.filter(r=>pair&&pairKey(r)===pair);
  return{competitionRows,participantRows,h2hRows};
}
function evidenceFor(history,event,market,options={}){
  const k=marketKind(market,event);if(!k)return[];const groups=compatibleHistory(history,event),won=r=>outcomeFor(r,event,market);
  return [
    ['COMPETITION_DERIVATIVE',groups.competitionRows],
    ['COMPETITION_PARTICIPANTS_DERIVATIVE',groups.participantRows],
    ['COMPETITION_H2H_DERIVATIVE',groups.h2hRows]
  ].map(([scope,rows])=>({scope,marketKind:k.kind,providerAlias:k.providerAlias||null,seriesFormat:event.seriesFormat||'UNKNOWN',...splitEval(rows,won,{minTrain:Number(options.minTrain)||30,minHoldout:Number(options.minHoldout)||10,holdoutFraction:0.25})}));
}
function bestEvidence(groups=[]){return groups.filter(g=>g.evidenceReady).sort((a,b)=>(b.lower95??0)-(a.lower95??0)||(b.samples??0)-(a.samples??0))[0]||null;}
async function loadLive(env,sport,maxEvents=200,nowMs=Date.now()){
  const idx=await readBet365MultisportMirrorIndex(env,sport),rows=Array.isArray(idx?.events)?idx.events:[],out=[];
  for(const row of rows.slice(0,Math.max(1,Math.min(250,Number(maxEvents)||200)))){
    const snap=await readBet365MultisportMirrorEvent(env,sport,row.eventId);if(!snap)continue;
    const rec=normalizeRecord(sport==='table-tennis'?'table_tennis':'esports',snap);
    if(lower(rec.status)!=='live')continue;
    const captured=Date.parse(rec.capturedAt||snap.capturedAt||'');
    if(!Number.isFinite(captured)||Math.max(0,(Number(nowMs)-captured)/1000)>60)continue;
    out.push({...rec,phase:'LIVE'});
  }
  return out;
}
function rowFor(event,market,evidence,nowMs=Date.now()){
  if(!evidence)return null;const odds=num(market.odds);if(odds===null||odds<1.40)return null;const p=num(evidence.lower95);if(p===null||p<=0.5)return null;
  const capturedAt=market.capturedAt||event.capturedAt||null,ts=Date.parse(capturedAt||''),ageSeconds=Number.isFinite(ts)?Math.max(0,(Number(nowMs)-ts)/1000):Infinity;
  const phase=event.phase||((lower(event.status)==='live')?'LIVE':'PREMATCH'),maxAgeSeconds=phase==='LIVE'?60:900;if(ageSeconds>maxAgeSeconds)return null;
  const ev=p*odds-1,edge=p-1/odds;
  return{eventId:event.eventId,sport:event.sport,phase,format:event.format,seriesFormat:event.seriesFormat||'UNKNOWN',competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,marketKind:evidence.marketKind||null,selection:market.selection,line:market.line,odds,capturedAt,ageSeconds,maxAgeSeconds,bookmaker:'Bet365',bet365MirrorObserved:true,fairProbabilityConservative:p,modelProbability:p,edge,ev,evidence:{...evidence,evidenceReady:true},sourceModel:'RAPID_DERIVED_MARKET_EMPIRICAL_V7',status:ev>0?'DERIVED_CONFIDENCE_CANDIDATE':'DERIVED_WATCH_ONLY'};
}
async function buildDerivedRapidSportsReport(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const [eh,th,ep,tp,el,tl]=await Promise.all([loadSettled(env,'ESPORTS',1500),loadSettled(env,'TABLE_TENNIS',1500),loadPrematch(env,'esports',200,nowMs),loadPrematch(env,'table-tennis',200,nowMs),loadLive(env,'esports',200,nowMs),loadLive(env,'table-tennis',200,nowMs)]);
  const rows=[],watch=[];for(const [history,events] of [[eh,[...ep.map(e=>({...e,phase:'PREMATCH'})),...el]],[th,[...tp.map(e=>({...e,phase:'PREMATCH'})),...tl]]])for(const event of events)for(const market of event.markets||[]){const kind=marketKind(market,event);if(!kind)continue;const groups=evidenceFor(history,event,market,options),best=bestEvidence(groups),row=rowFor(event,market,best,nowMs);watch.push({eventId:event.eventId,sport:event.sport,phase:event.phase,format:event.format,seriesFormat:event.seriesFormat||'UNKNOWN',competition:event.competition,marketName:market.marketName,marketKind:kind.kind,providerAlias:kind.providerAlias||null,selection:market.selection,line:market.line,groups});if(row)rows.push(row);}
  rows.sort((a,b)=>(b.fairProbabilityConservative??0)-(a.fairProbabilityConservative??0)||(b.evidence?.samples??0)-(a.evidence?.samples??0)||(b.ev??-99)-(a.ev??-99));
  return{schemaVersion:7,generatedAt:new Date(nowMs).toISOString(),counts:{prematchEsports:ep.length,prematchTableTennis:tp.length,liveEsports:el.length,liveTableTennis:tl.length,settledEsports:eh.length,settledTableTennis:th.length,derivedMarketsSeen:watch.length,providerSpreadSeen:watch.filter(r=>r.providerAlias==='Spread').length,providerTotalsSeen:watch.filter(r=>r.providerAlias==='Totals').length,totalPointsMarketsSeen:watch.filter(r=>r.marketKind==='TOTAL_POINTS').length,totalPointsEvidenceReady:rows.filter(r=>r.marketKind==='TOTAL_POINTS').length,liveDerivedMarketsSeen:watch.filter(r=>r.phase==='LIVE').length,statisticallyReady:rows.length,liveStatisticallyReady:rows.filter(r=>r.phase==='LIVE').length,strong:rows.filter(r=>r.fairProbabilityConservative>=0.62).length,high:rows.filter(r=>r.fairProbabilityConservative>=0.68).length},candidates:rows.slice(0,50),watch:watch.slice(0,80),policy:{priority:'CONFIDENCE_FIRST',minimumOdds:1.40,minimumProbability:0.50,positiveEvSafetyBelt:true,prematchFreshnessSeconds:900,liveFreshnessSeconds:60,exactBet365CentsRequiredForDiscovery:false,bet365MirrorObservationRequiredForReview:true,providerMarketAliases:{esports:{Spread:'MAP_HANDICAP',Totals:'TOTAL_MAPS_FOR_VERIFIED_MAP_SERIES_FORMATS_ONLY'},tableTennis:{Spread:'SET_HANDICAP',Totals:'TOTAL_POINTS_REQUIRES_EXPLICIT_SETTLED_PERIOD_POINTS'}},handicapHistoryOrientation:'SELECTED_PARTICIPANT',seriesFormatPolicy:'EXPLICIT_BO3_BO5_SEGMENTATION_WHEN_AVAILABLE',noFabricatedProbability:true}};
}
export{MAP_SERIES_FORMATS,marketKind,selectedParticipantId,sideFromSelection,settledTotalPoints,historicalSideForSelected,outcomeFor,compatibleSeries,compatibleHistory,evidenceFor,bestEvidence,loadLive,rowFor,buildDerivedRapidSportsReport};
export default{buildDerivedRapidSportsReport};
