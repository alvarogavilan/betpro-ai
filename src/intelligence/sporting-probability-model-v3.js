const base=require('./sporting-probability-model-v2.js');

// P0 CTO directive (PR #1439 rework): total_shots/shots_on_target/team_shots/team_shots_on_target
// must never become a real, promotable pick until this model has been shown -- with genuine
// as-of-time holdout evidence, never fabricated -- to be reasonably calibrated (Brier score, log
// loss, calibration bins, hit-rate by line, simulated ROI at real historical Bet365 prices). Zero
// settled shots-market history exists yet (these families were never auto-eligible before this
// PR), so there is nothing to calibrate against today. Rather than silently letting an unproven
// model produce real picks, every shots-family result stays structurally BLOCKED (never
// radarState:'ANALYZE') while SHOTS_MODEL_STATE!=='CALIBRATED' -- the real probability/EV IS still
// computed and attached (marketAnalysis/consensusTrace) so the shadow-pick ledger can accumulate
// real model-vs-outcome pairs for src/intelligence/shots-model-calibration.js to evaluate later.
// Promotion to CALIBRATED is a deliberate source change (a future PR reviewing real calibration
// output), never a runtime toggle -- consistent with "never lower a safety threshold without an
// explicit owner instruction."
const SHOTS_MODEL_STATE='SHADOW_ONLY';
const SHOTS_MODEL_CALIBRATION_PENDING_REASON='SHOTS_MODEL_CALIBRATION_PENDING';

const MAX_SHOTS=60;
const MIN_SHOT_SAMPLE=5;
// Family key ('total_shots'|'shots_on_target') -> which real stat-tendency fields to blend.
const SHOT_STAT_KEY_PAIRS={total_shots:{for:'total',against:'totalAgainst'},shots_on_target:{for:'onTarget',against:'onTargetAgainst'}};
// Team-scoped family key -> the underlying (non-team) family whose stat pair applies.
const TEAM_SHOT_FAMILIES={team_shots:'total_shots',team_shots_on_target:'shots_on_target'};
function clean(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function factorial(value){let result=1;for(let i=2;i<=value;i++)result*=i;return result;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}
function shotContext(event={},side){return event?.sportingAnalysis?.[`${side}StatisticalTendency`]||event?.sportingContext?.[`${side}StatisticalTendency`]||null;}
// Real per-team, per-venue mean for one shot stat field ('total'|'onTarget'|'totalAgainst'|
// 'onTargetAgainst'). Falls back from the venue-specific split to the team's overall mean when the
// venue split itself lacks MIN_SHOT_SAMPLE real matches (same discipline as the cards model), but
// NEVER fabricates a value when even the overall sample is too small.
function shotMean(context={},statField,venue){
  if(context?.available!==true)return null;
  const shots=context?.shots?.[statField]||{};
  const overallMatches=finite(shots.matches)||0,overall=finite(shots.perMatch),venueMatches=finite(shots?.[venue]?.matches)||0,venueMean=finite(shots?.[venue]?.perMatch);
  if(overallMatches<MIN_SHOT_SAMPLE||overall===null)return null;
  if(venueMatches>=MIN_SHOT_SAMPLE&&venueMean!==null)return{mean:venueMean,matches:venueMatches,usedVenueSplit:true,overallMatches};
  return{mean:overall,matches:overallMatches,usedVenueSplit:false,overallMatches};
}
function blendComponent(a,b){if(!a||!b)return null;return{mean:(a.mean+b.mean)/2,matches:Math.min(a.matches,b.matches),components:{for:a,against:b}};}
// Opponent-adjusted expected shots: a team's expected shot output depends on both its own
// attacking tendency AND the specific opponent's tendency to CONCEDE shots -- pricing purely off
// "home shots-for + away shots-for" ignores the opponent's defensive record and systematically
// misprices a team facing an unusually shot-suppressing or shot-permissive opponent. This blends
// both real signals with a simple, transparent, unweighted average -- deliberately NOT hand-tuned
// -- as the honest starting point; finding a better-justified weighting is exactly what
// shots-model-calibration.js's holdout evaluation is for, and this must not be promoted past
// SHADOW_ONLY until that evaluation exists. Fails closed (returns null) unless ALL FOUR real
// components (home-for-at-home, away-against-away, away-for-away, home-against-home)
// independently clear MIN_SHOT_SAMPLE.
function deriveShotLambdas(event={},family){
  const pair=SHOT_STAT_KEY_PAIRS[family];if(!pair)return null;
  const homeCtx=shotContext(event,'home'),awayCtx=shotContext(event,'away');
  const homeForAtHome=shotMean(homeCtx,pair.for,'home'),awayAgainstAway=shotMean(awayCtx,pair.against,'away');
  const awayForAway=shotMean(awayCtx,pair.for,'away'),homeAgainstHome=shotMean(homeCtx,pair.against,'home');
  const home=blendComponent(homeForAtHome,awayAgainstAway),away=blendComponent(awayForAway,homeAgainstHome);
  if(!home||!away||home.mean<0||away.mean<0||home.mean>MAX_SHOTS||away.mean>MAX_SHOTS)return null;
  return{homeLambda:home.mean,awayLambda:away.mean,homeMatches:home.matches,awayMatches:away.matches,h2hMatches:0,homeEffectiveSampleSize:home.matches,awayEffectiveSampleSize:away.matches,weighted:false,modelKind:family,opponentAdjusted:true,homeComponents:home.components,awayComponents:away.components};
}
// Single-team variant for team_shots/team_shots_on_target: only the NAMED team's opponent-
// adjusted lambda is priced (not home+away combined). event.team must exactly match homeTeam or
// awayTeam (case-insensitive, trimmed) -- never guessed/fuzzy-matched, to avoid mispricing the
// wrong side.
function deriveTeamShotLambda(event={},family){
  const lambdas=deriveShotLambdas(event,family);if(!lambdas)return null;
  const team=clean(event.team).toLowerCase(),home=clean(event.homeTeam).toLowerCase(),away=clean(event.awayTeam).toLowerCase();
  if(!team||(team!==home&&team!==away))return null;
  const side=team===home?'home':'away';
  return{lambda:lambdas[`${side}Lambda`],matches:lambdas[`${side}Matches`],homeMatches:lambdas.homeMatches,awayMatches:lambdas.awayMatches,h2hMatches:0,homeEffectiveSampleSize:lambdas.homeEffectiveSampleSize,awayEffectiveSampleSize:lambdas.awayEffectiveSampleSize,weighted:false,modelKind:`team_${family}`,side,opponentAdjusted:true};
}
function poissonOverUnderProfile(lambda,line,selection){
  let under=0,totalMass=0;for(let count=0;count<=MAX_SHOTS;count++){const p=poisson(lambda,count);totalMass+=p;if(count<line)under+=p;}
  if(totalMass<=0)return null;under/=totalMass;const over=1-under,win=selection==='over'?over:under;return{win,push:0,loss:1-win};
}
function totalShotsProfile(event={},lambdas={}){
  const line=base.halfLine(event.line),selection=clean(event.selection).toLowerCase(),home=finite(lambdas.homeLambda),away=finite(lambdas.awayLambda),lambda=home!==null&&away!==null?home+away:null;
  if(line===null||lambda===null||lambda<0||(selection!=='over'&&selection!=='under'))return null;
  return poissonOverUnderProfile(lambda,line,selection);
}
function teamShotsProfile(event={},teamLambda={}){
  const line=base.halfLine(event.line),selection=clean(event.selection).toLowerCase(),lambda=finite(teamLambda.lambda);
  if(line===null||lambda===null||lambda<0||(selection!=='over'&&selection!=='under'))return null;
  return poissonOverUnderProfile(lambda,line,selection);
}
function shadowOnly(result={}){
  if(SHOTS_MODEL_STATE==='CALIBRATED')return result;
  if(result?.radarState!=='ANALYZE')return result;
  const reasons=[...new Set([...(result.reasonCodes||[]),SHOTS_MODEL_CALIBRATION_PENDING_REASON])];
  return{...result,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:reasons,blockedReasons:reasons,shadowOnly:true,shadowModelState:SHOTS_MODEL_STATE};
}
function decorateShotsResult(result={},lambdas={},labelEs){
  const model=result?.consensusTrace?.independentModel||result?.marketAnalysis?.sportingModel;
  if(!model||model.ready===false)return result;
  const shotsModel={...model,modelKind:lambdas.modelKind,homeExpectedShots:round(lambdas.homeLambda,3),awayExpectedShots:round(lambdas.awayLambda,3),totalExpectedShots:round(lambdas.homeLambda+lambdas.awayLambda,3),opponentAdjusted:true};
  delete shotsModel.homeExpectedGoals;delete shotsModel.awayExpectedGoals;delete shotsModel.homeExpectedCorners;delete shotsModel.awayExpectedCorners;delete shotsModel.totalExpectedCorners;delete shotsModel.homeExpectedCards;delete shotsModel.awayExpectedCards;delete shotsModel.totalExpectedCards;
  const thesis=`${clean(result.sportingThesis||result.thesis).replace(/Carril Bet365 independiente \((goles|tarjetas|remates|tiros a puerta)[^)]*\):[^.]*\.?/g,'').trim()} Carril Bet365 independiente (${labelEs}, ajustado por oposición, SHADOW_ONLY hasta calibrar): probabilidad deportiva ${shotsModel.sportingPointProbabilityPct}%, reserva de calibración ${shotsModel.calibrationReservePct}%, probabilidad conservadora ${shotsModel.conservativeProbabilityPct}% para ${clean(result.selection)}.`.trim();
  return{...result,sportingThesis:thesis,marketAnalysis:{...(result.marketAnalysis||{}),sportingModel:shotsModel},consensusTrace:{...(result.consensusTrace||{}),independentModel:shotsModel},metricsSource:{...(result.metricsSource||{}),modelProbabilityPct:'independent_real_opponent_adjusted_shot_tendency_poisson_conservative_lower_bound',fairOdd:'independent_real_opponent_adjusted_shot_tendency_poisson_conservative_lower_bound'}};
}
function applyTotalShotsIndependentModel(event={},family){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct),labelEs=family==='shots_on_target'?'tiros a puerta':'remates';
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const lambdas=deriveShotLambdas(event,family);if(!lambdas)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:family,homeMatches:0,awayMatches:0,h2hMatches:0});
  const profile=totalShotsProfile(event,lambdas);if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',lambdas);
  const result=decorateShotsResult(base.applyIndependentModel(event,lambdas,[],odd,marketProbabilityRaw,profile),lambdas,labelEs);
  return shadowOnly(result);
}
function applyTeamShotsIndependentModel(event={},family){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct),labelEs=family==='shots_on_target'?'tiros a puerta del equipo':'remates del equipo';
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const teamLambda=deriveTeamShotLambda(event,family);if(!teamLambda)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:`team_${family}`,homeMatches:0,awayMatches:0,h2hMatches:0});
  const profile=teamShotsProfile(event,teamLambda);if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',teamLambda);
  const lambdasForDecoration={homeLambda:teamLambda.side==='home'?teamLambda.lambda:0,awayLambda:teamLambda.side==='away'?teamLambda.lambda:0,homeMatches:teamLambda.homeMatches,awayMatches:teamLambda.awayMatches,h2hMatches:0,homeEffectiveSampleSize:teamLambda.homeEffectiveSampleSize,awayEffectiveSampleSize:teamLambda.awayEffectiveSampleSize,weighted:false,modelKind:teamLambda.modelKind};
  const result=decorateShotsResult(base.applyIndependentModel(event,lambdasForDecoration,[],odd,marketProbabilityRaw,profile),lambdasForDecoration,labelEs);
  return shadowOnly(result);
}
function applySportingProbabilityModel(event={}){
  const family=base.canonicalFamily(event.family||event.market),period=clean(event.period||'full_match').toLowerCase();
  if(period!=='full_match'||!base.independentLane(event))return base.applySportingProbabilityModel(event);
  if(SHOT_STAT_KEY_PAIRS[family])return applyTotalShotsIndependentModel(event,family);
  if(TEAM_SHOT_FAMILIES[family])return applyTeamShotsIndependentModel(event,TEAM_SHOT_FAMILIES[family]);
  return base.applySportingProbabilityModel(event);
}

module.exports={...base,SHOTS_MODEL_STATE,SHOTS_MODEL_CALIBRATION_PENDING_REASON,MAX_SHOTS,MIN_SHOT_SAMPLE,shotContext,shotMean,deriveShotLambdas,deriveTeamShotLambda,totalShotsProfile,teamShotsProfile,applyTotalShotsIndependentModel,applyTeamShotsIndependentModel,applySportingProbabilityModel};
