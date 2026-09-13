const HYBRID_MODE='hybrid_market_sporting_v1';
const INDEPENDENT_MODE='bet365_independent_conservative_v1';
const INDEPENDENT_PENDING_MODE='bet365_independent_pending_v1';
const MAX_GOALS=12;
const MAX_CORNERS=50;
const MIN_INDEPENDENT_EV=0.02;
const MIN_INDEPENDENT_EDGE=0.015;
const MAX_INDEPENDENT_DISAGREEMENT=0.2;
const MIN_CORNER_SAMPLE=5;
const VALUE_ONLY_BLOCKERS=new Set(['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE','RULE_STATUS_BLOCKED','SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED']);

function clean(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function clamp(value,min=0,max=1){return Math.max(min,Math.min(max,Number(value)||0));}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function canonicalFamily(value){const family=clean(value).toLowerCase();if(family==='total_goals_over_2_5')return'total_goals';if(family==='both_teams_to_score')return'btts';return family;}
function halfLine(value){const line=finite(value);return line!==null&&Math.abs(line*2-Math.round(line*2))<1e-9&&Math.abs(Math.round(line*2)%2)===1?line:null;}
function factorial(value){let result=1;for(let index=2;index<=value;index++)result*=index;return result;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}
function scoreGrid(homeLambda,awayLambda){const rows=[];for(let home=0;home<=MAX_GOALS;home++)for(let away=0;away<=MAX_GOALS;away++)rows.push({home,away,p:poisson(homeLambda,home)*poisson(awayLambda,away)});const mass=rows.reduce((sum,row)=>sum+row.p,0)||1;return rows.map(row=>({...row,p:row.p/mass}));}
function form(event={},side){return event?.sportingAnalysis?.[`${side}Form`]||event?.sportingContext?.[`${side}Form`]||event?.analysis?.[`${side}Form`]||{};}
function h2h(event={}){return event?.historicalContext?.headToHead||event?.history?.headToHead||{};}
function deriveLambdas(event={}){
  const home=form(event,'home'),away=form(event,'away'),homeMatches=finite(home.matches)||0,awayMatches=finite(away.matches)||0;
  const homeWeighted=home.weighted,awayWeighted=away.weighted;
  const homeFor=finite(homeWeighted?.averageGoalsFor)??finite(home.averageGoalsFor),homeAgainst=finite(homeWeighted?.averageGoalsAgainst)??finite(home.averageGoalsAgainst),awayFor=finite(awayWeighted?.averageGoalsFor)??finite(away.averageGoalsFor),awayAgainst=finite(awayWeighted?.averageGoalsAgainst)??finite(away.averageGoalsAgainst);
  const homeEffectiveSampleSize=finite(homeWeighted?.effectiveSampleSize)??homeMatches,awayEffectiveSampleSize=finite(awayWeighted?.effectiveSampleSize)??awayMatches;
  if(homeMatches<3||awayMatches<3||[homeFor,homeAgainst,awayFor,awayAgainst].some(value=>value===null))return null;
  let homeLambda=clamp((homeFor+awayAgainst)/2,0.15,4.5),awayLambda=clamp((awayFor+homeAgainst)/2,0.15,4.5);
  const direct=h2h(event),directMatches=finite(direct.matches)||0,directAverage=finite(direct.averageTotalGoals),currentTotal=homeLambda+awayLambda;
  if(directMatches>=3&&directAverage!==null&&currentTotal>0){const directWeight=Math.min(0.15,directMatches*0.015),targetTotal=clamp(directAverage,0.5,6.5),scale=((1-directWeight)*currentTotal+directWeight*targetTotal)/currentTotal;homeLambda*=scale;awayLambda*=scale;}
  return{homeLambda,awayLambda,homeMatches,awayMatches,h2hMatches:directMatches,homeEffectiveSampleSize,awayEffectiveSampleSize,weighted:Boolean(homeWeighted&&awayWeighted),modelKind:'goals'};
}
function cornerContext(event={},side){return event?.sportingAnalysis?.[`${side}StatisticalTendency`]||event?.sportingContext?.[`${side}StatisticalTendency`]||null;}
function cornerMean(context={},venue){
  if(context?.available!==true)return null;
  const corners=context.corners||{};
  const overallMatches=finite(corners.matches)||0,overall=finite(corners.perMatch),venueMatches=finite(corners?.[venue]?.matches)||0,venueMean=finite(corners?.[venue]?.perMatch);
  if(overallMatches<MIN_CORNER_SAMPLE||overall===null)return null;
  if(venueMatches>=MIN_CORNER_SAMPLE&&venueMean!==null)return{mean:venueMean,matches:venueMatches,usedVenueSplit:true,overallMatches};
  return{mean:overall,matches:overallMatches,usedVenueSplit:false,overallMatches};
}
function deriveCornerLambdas(event={}){
  const home=cornerMean(cornerContext(event,'home'),'home'),away=cornerMean(cornerContext(event,'away'),'away');
  if(!home||!away||home.mean<0||away.mean<0||home.mean>20||away.mean>20)return null;
  return{homeLambda:home.mean,awayLambda:away.mean,homeMatches:home.matches,awayMatches:away.matches,h2hMatches:0,homeEffectiveSampleSize:home.matches,awayEffectiveSampleSize:away.matches,weighted:false,modelKind:'corners',homeOverallMatches:home.overallMatches,awayOverallMatches:away.overallMatches,homeVenueSplitUsed:home.usedVenueSplit,awayVenueSplitUsed:away.usedVenueSplit};
}
// 2026-09-05 (CTO P0): "Over 0.5 goles 1a parte" -- first-half team form (team-first-half-goal-
// form.js via PR #1355, attached onto home/awayForm.firstHalf by summarizeForm) reads the real
// score.halftime rows API-Football already returns for full-match form -- zero new provider
// calls. `firstHalf.available` is only true once summarizeFirstHalfTeamForm's own >=5-real-match
// gate is met, so homeMatches/awayMatches below are never fabricated. Same shape as
// deriveLambdas/deriveCornerLambdas so every downstream consumer (applyIndependentModel's sample
// gate, sampleQuality, calibration reserve) works unchanged.
function firstHalfGoalMean(firstHalf){
  if(!firstHalf||firstHalf.available!==true)return null;
  const goalsFor=finite(firstHalf.averageGoalsFor),goalsAgainst=finite(firstHalf.averageGoalsAgainst),matches=finite(firstHalf.matches)||0;
  if(goalsFor===null||goalsAgainst===null)return null;
  return{goalsFor,goalsAgainst,matches};
}
function deriveFirstHalfLambdas(event={}){
  const home=firstHalfGoalMean(form(event,'home').firstHalf),away=firstHalfGoalMean(form(event,'away').firstHalf);
  if(!home||!away)return null;
  const homeLambda=clamp((home.goalsFor+away.goalsAgainst)/2,0.05,2.5),awayLambda=clamp((away.goalsFor+home.goalsAgainst)/2,0.05,2.5);
  return{homeLambda,awayLambda,homeMatches:home.matches,awayMatches:away.matches,h2hMatches:0,homeEffectiveSampleSize:home.matches,awayEffectiveSampleSize:away.matches,weighted:false,modelKind:'first_half_goals'};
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
  if(family==='first_team_to_score'||family==='last_team_to_score'){const none=sum(row=>row.home===0&&row.away===0),scored=1-none;if(selection==='none')return none;if(scored<=0)return null;const homeRate=grid.reduce((total,row)=>total+row.home*row.p,0),awayRate=grid.reduce((total,row)=>total+row.away*row.p,0),totalRate=homeRate+awayRate;if(totalRate<=0)return null;return selection==='home'?scored*homeRate/totalRate:selection==='away'?scored*awayRate/totalRate:null;}
  if(family==='odd_even_goals'){const even=sum(row=>(row.home+row.away)%2===0);return selection==='even'?even:selection==='odd'?1-even:null;}
  return null;
}
function finiteHandicapLine(value){return finite(value);}
function asianHandicapComponents(line){const quarterUnits=Math.round(line*4);if(quarterUnits%2===0)return[{line,weight:1}];const lower=Math.floor(quarterUnits/2)/2;return[{line:lower,weight:0.5},{line:lower+0.5,weight:0.5}];}
function asianHandicapProfile(grid,rawLine,selection){const homeLine=selection==='away'?-rawLine:rawLine;let win=0,push=0,loss=0;for(const{line,weight}of asianHandicapComponents(homeLine)){for(const row of grid){const adjusted=row.home-row.away+line;if(adjusted>0)win+=row.p*weight;else if(adjusted<0)loss+=row.p*weight;else push+=row.p*weight;}}return selection==='away'?{win:loss,push,loss:win}:{win,push,loss};}
function europeanHandicapProfile(grid,line,selection){const sum=predicate=>grid.reduce((total,row)=>total+(predicate(row)?row.p:0),0),homeWin=sum(row=>row.home+line>row.away),draw=sum(row=>row.home+line===row.away),awayWin=sum(row=>row.home+line<row.away);if(selection==='home')return{win:homeWin,push:0,loss:draw+awayWin};if(selection==='draw')return{win:draw,push:0,loss:homeWin+awayWin};if(selection==='away')return{win:awayWin,push:0,loss:homeWin+draw};return null;}
function settlementProfileFromGrid(event={},grid=[]){const family=canonicalFamily(event.family||event.market),selection=clean(event.selection).toLowerCase(),sum=predicate=>grid.reduce((total,row)=>total+(predicate(row)?row.p:0),0);if(family==='draw_no_bet'){const homeWin=sum(row=>row.home>row.away),draw=sum(row=>row.home===row.away),awayWin=sum(row=>row.home<row.away);return selection==='home'?{win:homeWin,push:draw,loss:awayWin}:selection==='away'?{win:awayWin,push:draw,loss:homeWin}:null;}if(family==='asian_handicap'){const line=finiteHandicapLine(event.line);if(line===null||(selection!=='home'&&selection!=='away'))return null;return asianHandicapProfile(grid,line,selection);}if(family==='european_handicap'){const line=finiteHandicapLine(event.line);if(line===null)return null;return europeanHandicapProfile(grid,line,selection);}const win=probabilityFromGrid(event,grid);return win===null?null:{win,push:0,loss:1-win};}
function totalCornersProfile(event={},lambdas={}){
  const line=halfLine(event.line),selection=clean(event.selection).toLowerCase(),lambda=finite(lambdas.homeLambda)!==null&&finite(lambdas.awayLambda)!==null?lambdas.homeLambda+lambdas.awayLambda:null;
  if(line===null||lambda===null||lambda<0||(selection!=='over'&&selection!=='under'))return null;
  let underOrEqual=0,totalMass=0;for(let count=0;count<=MAX_CORNERS;count++){const p=poisson(lambda,count);totalMass+=p;if(count<line)underOrEqual+=p;}
  if(totalMass<=0)return null;const under=underOrEqual/totalMass,over=1-under,win=selection==='over'?over:under;return{win,push:0,loss:1-win};
}
function conditionalWinProbability(profile={}){const decisive=Number(profile.win||0)+Number(profile.loss||0);return decisive>0?Number(profile.win||0)/decisive:null;}
function expectedReturn(profile={},odd=0){return Number(profile.win||0)*(Number(odd)-1)-Number(profile.loss||0);}
function evidenceWeight(event={},lambdas={},marketProbability=0.5,sportingProbability=0.5){const recent=Math.min(10,(lambdas.homeMatches||0)+(lambdas.awayMatches||0)),direct=Math.min(5,lambdas.h2hMatches||0),reliability=recent/10,directReliability=direct/5,disagreement=Math.abs(sportingProbability-marketProbability);let weight=Math.min(0.35,0.15+0.15*reliability+0.05*directReliability);if(disagreement>0.2)weight=Math.min(weight,0.2);return round(weight,4);}
function independentCalibrationReserve(lambdas={},marketProbability=0.5,sportingProbability=0.5){const disagreement=Math.abs(sportingProbability-marketProbability);let reserve=0.055;if((lambdas.h2hMatches||0)<3)reserve+=0.02;else reserve-=Math.min(0.01,((lambdas.h2hMatches||0)-3)*0.002);if(disagreement>0.1)reserve+=Math.min(0.05,(disagreement-0.1)*0.25);if(sportingProbability>0.8)reserve+=0.015;const totalEffectiveSampleSize=(lambdas.homeEffectiveSampleSize||0)+(lambdas.awayEffectiveSampleSize||0);reserve-=Math.min(0.02,Math.max(0,totalEffectiveSampleSize-10)*0.001);return clamp(reserve,0.04,0.14);}
function bet365Odd(event={}){const direct=finite(event?.bet365Reference?.decimalOdd);if(direct!==null&&direct>1)return direct;const quote=(Array.isArray(event.availableOdds)?event.availableOdds:[]).find(item=>clean(item.bookmaker).toLowerCase()==='bet365');const value=finite(quote?.decimalOdd);return value!==null&&value>1?value:null;}
function independentLane(event={}){return event.valueLane==='BET365_INDEPENDENT'||event.metricsSource?.mode===INDEPENDENT_PENDING_MODE;}
function filterValueBlockers(values=[]){return[...new Set((Array.isArray(values)?values:[]).map(clean).filter(value=>value&&!VALUE_ONLY_BLOCKERS.has(value)))];}
function blockedIndependent(event={},reason,lambdas=null){const reasons=[...new Set([...filterValueBlockers(event.reasonCodes),...filterValueBlockers(event.blockedReasons),reason].filter(Boolean))];return{...event,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:reasons,blockedReasons:reasons,confidence:Math.min(Number(event.confidence||0),35),risk:Math.max(Number(event.risk||0),80),consensusTrace:{...(event.consensusTrace||{}),valueLane:'BET365_INDEPENDENT',independentModel:{mode:INDEPENDENT_MODE,ready:false,reason,modelKind:lambdas?.modelKind||null,homeMatches:lambdas?.homeMatches||0,awayMatches:lambdas?.awayMatches||0,h2hMatches:lambdas?.h2hMatches||0}},metricsSource:{...(event.metricsSource||{}),mode:INDEPENDENT_MODE,modelProbabilityPct:'independent_model_blocked',expectedValue:'independent_model_blocked',expectedEdge:'independent_model_blocked'}};}
function applyIndependentModel(event={},lambdas={},grid=[],odd=0,marketProbabilityRaw=0,profileOverride=null){
  if(lambdas.homeMatches<5||lambdas.awayMatches<5)return blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',lambdas);
  const profile=profileOverride||settlementProfileFromGrid(event,grid),pointProbability=profile?conditionalWinProbability(profile):null;if(!profile||pointProbability===null)return blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',lambdas);
  const marketProbability=clamp(marketProbabilityRaw/100),disagreement=Math.abs(pointProbability-marketProbability);if(disagreement>MAX_INDEPENDENT_DISAGREEMENT)return blockedIndependent(event,'SPORTING_MARKET_DISAGREEMENT',lambdas);
  const reserve=independentCalibrationReserve(lambdas,marketProbability,pointProbability),conservativeProbability=clamp(pointProbability-reserve),decisiveMass=profile.win+profile.loss,conservativeProfile={win:decisiveMass*conservativeProbability,push:profile.push,loss:decisiveMass*(1-conservativeProbability)},expectedValue=expectedReturn(conservativeProfile,odd),impliedProbability=1/odd,expectedEdge=conservativeProbability-impliedProbability;
  const reasons=filterValueBlockers(event.reasonCodes),blockedReasons=filterValueBlockers(event.blockedReasons),structural=[...new Set([...reasons,...blockedReasons])],positive=expectedValue>=MIN_INDEPENDENT_EV&&expectedEdge>=MIN_INDEPENDENT_EDGE,blocked=structural.length>0||!positive,sampleQuality=clamp(((lambdas.homeMatches+lambdas.awayMatches)/10)*80+Math.min(20,lambdas.h2hMatches*4),0,100),confidence=clamp(sampleQuality-reserve*100-disagreement*20,0,100),dataQuality=clamp((finite(event.dataQuality)||0)*0.35+sampleQuality*0.65,0,100),risk=clamp(Math.max(finite(event.risk)||0,100-confidence+reserve*100+disagreement*20),0,100),fairOdd=conservativeProbability>0?1/conservativeProbability:null;
  const model={mode:INDEPENDENT_MODE,modelKind:lambdas.modelKind||'goals',marketAnchorProbabilityPct:round(marketProbability*100,2),sportingPointProbabilityPct:round(pointProbability*100,2),calibrationReservePct:round(reserve*100,2),conservativeProbabilityPct:round(conservativeProbability*100,2),impliedProbabilityPct:round(impliedProbability*100,2),minimumEvPct:round(MIN_INDEPENDENT_EV*100,2),minimumEdgePct:round(MIN_INDEPENDENT_EDGE*100,2),recentMatches:lambdas.homeMatches+lambdas.awayMatches,h2hMatches:lambdas.h2hMatches,pushProbabilityPct:round(profile.push*100,2),weightedInputs:lambdas.weighted,homeEffectiveSampleSize:round(lambdas.homeEffectiveSampleSize,2),awayEffectiveSampleSize:round(lambdas.awayEffectiveSampleSize,2)};
  if(lambdas.modelKind==='corners'){model.homeExpectedCorners=round(lambdas.homeLambda,3);model.awayExpectedCorners=round(lambdas.awayLambda,3);model.totalExpectedCorners=round(lambdas.homeLambda+lambdas.awayLambda,3);model.homeVenueSplitUsed=lambdas.homeVenueSplitUsed===true;model.awayVenueSplitUsed=lambdas.awayVenueSplitUsed===true;}else{model.homeExpectedGoals=round(lambdas.homeLambda,3);model.awayExpectedGoals=round(lambdas.awayLambda,3);}
  const valueBlockers=!positive?[expectedValue<MIN_INDEPENDENT_EV?'INSUFFICIENT_CONSERVATIVE_EXPECTED_VALUE':null,expectedEdge<MIN_INDEPENDENT_EDGE?'INSUFFICIENT_CONSERVATIVE_EDGE':null].filter(Boolean):[],allBlockers=[...new Set([...structural,...valueBlockers])],unit=lambdas.modelKind==='corners'?'córners':lambdas.modelKind==='first_half_goals'?'goles de 1ª parte':'goles',thesis=`${clean(event.sportingThesis||event.thesis)} Carril Bet365 independiente (${unit}): probabilidad deportiva ${model.sportingPointProbabilityPct}%, reserva de calibración ${model.calibrationReservePct}%, probabilidad conservadora ${model.conservativeProbabilityPct}% para ${clean(event.selection)}.`.trim();
  const probabilitySource=lambdas.modelKind==='corners'?'independent_real_corner_tendency_poisson_conservative_lower_bound':lambdas.modelKind==='first_half_goals'?'independent_real_first_half_goal_form_poisson_conservative_lower_bound':'independent_sporting_poisson_conservative_lower_bound';
  return{...event,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',modelProbabilityPct:model.conservativeProbabilityPct,fairOdd:fairOdd?round(fairOdd,3):null,expectedValue:round(expectedValue*100,2),expectedEdge:round(expectedEdge*100,2),confidence:round(confidence,2),dataQuality:round(dataQuality,2),risk:round(risk,2),radarState:blocked?'BLOCKED':'ANALYZE',ruleStatus:blocked?'BLOCKED':'PASSED',reasonCodes:blocked?allBlockers:[],blockedReasons:blocked?allBlockers:[],sportingThesis:thesis,marketAnalysis:{...(event.marketAnalysis||{}),marketAnchorProbabilityPct:model.marketAnchorProbabilityPct,sportingProbabilityPct:model.sportingPointProbabilityPct,conservativeProbabilityPct:model.conservativeProbabilityPct,calibrationReservePct:model.calibrationReservePct,fairOdd:fairOdd?round(fairOdd,3):null,expectedValuePct:round(expectedValue*100,2),expectedEdgePct:round(expectedEdge*100,2),sportingModel:model,marketDepth:'BET365_ONLY_OR_SHALLOW'},consensusTrace:{...(event.consensusTrace||{}),valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',independentModel:model},metricsSource:{...(event.metricsSource||{}),modelProbabilityPct:probabilitySource,fairOdd:probabilitySource,expectedValue:'settlement_aware_conservative_probability',expectedEdge:'conservative_probability_vs_bet365_break_even',confidence:'sporting_sample_calibration_reserve',dataQuality:'sporting_sample_and_bet365_market_completeness',risk:'single_bookmaker_model_uncertainty',mode:INDEPENDENT_MODE}};
}
// 2026-09-13 (explicit CEO order: "rebusca y crea lo no creado... alcanza el nivel máximo
// posible"): first_half used to be supported ONLY for total_goals, even though
// settlementProfileFromGrid/probabilityFromGrid already handle every one of these families
// generically and deriveFirstHalfLambdas's real score.halftime-derived lambdas don't care which
// family is asking -- the restriction was purely an admission-list gap, not a real modeling
// limit. Widened to every real goal-grid family Bet365 actually quotes first-half markets for.
// Corners/cards/shots variants are deliberately excluded: they'd need real first-half-split
// corner/card/shot tendency data, which isn't ingested today -- not guessed at here.
const FIRST_HALF_GOAL_GRID_FAMILIES=Object.freeze(new Set(['match_winner','double_chance','draw_no_bet','total_goals','team_total_goals','btts','clean_sheet','win_to_nil','first_team_to_score','last_team_to_score','odd_even_goals','asian_handicap','european_handicap']));
function applySportingProbabilityModel(event={}){
  const marketProbabilityRaw=finite(event.modelProbabilityPct),odd=bet365Odd(event),period=clean(event.period||'full_match').toLowerCase(),family=canonicalFamily(event.family||event.market);
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  // 2026-09-05 (CTO P0): "Over 0.5 goles 1a parte" -- first-half priced from dedicated
  // first-half lambdas (deriveFirstHalfLambdas, real score.halftime evidence -- see
  // team-first-half-goal-form.js / PR #1355). Every other period combination is untouched and
  // stays fail-closed exactly as before; the independent lane only, matching how total_corners
  // was rolled out.
  if(period==='first_half'){
    if(!FIRST_HALF_GOAL_GRID_FAMILIES.has(family)||!independentLane(event))return event;
    const firstHalfLambdas=deriveFirstHalfLambdas(event);if(!firstHalfLambdas)return blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:'first_half_goals',homeMatches:0,awayMatches:0,h2hMatches:0});
    const firstHalfGrid=scoreGrid(firstHalfLambdas.homeLambda,firstHalfLambdas.awayLambda),firstHalfProfile=settlementProfileFromGrid(event,firstHalfGrid);if(!firstHalfProfile)return blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',firstHalfLambdas);
    return applyIndependentModel(event,firstHalfLambdas,firstHalfGrid,odd,marketProbabilityRaw,firstHalfProfile);
  }
  if(period!=='full_match')return event;
  if(family==='total_corners'&&independentLane(event)){
    const cornerLambdas=deriveCornerLambdas(event);if(!cornerLambdas)return blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:'corners',homeMatches:0,awayMatches:0,h2hMatches:0});
    const profile=totalCornersProfile(event,cornerLambdas);if(!profile)return blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',cornerLambdas);
    return applyIndependentModel(event,cornerLambdas,[],odd,marketProbabilityRaw,profile);
  }
  const lambdas=deriveLambdas(event);if(!lambdas)return independentLane(event)?blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL'):event;const grid=scoreGrid(lambdas.homeLambda,lambdas.awayLambda);if(independentLane(event))return applyIndependentModel(event,lambdas,grid,odd,marketProbabilityRaw);
  const profile=settlementProfileFromGrid(event,grid),sportingProbability=profile?conditionalWinProbability(profile):null;if(!profile||sportingProbability===null)return event;
  const marketProbability=clamp(marketProbabilityRaw/100),weight=evidenceWeight(event,lambdas,marketProbability,sportingProbability),modelProbability=clamp(marketProbability*(1-weight)+sportingProbability*weight),decisiveMass=profile.win+profile.loss,blendedProfile={win:decisiveMass*modelProbability,push:profile.push,loss:decisiveMass*(1-modelProbability)},impliedProbability=1/odd,expectedValue=expectedReturn(blendedProfile,odd),expectedEdge=modelProbability-impliedProbability;
  const reasons=filterValueBlockers(event.reasonCodes),blockedReasons=filterValueBlockers(event.blockedReasons),positive=expectedValue>0&&expectedEdge>0,structural=[...new Set([...reasons,...blockedReasons])],blocked=!positive||structural.length>0,sampleQuality=clamp(((lambdas.homeMatches+lambdas.awayMatches)/10)*80+Math.min(20,lambdas.h2hMatches*4),0,100),disagreementPct=Math.abs(sportingProbability-marketProbability)*100,confidence=clamp((finite(event.confidence)||0)*0.65+sampleQuality*0.35-disagreementPct*0.35,0,100),dataQuality=clamp((finite(event.dataQuality)||0)*0.75+sampleQuality*0.25,0,100),risk=clamp(Math.max(finite(event.risk)||0,100-confidence+disagreementPct*0.25),0,100);
  const model={mode:HYBRID_MODE,marketProbabilityPct:round(marketProbability*100,2),sportingProbabilityPct:round(sportingProbability*100,2),hybridProbabilityPct:round(modelProbability*100,2),weightPct:round(weight*100,2),homeExpectedGoals:round(lambdas.homeLambda,3),awayExpectedGoals:round(lambdas.awayLambda,3),recentMatches:lambdas.homeMatches+lambdas.awayMatches,h2hMatches:lambdas.h2hMatches,pushProbabilityPct:round(profile.push*100,2),weightedInputs:lambdas.weighted,homeEffectiveSampleSize:round(lambdas.homeEffectiveSampleSize,2),awayEffectiveSampleSize:round(lambdas.awayEffectiveSampleSize,2)};
  const thesis=`${clean(event.sportingThesis||event.thesis)} Modelo deportivo independiente: ${model.homeExpectedGoals}-${model.awayExpectedGoals} goles esperados, probabilidad deportiva ${model.sportingProbabilityPct}% y probabilidad híbrida ${model.hybridProbabilityPct}% para ${clean(event.selection)}.`.trim();
  return{...event,modelProbabilityPct:model.hybridProbabilityPct,fairOdd:modelProbability>0?round(1/modelProbability,3):null,expectedValue:round(expectedValue*100,2),expectedEdge:round(expectedEdge*100,2),confidence:round(confidence,2),dataQuality:round(dataQuality,2),risk:round(risk,2),radarState:blocked?'BLOCKED':'ANALYZE',ruleStatus:blocked?'BLOCKED':'PASSED',reasonCodes:blocked?[...structural,...(!positive?[expectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,expectedEdge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean):[])]:[],blockedReasons:blocked?[...structural,...(!positive?[expectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,expectedEdge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean):[])]:[],sportingThesis:thesis,marketAnalysis:{...(event.marketAnalysis||{}),consensusProbabilityPct:model.marketProbabilityPct,sportingProbabilityPct:model.sportingProbabilityPct,hybridProbabilityPct:model.hybridProbabilityPct,fairOdd:modelProbability>0?round(1/modelProbability,3):null,expectedValuePct:round(expectedValue*100,2),expectedEdgePct:round(expectedEdge*100,2),sportingModel:model},consensusTrace:{...(event.consensusTrace||{}),sportingModel:model},metricsSource:{...(event.metricsSource||{}),modelProbabilityPct:'hybrid_market_and_sporting_poisson',fairOdd:'hybrid_market_and_sporting_poisson',expectedValue:'settlement_aware_hybrid_probability',expectedEdge:'hybrid_probability_vs_bet365_break_even',confidence:'hybrid_market_depth_sporting_sample',dataQuality:'hybrid_market_depth_sporting_sample',risk:'hybrid_market_sporting_disagreement',mode:HYBRID_MODE}};
}

module.exports={HYBRID_MODE,INDEPENDENT_MODE,INDEPENDENT_PENDING_MODE,MAX_GOALS,MAX_CORNERS,MIN_INDEPENDENT_EV,MIN_INDEPENDENT_EDGE,MAX_INDEPENDENT_DISAGREEMENT,MIN_CORNER_SAMPLE,VALUE_ONLY_BLOCKERS,FIRST_HALF_GOAL_GRID_FAMILIES,canonicalFamily,halfLine,scoreGrid,deriveLambdas,cornerMean,deriveCornerLambdas,firstHalfGoalMean,deriveFirstHalfLambdas,probabilityFromGrid,settlementProfileFromGrid,totalCornersProfile,asianHandicapComponents,asianHandicapProfile,europeanHandicapProfile,conditionalWinProbability,expectedReturn,evidenceWeight,independentCalibrationReserve,bet365Odd,independentLane,filterValueBlockers,blockedIndependent,applyIndependentModel,applySportingProbabilityModel};
