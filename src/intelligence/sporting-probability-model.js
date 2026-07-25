const HYBRID_MODE='hybrid_market_sporting_v1';
const MAX_GOALS=12;
const VALUE_ONLY_BLOCKERS=new Set(['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE','RULE_STATUS_BLOCKED']);

function clean(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function clamp(value,min=0,max=1){return Math.max(min,Math.min(max,Number(value)||0));}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function canonicalFamily(value){const family=clean(value).toLowerCase();if(family==='total_goals_over_2_5')return'total_goals';if(family==='both_teams_to_score')return'btts';return family;}
function halfLine(value){const line=finite(value);return line!==null&&Math.abs(line*2-Math.round(line*2))<1e-9&&Math.abs(Math.round(line*2)%2)===1?line:null;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}
function factorial(value){let result=1;for(let index=2;index<=value;index++)result*=index;return result;}
function scoreGrid(homeLambda,awayLambda){const rows=[];for(let home=0;home<=MAX_GOALS;home++)for(let away=0;away<=MAX_GOALS;away++)rows.push({home,away,p:poisson(homeLambda,home)*poisson(awayLambda,away)});const mass=rows.reduce((sum,row)=>sum+row.p,0)||1;return rows.map(row=>({...row,p:row.p/mass}));}
function form(event={},side){return event?.sportingAnalysis?.[`${side}Form`]||event?.sportingContext?.[`${side}Form`]||event?.analysis?.[`${side}Form`]||{};}
function h2h(event={}){return event?.historicalContext?.headToHead||event?.history?.headToHead||{};}
function deriveLambdas(event={}){
  const home=form(event,'home'),away=form(event,'away'),homeMatches=finite(home.matches)||0,awayMatches=finite(away.matches)||0;
  const homeFor=finite(home.averageGoalsFor),homeAgainst=finite(home.averageGoalsAgainst),awayFor=finite(away.averageGoalsFor),awayAgainst=finite(away.averageGoalsAgainst);
  if(homeMatches<3||awayMatches<3||[homeFor,homeAgainst,awayFor,awayAgainst].some(value=>value===null))return null;
  let homeLambda=clamp((homeFor+awayAgainst)/2,0.15,4.5),awayLambda=clamp((awayFor+homeAgainst)/2,0.15,4.5);
  const direct=h2h(event),directMatches=finite(direct.matches)||0,directAverage=finite(direct.averageTotalGoals),currentTotal=homeLambda+awayLambda;
  if(directMatches>=3&&directAverage!==null&&currentTotal>0){const directWeight=Math.min(0.15,directMatches*0.015),targetTotal=clamp(directAverage,0.5,6.5),scale=((1-directWeight)*currentTotal+directWeight*targetTotal)/currentTotal;homeLambda*=scale;awayLambda*=scale;}
  return{homeLambda,awayLambda,homeMatches,awayMatches,h2hMatches:directMatches};
}
function probabilityFromGrid(event={},grid=[]){
  const family=canonicalFamily(event.family||event.market),selection=clean(event.selection).toLowerCase(),team=clean(event.team).toLowerCase(),line=halfLine(event.line);
  const sum=predicate=>grid.reduce((total,row)=>total+(predicate(row)?row.p:0),0),homeWin=sum(row=>row.home>row.away),draw=sum(row=>row.home===row.away),awayWin=sum(row=>row.home<row.away);
  if(family==='match_winner')return selection==='home'?homeWin:selection==='draw'?draw:selection==='away'?awayWin:null;
  if(family==='double_chance')return selection==='home_or_draw'?homeWin+draw:selection==='away_or_draw'?awayWin+draw:selection==='home_or_away'?homeWin+awayWin:null;
  if(family==='draw_no_bet'){const decisive=homeWin+awayWin;if(decisive<=0)return null;return selection==='home'?homeWin/decisive:selection==='away'?awayWin/decisive:null;}
  if(family==='total_goals'&&line!==null)return selection==='over'?sum(row=>row.home+row.away>line):selection==='under'?sum(row=>row.home+row.away<line):null;
  if(family==='team_total_goals'&&line!==null){const key=team==='away'?'away':'home';return selection==='over'?sum(row=>row[key]>line):selection==='under'?sum(row=>row[key]<line):null;}
  if(family==='btts'){const yes=sum(row=>row.home>0&&row.away>0);return selection==='yes'?yes:selection==='no'?1-yes:null;}
  if(family==='clean_sheet'){const yes=team==='away'?sum(row=>row.home===0):sum(row=>row.away===0);return selection==='yes'?yes:selection==='no'?1-yes:null;}
  if(family==='win_to_nil'){const yes=team==='away'?sum(row=>row.away>row.home&&row.home===0):sum(row=>row.home>row.away&&row.away===0);return selection==='yes'?yes:selection==='no'?1-yes:null;}
  if(family==='first_team_to_score'||family==='last_team_to_score'){const none=sum(row=>row.home===0&&row.away===0),scored=1-none;if(selection==='none')return none;if(scored<=0)return null;const homeRate=grid.reduce((sum,row)=>sum+row.home*row.p,0),awayRate=grid.reduce((sum,row)=>sum+row.away*row.p,0),totalRate=homeRate+awayRate;if(totalRate<=0)return null;return selection==='home'?scored*homeRate/totalRate:selection==='away'?scored*awayRate/totalRate:null;}
  if(family==='odd_even_goals'){const even=sum(row=>(row.home+row.away)%2===0);return selection==='even'?even:selection==='odd'?1-even:null;}
  return null;
}
function evidenceWeight(event={},lambdas={},marketProbability=0.5,sportingProbability=0.5){
  const recent=Math.min(10,(lambdas.homeMatches||0)+(lambdas.awayMatches||0)),direct=Math.min(5,lambdas.h2hMatches||0),reliability=recent/10,directReliability=direct/5,disagreement=Math.abs(sportingProbability-marketProbability);
  let weight=Math.min(0.35,0.15+0.15*reliability+0.05*directReliability);
  if(disagreement>0.2)weight=Math.min(weight,0.2);
  return round(weight,4);
}
function bet365Odd(event={}){const direct=finite(event?.bet365Reference?.decimalOdd);if(direct!==null&&direct>1)return direct;const quote=(Array.isArray(event.availableOdds)?event.availableOdds:[]).find(item=>clean(item.bookmaker).toLowerCase()==='bet365');const value=finite(quote?.decimalOdd);return value!==null&&value>1?value:null;}
function filterValueBlockers(values=[]){return[...new Set((Array.isArray(values)?values:[]).map(clean).filter(value=>value&&!VALUE_ONLY_BLOCKERS.has(value)))];}
function applySportingProbabilityModel(event={}){
  const marketProbabilityRaw=finite(event.modelProbabilityPct),odd=bet365Odd(event),period=clean(event.period||'full_match').toLowerCase();
  if(marketProbabilityRaw===null||odd===null||period!=='full_match'||event?.intelligenceEvidence?.joined!==true)return event;
  const lambdas=deriveLambdas(event);if(!lambdas)return event;const grid=scoreGrid(lambdas.homeLambda,lambdas.awayLambda),sportingProbability=probabilityFromGrid(event,grid);if(sportingProbability===null)return event;
  const marketProbability=clamp(marketProbabilityRaw/100),weight=evidenceWeight(event,lambdas,marketProbability,sportingProbability),modelProbability=clamp(marketProbability*(1-weight)+sportingProbability*weight),impliedProbability=1/odd,expectedValue=modelProbability*odd-1,expectedEdge=modelProbability-impliedProbability;
  const reasons=filterValueBlockers(event.reasonCodes),blockedReasons=filterValueBlockers(event.blockedReasons),positive=expectedValue>0&&expectedEdge>0,structural=[...new Set([...reasons,...blockedReasons])],blocked=!positive||structural.length>0;
  const sampleQuality=clamp(((lambdas.homeMatches+lambdas.awayMatches)/10)*80+Math.min(20,lambdas.h2hMatches*4),0,100),disagreementPct=Math.abs(sportingProbability-marketProbability)*100,confidence=clamp((finite(event.confidence)||0)*0.65+sampleQuality*0.35-disagreementPct*0.35,0,100),dataQuality=clamp((finite(event.dataQuality)||0)*0.75+sampleQuality*0.25,0,100),risk=clamp(Math.max(finite(event.risk)||0,100-confidence+disagreementPct*0.25),0,100);
  const model={mode:HYBRID_MODE,marketProbabilityPct:round(marketProbability*100,2),sportingProbabilityPct:round(sportingProbability*100,2),hybridProbabilityPct:round(modelProbability*100,2),weightPct:round(weight*100,2),homeExpectedGoals:round(lambdas.homeLambda,3),awayExpectedGoals:round(lambdas.awayLambda,3),recentMatches:lambdas.homeMatches+lambdas.awayMatches,h2hMatches:lambdas.h2hMatches};
  const thesis=`${clean(event.sportingThesis||event.thesis)} Modelo deportivo independiente: ${model.homeExpectedGoals}-${model.awayExpectedGoals} goles esperados, probabilidad deportiva ${model.sportingProbabilityPct}% y probabilidad híbrida ${model.hybridProbabilityPct}% para ${clean(event.selection)}.`.trim();
  return{...event,modelProbabilityPct:model.hybridProbabilityPct,fairOdd:modelProbability>0?round(1/modelProbability,3):null,expectedValue:round(expectedValue*100,2),expectedEdge:round(expectedEdge*100,2),confidence:round(confidence,2),dataQuality:round(dataQuality,2),risk:round(risk,2),radarState:blocked?'BLOCKED':'ANALYZE',ruleStatus:blocked?'BLOCKED':'PASSED',reasonCodes:blocked?[...structural,...(!positive?[expectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,expectedEdge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean):[])]:[],blockedReasons:blocked?[...structural,...(!positive?[expectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,expectedEdge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean):[])]:[],sportingThesis:thesis,marketAnalysis:{...(event.marketAnalysis||{}),consensusProbabilityPct:model.marketProbabilityPct,sportingProbabilityPct:model.sportingProbabilityPct,hybridProbabilityPct:model.hybridProbabilityPct,fairOdd:modelProbability>0?round(1/modelProbability,3):null,expectedValuePct:round(expectedValue*100,2),expectedEdgePct:round(expectedEdge*100,2),sportingModel:model},consensusTrace:{...(event.consensusTrace||{}),sportingModel:model},metricsSource:{...(event.metricsSource||{}),modelProbabilityPct:'hybrid_market_and_sporting_poisson',fairOdd:'hybrid_market_and_sporting_poisson',expectedValue:'hybrid_market_and_sporting_poisson',expectedEdge:'hybrid_market_and_sporting_poisson',confidence:'hybrid_market_depth_sporting_sample',dataQuality:'hybrid_market_depth_sporting_sample',risk:'hybrid_market_sporting_disagreement',mode:HYBRID_MODE}};
}

module.exports={HYBRID_MODE,MAX_GOALS,VALUE_ONLY_BLOCKERS,canonicalFamily,halfLine,scoreGrid,deriveLambdas,probabilityFromGrid,evidenceWeight,bet365Odd,filterValueBlockers,applySportingProbabilityModel};
