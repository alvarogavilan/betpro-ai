const SAFE = Object.freeze({
  advisoryOnly:true,
  canApprovePick:false,
  canPublish:false,
  canBet:false,
  humanReviewRequired:true
});

function text(value){ return String(value ?? '').trim(); }
function number(value){ const n=Number(value); return Number.isFinite(n)?n:null; }
function ratio(value){ const n=number(value); return n===null?null:Math.max(-1,Math.min(1,n)); }
function list(value){ return [...new Set((Array.isArray(value)?value:[]).map(text).filter(Boolean))]; }
function iso(value){ const ms=Date.parse(value||''); return Number.isFinite(ms)?new Date(ms).toISOString():null; }

export function normalizeTipsterProfile(input={}){
  const id=text(input.id);
  const displayName=text(input.displayName);
  const sourceUrl=text(input.sourceUrl);
  const verifiedAt=iso(input.verifiedAt);
  const sampleSize=Math.max(0,Math.floor(number(input.sampleSize)||0));
  const blockers=[];
  if(!id) blockers.push('TIPSTER_ID_REQUIRED');
  if(!displayName) blockers.push('TIPSTER_NAME_REQUIRED');
  if(!sourceUrl) blockers.push('SOURCE_URL_REQUIRED');
  if(!verifiedAt) blockers.push('VERIFIED_TIMESTAMP_REQUIRED');
  if(sampleSize<50) blockers.push('INSUFFICIENT_SAMPLE_SIZE');
  const roi=ratio(input.roi);
  const yieldRate=ratio(input.yieldRate);
  const clv=ratio(input.clv);
  const transparency=ratio(input.transparency);
  const trackRecordIntegrity=ratio(input.trackRecordIntegrity);
  if([roi,yieldRate,clv,transparency,trackRecordIntegrity].some(v=>v===null)) blockers.push('PERFORMANCE_METRICS_REQUIRED');
  return {
    valid:blockers.length===0,
    id,displayName,sourceUrl,verifiedAt,sampleSize,
    roi,yieldRate,clv,transparency,trackRecordIntegrity,
    leagues:list(input.leagues),markets:list(input.markets),
    languages:list(input.languages),platforms:list(input.platforms),
    blockers
  };
}

export function scoreTipsterProfile(input={}){
  const profile=normalizeTipsterProfile(input);
  if(!profile.valid) return { eligible:false,score:0,profile,blockers:profile.blockers,safety:SAFE };
  const sampleConfidence=Math.min(1,Math.log10(profile.sampleSize)/3);
  const positive=(value)=>Math.max(0,value||0);
  const score=Math.round(100*(
    0.24*positive(profile.clv)+
    0.18*positive(profile.roi)+
    0.14*positive(profile.yieldRate)+
    0.18*positive(profile.transparency)+
    0.16*positive(profile.trackRecordIntegrity)+
    0.10*sampleConfidence
  ));
  const blockers=[];
  if(profile.transparency<0.6) blockers.push('LOW_TRANSPARENCY');
  if(profile.trackRecordIntegrity<0.7) blockers.push('LOW_TRACK_RECORD_INTEGRITY');
  if(profile.clv<0) blockers.push('NEGATIVE_CLV');
  return { eligible:blockers.length===0,score:Math.max(0,Math.min(100,score)),profile,blockers,safety:SAFE };
}

export function buildTipsterConsensus(input={}){
  const fixtureId=text(input.fixtureId);
  const market=text(input.market);
  const selection=text(input.selection);
  const observations=Array.isArray(input.observations)?input.observations:[];
  const accepted=[];
  const rejected=[];
  for(const observation of observations){
    const scored=scoreTipsterProfile(observation.tipster||{});
    const observedAt=iso(observation.observedAt);
    const stance=text(observation.stance).toUpperCase();
    if(!scored.eligible||!observedAt||!['SUPPORT','OPPOSE','NEUTRAL'].includes(stance)){
      rejected.push({tipsterId:scored.profile.id||null,reasons:[...scored.blockers,...(!observedAt?['OBSERVATION_TIMESTAMP_REQUIRED']:[]),...(!['SUPPORT','OPPOSE','NEUTRAL'].includes(stance)?['INVALID_STANCE']:[])]});
      continue;
    }
    accepted.push({tipsterId:scored.profile.id,score:scored.score,stance,observedAt,reasoning:text(observation.reasoning),sourceUrl:scored.profile.sourceUrl});
  }
  const weighted=accepted.reduce((acc,item)=>{
    const weight=Math.max(1,item.score);
    acc.total+=weight;
    if(item.stance==='SUPPORT') acc.support+=weight;
    if(item.stance==='OPPOSE') acc.oppose+=weight;
    if(item.stance==='NEUTRAL') acc.neutral+=weight;
    return acc;
  },{total:0,support:0,oppose:0,neutral:0});
  const supportRatio=weighted.total?weighted.support/weighted.total:0;
  const opposeRatio=weighted.total?weighted.oppose/weighted.total:0;
  const verdict=supportRatio>=0.67?'EXTERNAL_CONSENSUS_SUPPORT':opposeRatio>=0.67?'EXTERNAL_CONSENSUS_OPPOSE':'EXTERNAL_CONSENSUS_MIXED';
  const blockers=[];
  if(!fixtureId) blockers.push('FIXTURE_REQUIRED');
  if(!market) blockers.push('MARKET_REQUIRED');
  if(!selection) blockers.push('SELECTION_REQUIRED');
  if(accepted.length<3) blockers.push('INSUFFICIENT_ELITE_OBSERVATIONS');
  return {
    ok:blockers.length===0,
    fixtureId,market,selection,verdict,
    supportRatio,opposeRatio,
    accepted,rejected,blockers,
    independence:{ externalConsensusCannotApprove:true, disagreementRequiresExplanation:true },
    safety:SAFE
  };
}

export default { normalizeTipsterProfile,scoreTipsterProfile,buildTipsterConsensus };
