import {loadSettled,loadPrematch,splitEval} from './rapid-sports-threshold-opportunities.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const playerId=p=>lower(p?.name||p?.display||p?.nickname);
const pairKey=e=>[playerId(e.home),playerId(e.away)].filter(Boolean).sort().join('::');

function marketKind(m={}){
  const n=lower(m.marketName),s=lower(m.selection),line=num(m.line);
  if(/map handicap|maps handicap|handicap maps|map spread/.test(n))return{kind:'MAP_HANDICAP',line};
  if(/total maps|maps total|number of maps/.test(n))return{kind:'TOTAL_MAPS',line};
  if(/set handicap|sets handicap|handicap sets|set spread/.test(n))return{kind:'SET_HANDICAP',line};
  if(/total sets|sets total|number of sets/.test(n))return{kind:'TOTAL_SETS',line};
  if(/\+1\.5/.test(s)&&/map/.test(n))return{kind:'MAP_HANDICAP',line:line??1.5};
  if(/\+1\.5/.test(s)&&/set/.test(n))return{kind:'SET_HANDICAP',line:line??1.5};
  return null;
}
function sideFromSelection(event={},market={}){
  const s=lower(market.selection),h=playerId(event.home),a=playerId(event.away);
  if(s==='home'||s==='1'||s.includes(h)&&h)return'HOME';
  if(s==='away'||s==='2'||s.includes(a)&&a)return'AWAY';
  if(/over/.test(s))return'OVER';if(/under/.test(s))return'UNDER';
  return null;
}
function settledScore(r={}){const h=num(r?.score?.home),a=num(r?.score?.away);return h===null||a===null?null:{home:h,away:a,total:h+a};}
function outcomeFor(record={},event={},market={}){
  const score=settledScore(record),k=marketKind(market),side=sideFromSelection(event,market);if(!score||!k||!side)return null;
  let line=num(market.line??k.line);
  if(k.kind==='TOTAL_MAPS'||k.kind==='TOTAL_SETS'){
    if(line===null)return null;if(score.total===line)return null;return side==='OVER'?score.total>line:side==='UNDER'?score.total<line:null;
  }
  if(line===null){const m=lower(market.selection).match(/([+-]\d+(?:\.\d+)?)/);line=m?Number(m[1]):null;}
  if(line===null)return null;
  const selected=side==='HOME'?score.home:side==='AWAY'?score.away:null,opp=side==='HOME'?score.away:side==='AWAY'?score.home:null;if(selected===null||opp===null)return null;
  const adjusted=selected+line;if(adjusted===opp)return null;return adjusted>opp;
}
function compatibleHistory(history=[],event={}){
  const competition=text(event.competition),format=text(event.format),pair=pairKey(event),home=playerId(event.home),away=playerId(event.away);
  const scored=history.filter(r=>settledScore(r));
  const competitionRows=scored.filter(r=>text(r.competition)===competition&&(!format||text(r.format)===format));
  const participantRows=competitionRows.filter(r=>[playerId(r.home),playerId(r.away)].some(x=>x===home||x===away));
  const h2hRows=competitionRows.filter(r=>pair&&pairKey(r)===pair);
  return{competitionRows,participantRows,h2hRows};
}
function evidenceFor(history,event,market,options={}){
  const k=marketKind(market);if(!k)return[];const groups=compatibleHistory(history,event),won=r=>outcomeFor(r,event,market);
  return [
    ['COMPETITION_DERIVATIVE',groups.competitionRows],
    ['COMPETITION_PARTICIPANTS_DERIVATIVE',groups.participantRows],
    ['COMPETITION_H2H_DERIVATIVE',groups.h2hRows]
  ].map(([scope,rows])=>({scope,marketKind:k.kind,...splitEval(rows,won,{minTrain:Number(options.minTrain)||30,minHoldout:Number(options.minHoldout)||10,holdoutFraction:0.25})}));
}
function bestEvidence(groups=[]){return groups.filter(g=>g.evidenceReady).sort((a,b)=>(b.lower95??0)-(a.lower95??0)||(b.samples??0)-(a.samples??0))[0]||null;}
function rowFor(event,market,evidence,nowMs=Date.now()){
  if(!evidence)return null;const odds=num(market.odds);if(odds===null||odds<1.40)return null;const p=num(evidence.lower95);if(p===null||p<=0.5)return null;
  const ageSeconds=Math.max(0,(Number(nowMs)-Date.parse(market.capturedAt||event.capturedAt||0))/1000),ev=p*odds-1,edge=p-1/odds;
  return{eventId:event.eventId,sport:event.sport,format:event.format,competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,selection:market.selection,line:market.line,odds,capturedAt:market.capturedAt||event.capturedAt,ageSeconds,fairProbabilityConservative:p,modelProbability:p,edge,ev,evidence:{...evidence,evidenceReady:true},sourceModel:'RAPID_DERIVED_MARKET_EMPIRICAL_V1',status:ev>0?'DERIVED_CONFIDENCE_CANDIDATE':'DERIVED_WATCH_ONLY'};
}
async function buildDerivedRapidSportsReport(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const [eh,th,ep,tp]=await Promise.all([loadSettled(env,'ESPORTS',1500),loadSettled(env,'TABLE_TENNIS',1500),loadPrematch(env,'esports',200,nowMs),loadPrematch(env,'table-tennis',200,nowMs)]);
  const rows=[],watch=[];for(const [history,events] of [[eh,ep],[th,tp]])for(const event of events)for(const market of event.markets||[]){const kind=marketKind(market);if(!kind)continue;const groups=evidenceFor(history,event,market,options),best=bestEvidence(groups),row=rowFor(event,market,best,nowMs);watch.push({eventId:event.eventId,sport:event.sport,competition:event.competition,marketName:market.marketName,selection:market.selection,line:market.line,groups});if(row)rows.push(row);}
  rows.sort((a,b)=>(b.fairProbabilityConservative??0)-(a.fairProbabilityConservative??0)||(b.evidence?.samples??0)-(a.evidence?.samples??0)||(b.ev??-99)-(a.ev??-99));
  return{schemaVersion:1,generatedAt:new Date(nowMs).toISOString(),counts:{prematchEsports:ep.length,prematchTableTennis:tp.length,settledEsports:eh.length,settledTableTennis:th.length,derivedMarketsSeen:watch.length,statisticallyReady:rows.length,strong:rows.filter(r=>r.fairProbabilityConservative>=0.62).length,high:rows.filter(r=>r.fairProbabilityConservative>=0.68).length},candidates:rows.slice(0,50),watch:watch.slice(0,50),policy:{priority:'CONFIDENCE_FIRST',minimumOdds:1.40,minimumProbability:0.50,exactBet365RequiredForDiscovery:false,noFabricatedProbability:true}};
}
export{marketKind,sideFromSelection,outcomeFor,compatibleHistory,evidenceFor,bestEvidence,rowFor,buildDerivedRapidSportsReport};
export default{buildDerivedRapidSportsReport};
