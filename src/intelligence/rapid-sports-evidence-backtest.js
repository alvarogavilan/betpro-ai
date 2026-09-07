const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const playerId=p=>lower(p?.nickname||p?.name||p?.display);

function outcomeForTotal(record={},market={}){
  if(!record?.settled||!record?.score)return null;
  const sport=lower(record.sport),name=lower(market.marketName),selection=lower(market.selection),line=num(market.line);
  if(line===null)return null;
  if(sport==='esports'){
    if(record.format!=='EA_FC_QUICK')return null;
    if(!/total|goals/.test(name))return null;
  }else if(sport==='table_tennis'){
    if(!/total sets|sets total|total de sets|sets/.test(name))return null;
  }else return null;
  const total=num(record.score.total);if(total===null)return null;
  const side=selection.startsWith('over')||selection.startsWith('o ')?'OVER':selection.startsWith('under')||selection.startsWith('u ')?'UNDER':null;if(!side)return null;
  if(total===line)return'PUSH';
  const won=side==='OVER'?total>line:total<line;return won?'WIN':'LOSS';
}

function wilsonLower(wins,n,z=1.96){if(!n)return 0;const p=wins/n,z2=z*z,den=1+z2/n,centre=p+z2/(2*n),spread=z*Math.sqrt((p*(1-p)+z2/(4*n))/n);return Math.max(0,(centre-spread)/den);}
function roiFrom(rows=[]){let staked=0,profit=0;for(const r of rows){if(r.outcome==='PUSH')continue;const odds=num(r.odds);if(odds===null||odds<=1)continue;staked++;profit+=r.outcome==='WIN'?odds-1:-1;}return staked?profit/staked:null;}
function settleRows(records=[]){const out=[];for(const record of records){for(const market of Array.isArray(record.markets)?record.markets:[]){const outcome=outcomeForTotal(record,market);if(!outcome)continue;out.push({eventId:record.eventId,sport:record.sport,format:record.format,competition:record.competition,startsAt:record.startsAt||null,homeId:playerId(record.home),awayId:playerId(record.away),marketName:market.marketName,selection:market.selection,line:num(market.line),odds:num(market.odds),outcome,total:record.score.total});}}return out.sort((a,b)=>Date.parse(a.startsAt||0)-Date.parse(b.startsAt||0));}
function groupKey(row,scope='PLAYER'){const side=lower(row.selection).startsWith('over')?'OVER':'UNDER';if(scope==='FORMAT')return`${row.sport}|${row.format}|${row.line}|${side}`;if(scope==='H2H')return`${row.sport}|${[row.homeId,row.awayId].sort().join('::')}|${row.line}|${side}`;return`${row.sport}|${row.format}|${row.homeId||row.awayId}|${row.line}|${side}`;}
function grouped(rows=[],scope='PLAYER'){const m=new Map();for(const row of rows){const players=scope==='PLAYER'?[row.homeId,row.awayId].filter(Boolean):[null];for(const p of players){const clone=p?{...row,homeId:p,awayId:''}:row,key=groupKey(clone,scope);if(!m.has(key))m.set(key,[]);m.get(key).push(row);}}return m;}
function evaluateGroup(key,rows,options={}){const decided=rows.filter(r=>r.outcome!=='PUSH'),wins=decided.filter(r=>r.outcome==='WIN').length,n=decided.length,pushes=rows.length-n,hitRate=n?wins/n:null,lower95=n?wilsonLower(wins,n):null,roi=roiFrom(decided),holdoutSize=Math.max(1,Math.floor(n*(Number(options.holdoutFraction)||0.2))),train=n>holdoutSize?decided.slice(0,n-holdoutSize):[],holdout=n>holdoutSize?decided.slice(n-holdoutSize):[],trainWins=train.filter(r=>r.outcome==='WIN').length,holdoutWins=holdout.filter(r=>r.outcome==='WIN').length,trainHit=train.length?trainWins/train.length:null,holdoutHit=holdout.length?holdoutWins/holdout.length:null,minTrain=Number(options.minTrain)||30,minHoldout=Number(options.minHoldout)||10,ready=train.length>=minTrain&&holdout.length>=minHoldout&&holdoutHit!==null&&lower95!==null;return{key,samples:rows.length,decided:n,pushes,wins,losses:n-wins,hitRate,lower95,roi,train:{samples:train.length,hitRate:trainHit},holdout:{samples:holdout.length,hitRate:holdoutHit},evidenceReady:ready,blockers:[...(train.length<minTrain?['INSUFFICIENT_TRAIN_SAMPLE']:[]),...(holdout.length<minHoldout?['INSUFFICIENT_HOLDOUT_SAMPLE']:[]),...(roi===null?['NO_VALID_HISTORICAL_ODDS']:[])]};}
function buildRapidSportsBacktest(records=[],options={}){const rows=settleRows(records),scopes=['PLAYER','H2H','FORMAT'],reports={};for(const scope of scopes){reports[scope]=[...grouped(rows,scope)].map(([key,group])=>evaluateGroup(key,group,options)).sort((a,b)=>(b.evidenceReady-a.evidenceReady)||(b.lower95??-1)-(a.lower95??-1)||(b.decided-a.decided));}
  const ready=[...reports.PLAYER,...reports.H2H,...reports.FORMAT].filter(x=>x.evidenceReady);return{schemaVersion:1,generatedAt:new Date(Number(options.nowMs??Date.now())).toISOString(),settledMarketRows:rows.length,readyGroups:ready.length,reports,modelReady:ready.length>0,blockers:ready.length?[]:['NO_GROUP_PASSES_TRAIN_HOLDOUT_EVIDENCE_GATE']};}

export{outcomeForTotal,wilsonLower,roiFrom,settleRows,groupKey,evaluateGroup,buildRapidSportsBacktest};
export default{buildRapidSportsBacktest};
