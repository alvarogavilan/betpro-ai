const base=require('./sporting-probability-model-v2.js');

const MAX_SHOTS=60;
const MIN_SHOT_SAMPLE=5;
const SHOT_STAT_KEYS={total_shots:'total',shots_on_target:'onTarget'};
function clean(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function factorial(value){let result=1;for(let i=2;i<=value;i++)result*=i;return result;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}
function shotContext(event={},side){return event?.sportingAnalysis?.[`${side}StatisticalTendency`]||event?.sportingContext?.[`${side}StatisticalTendency`]||null;}
function shotMean(context={},statKey,venue){
  if(context?.available!==true)return null;
  const shots=context?.shots?.[statKey]||{};
  const overallMatches=finite(shots.matches)||0,overall=finite(shots.perMatch),venueMatches=finite(shots?.[venue]?.matches)||0,venueMean=finite(shots?.[venue]?.perMatch);
  if(overallMatches<MIN_SHOT_SAMPLE||overall===null)return null;
  if(venueMatches>=MIN_SHOT_SAMPLE&&venueMean!==null)return{mean:venueMean,matches:venueMatches,usedVenueSplit:true,overallMatches};
  return{mean:overall,matches:overallMatches,usedVenueSplit:false,overallMatches};
}
function deriveShotLambdas(event={},statKey){
  const home=shotMean(shotContext(event,'home'),statKey,'home'),away=shotMean(shotContext(event,'away'),statKey,'away');
  if(!home||!away||home.mean<0||away.mean<0||home.mean>MAX_SHOTS||away.mean>MAX_SHOTS)return null;
  return{homeLambda:home.mean,awayLambda:away.mean,homeMatches:home.matches,awayMatches:away.matches,h2hMatches:0,homeEffectiveSampleSize:home.matches,awayEffectiveSampleSize:away.matches,weighted:false,modelKind:`shots_${statKey}`,homeOverallMatches:home.overallMatches,awayOverallMatches:away.overallMatches,homeVenueSplitUsed:home.usedVenueSplit,awayVenueSplitUsed:away.usedVenueSplit};
}
function totalShotsProfile(event={},lambdas={}){
  const line=base.halfLine(event.line),selection=clean(event.selection).toLowerCase(),home=finite(lambdas.homeLambda),away=finite(lambdas.awayLambda),lambda=home!==null&&away!==null?home+away:null;
  if(line===null||lambda===null||lambda<0||(selection!=='over'&&selection!=='under'))return null;
  let under=0,totalMass=0;for(let count=0;count<=MAX_SHOTS;count++){const p=poisson(lambda,count);totalMass+=p;if(count<line)under+=p;}
  if(totalMass<=0)return null;under/=totalMass;const over=1-under,win=selection==='over'?over:under;return{win,push:0,loss:1-win};
}
function decorateShotsResult(result={},lambdas={},statKey){
  const model=result?.consensusTrace?.independentModel||result?.marketAnalysis?.sportingModel;
  if(!model||model.ready===false)return result;
  const label=statKey==='onTarget'?'shotsOnTarget':'shots';
  const shotsModel={...model,modelKind:`shots_${statKey}`,[`home${label[0].toUpperCase()}${label.slice(1)}Expected`]:round(lambdas.homeLambda,3),[`away${label[0].toUpperCase()}${label.slice(1)}Expected`]:round(lambdas.awayLambda,3),[`total${label[0].toUpperCase()}${label.slice(1)}Expected`]:round(lambdas.homeLambda+lambdas.awayLambda,3),homeVenueSplitUsed:lambdas.homeVenueSplitUsed===true,awayVenueSplitUsed:lambdas.awayVenueSplitUsed===true};
  delete shotsModel.homeExpectedGoals;delete shotsModel.awayExpectedGoals;delete shotsModel.homeExpectedCorners;delete shotsModel.awayExpectedCorners;delete shotsModel.totalExpectedCorners;delete shotsModel.homeExpectedCards;delete shotsModel.awayExpectedCards;delete shotsModel.totalExpectedCards;
  const marketLabel=statKey==='onTarget'?'tiros a puerta':'remates';
  const thesis=`${clean(result.sportingThesis||result.thesis).replace(/Carril Bet365 independiente \((goles|tarjetas)\):[^.]*\.?/g,'').trim()} Carril Bet365 independiente (${marketLabel}): probabilidad deportiva ${shotsModel.sportingPointProbabilityPct}%, reserva de calibración ${shotsModel.calibrationReservePct}%, probabilidad conservadora ${shotsModel.conservativeProbabilityPct}% para ${clean(result.selection)}.`.trim();
  return{...result,sportingThesis:thesis,marketAnalysis:{...(result.marketAnalysis||{}),sportingModel:shotsModel},consensusTrace:{...(result.consensusTrace||{}),independentModel:shotsModel},metricsSource:{...(result.metricsSource||{}),modelProbabilityPct:'independent_real_shot_tendency_poisson_conservative_lower_bound',fairOdd:'independent_real_shot_tendency_poisson_conservative_lower_bound'}};
}
function applyTotalShotsIndependentModel(event={},statKey){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct);
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const lambdas=deriveShotLambdas(event,statKey);if(!lambdas)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:`shots_${statKey}`,homeMatches:0,awayMatches:0,h2hMatches:0});
  const profile=totalShotsProfile(event,lambdas);if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',lambdas);
  return decorateShotsResult(base.applyIndependentModel(event,lambdas,[],odd,marketProbabilityRaw,profile),lambdas,statKey);
}
function applySportingProbabilityModel(event={}){
  const family=base.canonicalFamily(event.family||event.market),period=clean(event.period||'full_match').toLowerCase(),statKey=SHOT_STAT_KEYS[family];
  if(statKey&&period==='full_match'&&base.independentLane(event))return applyTotalShotsIndependentModel(event,statKey);
  return base.applySportingProbabilityModel(event);
}

module.exports={...base,MAX_SHOTS,MIN_SHOT_SAMPLE,shotContext,shotMean,deriveShotLambdas,totalShotsProfile,applyTotalShotsIndependentModel,applySportingProbabilityModel};
