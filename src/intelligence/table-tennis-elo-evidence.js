const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const playerId=p=>lower(p?.name||p?.display||p?.nickname);
const competitionKey=r=>`${text(r?.format)||'UNKNOWN'}|${text(r?.competition)||'UNKNOWN'}`;
const expected=(ra,rb)=>1/(1+10**((rb-ra)/400));
function validMatch(r={}){const h=num(r?.score?.home),a=num(r?.score?.away);return Boolean(playerId(r.home)&&playerId(r.away)&&h!==null&&a!==null&&h!==a);}
function buildTableTennisElo(history=[],options={}){
  const k=Math.max(8,Math.min(48,Number(options.k)||24)),initial=1500,ratings=new Map(),matches=new Map(),predictions=[];
  const rows=history.filter(validMatch).sort((a,b)=>Date.parse(a.startsAt||0)-Date.parse(b.startsAt||0));
  const keyFor=(competition,p)=>`${competition}::${p}`;
  for(const r of rows){
    const competition=competitionKey(r),h=playerId(r.home),a=playerId(r.away),hk=keyFor(competition,h),ak=keyFor(competition,a),hr=ratings.get(hk)??initial,ar=ratings.get(ak)??initial,pHome=expected(hr,ar),homeWin=num(r.score.home)>num(r.score.away);
    predictions.push({eventId:r.eventId,competition,home:h,away:a,pHome,homeWin,startsAt:r.startsAt});
    const actual=homeWin?1:0,delta=k*(actual-pHome);ratings.set(hk,hr+delta);ratings.set(ak,ar-delta);matches.set(hk,(matches.get(hk)||0)+1);matches.set(ak,(matches.get(ak)||0)+1);
  }
  return{ratings,matches,predictions,k,initial};
}
function metrics(rows=[]){
  const brier=rows.length?rows.reduce((s,r)=>s+(r.pHome-(r.homeWin?1:0))**2,0)/rows.length:null;
  const accuracy=rows.length?rows.filter(r=>(r.pHome>=0.5)===r.homeWin).length/rows.length:null;
  const logLoss=rows.length?-rows.reduce((s,r)=>{const p=Math.min(.999,Math.max(.001,r.pHome));return s+(r.homeWin?Math.log(p):Math.log(1-p));},0)/rows.length:null;
  return{samples:rows.length,brier,accuracy,logLoss};
}
function validatePredictionRows(rows=[],options={}){
  const holdoutFraction=Math.max(0.1,Math.min(0.4,Number(options.holdoutFraction)||0.25)),minTrain=Math.max(30,Number(options.minTrain)||100),minHoldout=Math.max(10,Number(options.minHoldout)||30),cut=Math.max(0,Math.floor(rows.length*(1-holdoutFraction))),train=rows.slice(0,cut),holdout=rows.slice(cut),trainMetrics=metrics(train),holdoutMetrics=metrics(holdout);
  const ready=train.length>=minTrain&&holdout.length>=minHoldout&&holdoutMetrics.brier!==null&&holdoutMetrics.brier<0.25&&holdoutMetrics.logLoss!==null&&holdoutMetrics.logLoss<0.693147&&holdoutMetrics.accuracy!==null&&holdoutMetrics.accuracy>=0.55;
  return{samples:rows.length,train:trainMetrics,holdout:holdoutMetrics,modelReady:ready,blockers:[...(train.length<minTrain?['ELO_INSUFFICIENT_TRAIN']:[]),...(holdout.length<minHoldout?['ELO_INSUFFICIENT_HOLDOUT']:[]),...(holdoutMetrics.brier!==null&&holdoutMetrics.brier>=0.25?['ELO_NO_BRIER_IMPROVEMENT_VS_50_50']:[]),...(holdoutMetrics.logLoss!==null&&holdoutMetrics.logLoss>=0.693147?['ELO_NO_LOGLOSS_IMPROVEMENT_VS_50_50']:[]),...(holdoutMetrics.accuracy!==null&&holdoutMetrics.accuracy<0.55?['ELO_HOLDOUT_ACCURACY_BELOW_55']:[])]};
}
function validateElo(model={},options={}){return validatePredictionRows(model.predictions||[],options);}
function validateEloByCompetition(model={},options={}){
  const groups=new Map();for(const row of model.predictions||[]){const key=text(row.competition)||'UNKNOWN';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
  return Object.fromEntries([...groups.entries()].map(([key,rows])=>[key,validatePredictionRows(rows,options)]));
}
function rateCurrent(model,event={},options={}){
  const competition=competitionKey(event),home=playerId(event.home),away=playerId(event.away),hk=`${competition}::${home}`,ak=`${competition}::${away}`,hr=model.ratings.get(hk)??1500,ar=model.ratings.get(ak)??1500,homeMatches=model.matches.get(hk)||0,awayMatches=model.matches.get(ak)||0,rawHome=expected(hr,ar),minPlayerMatches=Math.max(3,Number(options.minPlayerMatches)||8),confidence=Math.min(1,Math.min(homeMatches,awayMatches)/Math.max(minPlayerMatches,20)),homeProbability=0.5+(rawHome-0.5)*confidence;
  return{competition,home,away,homeRating:hr,awayRating:ar,homeMatches,awayMatches,rawHomeProbability:rawHome,homeProbability,awayProbability:1-homeProbability,playersReady:homeMatches>=minPlayerMatches&&awayMatches>=minPlayerMatches,minPlayerMatches};
}
function buildTableTennisEloEvidence(history=[],prematch=[],options={}){
  const model=buildTableTennisElo(history,options),validation=validateElo(model,options),competitionValidation=validateEloByCompetition(model,options),rated=prematch.map(e=>{const rating=rateCurrent(model,e,options),specific=competitionValidation[rating.competition]||{samples:0,train:{samples:0},holdout:{samples:0},modelReady:false,blockers:['ELO_COMPETITION_NO_HISTORY']};return{eventId:e.eventId,startsAt:e.startsAt,format:e.format,competition:e.competition,home:e.home,away:e.away,...rating,competitionValidation:specific};}).sort((a,b)=>Math.abs(b.homeProbability-.5)-Math.abs(a.homeProbability-.5));
  const readyCompetitions=Object.entries(competitionValidation).filter(([,v])=>v.modelReady).map(([k])=>k);
  return{schemaVersion:3,modelReady:readyCompetitions.length>0,globalValidation:validation,validation,competitionValidation,readyCompetitions,rated:rated.slice(0,25),pickGenerationEnabled:false,blockers:readyCompetitions.length?['EXACT_BET365_VALUE_GATE_STILL_REQUIRED']:['NO_COMPETITION_SPECIFIC_ELO_MODEL_READY']};
}
export{expected,buildTableTennisElo,metrics,validatePredictionRows,validateElo,validateEloByCompetition,rateCurrent,buildTableTennisEloEvidence};
export default{buildTableTennisEloEvidence};