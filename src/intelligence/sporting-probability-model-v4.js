const base=require('./sporting-probability-model-v3.js');

const MAX_COUNT=60;
function clean(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function factorial(value){let result=1;for(let i=2;i<=value;i++)result*=i;return result;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}
function resolveTeamSide(event={}){
  const raw=clean(event.team).toLowerCase(),home=clean(event.homeTeam).toLowerCase(),away=clean(event.awayTeam).toLowerCase();
  if(raw==='home'||raw==='local'||(home&&raw===home))return'home';
  if(raw==='away'||raw==='visitor'||raw==='visitante'||(away&&raw===away))return'away';
  return null;
}
function overUnderProfile(lambda,line,selection){
  const x=base.halfLine(line),pick=clean(selection).toLowerCase(),l=finite(lambda);if(x===null||l===null||l<0||(pick!=='over'&&pick!=='under'))return null;
  let under=0,mass=0;for(let count=0;count<=MAX_COUNT;count++){const p=poisson(l,count);mass+=p;if(count<x)under+=p;}if(mass<=0)return null;under/=mass;const over=1-under,win=pick==='over'?over:under;return{win,push:0,loss:1-win};
}
function teamLambdaFromPair(event={},lambdas={},modelKind='team_stat'){
  const side=resolveTeamSide(event);if(!side)return null;const lambda=finite(lambdas?.[`${side}Lambda`]);if(lambda===null)return null;
  return{side,lambda,modelKind,matches:Number(lambdas?.[`${side}Matches`]||0),homeMatches:Number(lambdas?.homeMatches||0),awayMatches:Number(lambdas?.awayMatches||0),homeEffectiveSampleSize:Number(lambdas?.homeEffectiveSampleSize||lambdas?.homeMatches||0),awayEffectiveSampleSize:Number(lambdas?.awayEffectiveSampleSize||lambdas?.awayMatches||0)};
}
function decorateTeamStat(result={},teamLambda={},label='equipo'){
  const model=result?.consensusTrace?.independentModel||result?.marketAnalysis?.sportingModel;if(!model||model.ready===false)return result;
  const enriched={...model,modelKind:teamLambda.modelKind,teamSide:teamLambda.side,teamExpectedCount:round(teamLambda.lambda,3),teamIdentityExact:true};
  return{...result,marketAnalysis:{...(result.marketAnalysis||{}),sportingModel:enriched},consensusTrace:{...(result.consensusTrace||{}),independentModel:enriched},sportingThesis:`${clean(result.sportingThesis||result.thesis)} Mercado de ${label} del ${teamLambda.side==='home'?'local':'visitante'}: media deportiva real ${round(teamLambda.lambda,2)}; identidad de equipo exacta.`.trim(),metricsSource:{...(result.metricsSource||{}),modelProbabilityPct:`independent_real_${teamLambda.modelKind}_poisson_conservative_lower_bound`,fairOdd:`independent_real_${teamLambda.modelKind}_poisson_conservative_lower_bound`}};
}
function applyTeamCountModel(event={},kind){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct);if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const pair=kind==='team_corners'?base.deriveCornerLambdas(event):base.deriveCardLambdas(event);if(!pair)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:kind,homeMatches:0,awayMatches:0,h2hMatches:0});
  const teamLambda=teamLambdaFromPair(event,pair,kind);if(!teamLambda)return base.blockedIndependent(event,'INDEPENDENT_TEAM_IDENTITY_UNRESOLVED',pair);
  const profile=overUnderProfile(teamLambda.lambda,event.line,event.selection);if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',pair);
  return decorateTeamStat(base.applyIndependentModel(event,pair,[],odd,marketProbabilityRaw,profile),teamLambda,kind==='team_corners'?'córners':'tarjetas');
}
function applyTeamShotsExactSide(event={},family){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct);if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const underlying=family==='team_shots_on_target'?'shots_on_target':'total_shots',pair=base.deriveShotLambdas(event,underlying);if(!pair)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:family,homeMatches:0,awayMatches:0,h2hMatches:0});
  const teamLambda=teamLambdaFromPair(event,pair,family);if(!teamLambda)return base.blockedIndependent(event,'INDEPENDENT_TEAM_IDENTITY_UNRESOLVED',pair);
  const profile=overUnderProfile(teamLambda.lambda,event.line,event.selection);if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',pair);
  const result=decorateTeamStat(base.applyIndependentModel(event,pair,[],odd,marketProbabilityRaw,profile),teamLambda,family==='team_shots_on_target'?'tiros a puerta':'remates');
  if(base.SHOTS_MODEL_STATE==='CALIBRATED')return result;
  if(result?.radarState!=='ANALYZE')return result;
  const reasons=[...new Set([...(result.reasonCodes||[]),base.SHOTS_MODEL_CALIBRATION_PENDING_REASON])];return{...result,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:reasons,blockedReasons:reasons,shadowOnly:true,shadowModelState:base.SHOTS_MODEL_STATE};
}
function applySportingProbabilityModel(event={}){
  const family=base.canonicalFamily(event.family||event.market),period=clean(event.period||'full_match').toLowerCase();
  if(period==='full_match'&&base.independentLane(event)){
    if(family==='team_corners'||family==='team_cards')return applyTeamCountModel(event,family);
    if(family==='team_shots'||family==='team_shots_on_target')return applyTeamShotsExactSide(event,family);
  }
  return base.applySportingProbabilityModel(event);
}
module.exports={...base,MAX_COUNT,resolveTeamSide,overUnderProfile,teamLambdaFromPair,applyTeamCountModel,applyTeamShotsExactSide,applySportingProbabilityModel};