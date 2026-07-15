const SAFE = Object.freeze({
  advisoryOnly:true,
  canApprovePick:false,
  canPublish:false,
  canBet:false,
  humanReviewRequired:true
});

function text(value){ return String(value ?? '').trim(); }
function number(value){ const n=Number(value); return Number.isFinite(n)?n:null; }
function ratio(value){ const n=number(value); return n===null?null:Math.max(0,Math.min(1,n)); }
function iso(value){ const ms=Date.parse(value||''); return Number.isFinite(ms)?new Date(ms).toISOString():null; }

const FEATURES = Object.freeze([
  'tempo','pressingIntensity','transitionSpeed','widthUsage','setPieceThreat','cornerPressure',
  'cardRisk','lateGoalTendency','leadProtection','comebackAbility','defensiveLineHeight',
  'shotVolume','shotQuality','possessionControl','counterAttackThreat','fatigueResistance'
]);

export function normalizeTeamDna(input={}){
  const teamId=text(input.teamId);
  const competitionId=text(input.competitionId);
  const season=text(input.season);
  const observedAt=iso(input.observedAt);
  const sampleSize=Math.max(0,Math.floor(number(input.sampleSize)||0));
  const sourceRef=text(input.sourceRef);
  const provider=text(input.provider);
  const blockers=[];
  if(!teamId) blockers.push('TEAM_REQUIRED');
  if(!competitionId) blockers.push('COMPETITION_REQUIRED');
  if(!season) blockers.push('SEASON_REQUIRED');
  if(!observedAt) blockers.push('OBSERVED_AT_REQUIRED');
  if(sampleSize<5) blockers.push('INSUFFICIENT_MATCH_SAMPLE');
  if(!sourceRef) blockers.push('SOURCE_REFERENCE_REQUIRED');
  if(!provider) blockers.push('PROVIDER_REQUIRED');
  const features={};
  for(const feature of FEATURES){
    const value=ratio(input.features?.[feature]);
    if(value===null) blockers.push(`FEATURE_${feature.toUpperCase()}_REQUIRED`);
    else features[feature]=value;
  }
  return { valid:blockers.length===0,teamId,competitionId,season,observedAt,sampleSize,sourceRef,provider,features,blockers };
}

export function compareMatchDna(input={}){
  const home=normalizeTeamDna(input.home);
  const away=normalizeTeamDna(input.away);
  const blockers=[];
  if(!home.valid) blockers.push(...home.blockers.map(item=>`HOME_${item}`));
  if(!away.valid) blockers.push(...away.blockers.map(item=>`AWAY_${item}`));
  if(home.valid&&away.valid&&home.competitionId!==away.competitionId) blockers.push('COMPETITION_MISMATCH');
  if(home.valid&&away.valid&&home.season!==away.season) blockers.push('SEASON_MISMATCH');
  if(blockers.length) return { ok:false,blockers,home,away,safety:SAFE };

  const deltas={};
  for(const feature of FEATURES) deltas[feature]=home.features[feature]-away.features[feature];

  const evidence=[];
  const add=(code,score,detail)=>evidence.push({code,score:Number(score.toFixed(3)),detail});
  add('EXPECTED_TEMPO',(home.features.tempo+away.features.tempo)/2,'Combined match tempo');
  add('PRESSING_COLLISION',(home.features.pressingIntensity+away.features.pressingIntensity)/2,'Combined pressing load');
  add('TRANSITION_VOLATILITY',(home.features.transitionSpeed+away.features.transitionSpeed+home.features.counterAttackThreat+away.features.counterAttackThreat)/4,'Transition and counter-attack volatility');
  add('CORNER_ENVIRONMENT',(home.features.cornerPressure+away.features.cornerPressure+home.features.widthUsage+away.features.widthUsage)/4,'Wide attacks and corner pressure');
  add('CARD_ENVIRONMENT',(home.features.cardRisk+away.features.cardRisk+home.features.pressingIntensity+away.features.pressingIntensity)/4,'Discipline and pressing risk');
  add('LATE_GOAL_ENVIRONMENT',(home.features.lateGoalTendency+away.features.lateGoalTendency+(1-home.features.fatigueResistance)+(1-away.features.fatigueResistance))/4,'Late scoring and fatigue profile');
  add('GOAL_ENVIRONMENT',(home.features.shotVolume+away.features.shotVolume+home.features.shotQuality+away.features.shotQuality+home.features.transitionSpeed+away.features.transitionSpeed)/6,'Shot production and transition profile');

  evidence.sort((a,b)=>b.score-a.score);
  return {
    ok:true,
    homeTeamId:home.teamId,
    awayTeamId:away.teamId,
    competitionId:home.competitionId,
    season:home.season,
    deltas,
    evidence,
    strongestSignals:evidence.slice(0,3),
    independence:{ tacticalEvidenceCannotApprove:true,requiresCertifiedSportingEvidence:true },
    safety:SAFE
  };
}

export default { normalizeTeamDna,compareMatchDna };
