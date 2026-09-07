const base=require('./sporting-probability-model-base.js');

const MAX_CARDS=40;
const MIN_CARD_SAMPLE=5;
function clean(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function factorial(value){let result=1;for(let i=2;i<=value;i++)result*=i;return result;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}
function cardContext(event={},side){return event?.sportingAnalysis?.[`${side}StatisticalTendency`]||event?.sportingContext?.[`${side}StatisticalTendency`]||null;}
function cardMean(context={},venue){
  if(context?.available!==true)return null;
  const cards=context?.cards?.total||{};
  const overallMatches=finite(cards.matches)||0,overall=finite(cards.perMatch),venueMatches=finite(cards?.[venue]?.matches)||0,venueMean=finite(cards?.[venue]?.perMatch);
  if(overallMatches<MIN_CARD_SAMPLE||overall===null)return null;
  if(venueMatches>=MIN_CARD_SAMPLE&&venueMean!==null)return{mean:venueMean,matches:venueMatches,usedVenueSplit:true,overallMatches};
  return{mean:overall,matches:overallMatches,usedVenueSplit:false,overallMatches};
}
function deriveCardLambdas(event={}){
  const home=cardMean(cardContext(event,'home'),'home'),away=cardMean(cardContext(event,'away'),'away');
  if(!home||!away||home.mean<0||away.mean<0||home.mean>15||away.mean>15)return null;
  return{homeLambda:home.mean,awayLambda:away.mean,homeMatches:home.matches,awayMatches:away.matches,h2hMatches:0,homeEffectiveSampleSize:home.matches,awayEffectiveSampleSize:away.matches,weighted:false,modelKind:'cards',homeOverallMatches:home.overallMatches,awayOverallMatches:away.overallMatches,homeVenueSplitUsed:home.usedVenueSplit,awayVenueSplitUsed:away.usedVenueSplit};
}
function totalCardsProfile(event={},lambdas={}){
  const line=base.halfLine(event.line),selection=clean(event.selection).toLowerCase(),home=finite(lambdas.homeLambda),away=finite(lambdas.awayLambda),lambda=home!==null&&away!==null?home+away:null;
  if(line===null||lambda===null||lambda<0||(selection!=='over'&&selection!=='under'))return null;
  let under=0,totalMass=0;for(let count=0;count<=MAX_CARDS;count++){const p=poisson(lambda,count);totalMass+=p;if(count<line)under+=p;}
  if(totalMass<=0)return null;under/=totalMass;const over=1-under,win=selection==='over'?over:under;return{win,push:0,loss:1-win};
}
function decorateCardsResult(result={},lambdas={}){
  const model=result?.consensusTrace?.independentModel||result?.marketAnalysis?.sportingModel;
  if(!model||model.ready===false)return result;
  const cardModel={...model,modelKind:'cards',homeExpectedCards:round(lambdas.homeLambda,3),awayExpectedCards:round(lambdas.awayLambda,3),totalExpectedCards:round(lambdas.homeLambda+lambdas.awayLambda,3),homeVenueSplitUsed:lambdas.homeVenueSplitUsed===true,awayVenueSplitUsed:lambdas.awayVenueSplitUsed===true};
  delete cardModel.homeExpectedGoals;delete cardModel.awayExpectedGoals;delete cardModel.homeExpectedCorners;delete cardModel.awayExpectedCorners;delete cardModel.totalExpectedCorners;
  const thesis=`${clean(result.sportingThesis||result.thesis).replace(/Carril Bet365 independiente \(goles\):[^.]*\.?/g,'').trim()} Carril Bet365 independiente (tarjetas): probabilidad deportiva ${cardModel.sportingPointProbabilityPct}%, reserva de calibración ${cardModel.calibrationReservePct}%, probabilidad conservadora ${cardModel.conservativeProbabilityPct}% para ${clean(result.selection)}.`.trim();
  return{...result,sportingThesis:thesis,marketAnalysis:{...(result.marketAnalysis||{}),sportingModel:cardModel},consensusTrace:{...(result.consensusTrace||{}),independentModel:cardModel},metricsSource:{...(result.metricsSource||{}),modelProbabilityPct:'independent_real_card_tendency_poisson_conservative_lower_bound',fairOdd:'independent_real_card_tendency_poisson_conservative_lower_bound'}};
}
function applyTotalCardsIndependentModel(event={}){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct);
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const lambdas=deriveCardLambdas(event);if(!lambdas)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:'cards',homeMatches:0,awayMatches:0,h2hMatches:0});
  const profile=totalCardsProfile(event,lambdas);if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',lambdas);
  return decorateCardsResult(base.applyIndependentModel(event,lambdas,[],odd,marketProbabilityRaw,profile),lambdas);
}
function applySportingProbabilityModel(event={}){
  const family=base.canonicalFamily(event.family||event.market),period=clean(event.period||'full_match').toLowerCase();
  if(family==='total_cards'&&period==='full_match'&&base.independentLane(event))return applyTotalCardsIndependentModel(event);
  return base.applySportingProbabilityModel(event);
}

module.exports={...base,MAX_CARDS,MIN_CARD_SAMPLE,cardContext,cardMean,deriveCardLambdas,totalCardsProfile,applyTotalCardsIndependentModel,applySportingProbabilityModel};
