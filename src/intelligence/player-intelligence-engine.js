const SAFE=Object.freeze({advisoryOnly:true,canApprovePick:false,canPublish:false,canBet:false,humanReviewRequired:true});
function text(v){return String(v??'').trim();}
function num(v){const n=Number(v);return Number.isFinite(n)?n:null;}
function iso(v){const ms=Date.parse(v||'');return Number.isFinite(ms)?new Date(ms).toISOString():null;}
function clamp(v,min=0,max=1){const n=num(v);return n===null?null:Math.max(min,Math.min(max,n));}
export function normalizePlayerSnapshot(input={}){
 const blockers=[];const playerId=text(input.playerId),teamId=text(input.teamId),competitionId=text(input.competitionId),season=text(input.season),provider=text(input.provider),sourceRef=text(input.sourceRef),observedAt=iso(input.observedAt);
 const sampleSize=Math.max(0,Math.floor(num(input.sampleSize)||0));
 if(!playerId)blockers.push('PLAYER_ID_REQUIRED');if(!teamId)blockers.push('TEAM_ID_REQUIRED');if(!competitionId)blockers.push('COMPETITION_REQUIRED');if(!season)blockers.push('SEASON_REQUIRED');if(!provider)blockers.push('PROVIDER_REQUIRED');if(!sourceRef)blockers.push('SOURCE_REFERENCE_REQUIRED');if(!observedAt)blockers.push('OBSERVED_AT_REQUIRED');if(sampleSize<3)blockers.push('INSUFFICIENT_SAMPLE_SIZE');
 const metrics={minutesLast14d:num(input.minutesLast14d),minutesLast30d:num(input.minutesLast30d),startsLast5:num(input.startsLast5),availability:clamp(input.availability),fitness:clamp(input.fitness),form:clamp(input.form),attackingImpact:clamp(input.attackingImpact),defensiveImpact:clamp(input.defensiveImpact),setPieceRole:clamp(input.setPieceRole),disciplineRisk:clamp(input.disciplineRisk),fatigueRisk:clamp(input.fatigueRisk),injuryRisk:clamp(input.injuryRisk)};
 if(Object.values(metrics).some(v=>v===null))blockers.push('PLAYER_METRICS_REQUIRED');
 return {valid:blockers.length===0,playerId,teamId,competitionId,season,provider,sourceRef,observedAt,sampleSize,position:text(input.position),status:text(input.status).toUpperCase()||'UNKNOWN',metrics,blockers};
}
export function scorePlayerReadiness(input={}){
 const p=normalizePlayerSnapshot(input);if(!p.valid)return {eligible:false,score:0,profile:p,blockers:p.blockers,safety:SAFE};
 const m=p.metrics;const workloadPenalty=Math.min(1,Math.max(0,((m.minutesLast14d||0)-900)/900));
 const score=Math.round(100*(0.2*m.availability+0.18*m.fitness+0.16*m.form+0.14*m.attackingImpact+0.1*m.defensiveImpact+0.08*m.setPieceRole+0.14*(1-Math.max(m.fatigueRisk,m.injuryRisk,workloadPenalty))));
 const blockers=[];if(p.status==='OUT'||p.status==='SUSPENDED')blockers.push('PLAYER_UNAVAILABLE');if(m.availability<0.5)blockers.push('LOW_AVAILABILITY');if(m.injuryRisk>0.75)blockers.push('HIGH_INJURY_RISK');
 return {eligible:blockers.length===0,score:Math.max(0,Math.min(100,score)),profile:p,blockers,safety:SAFE};
}
export function buildSquadImpact(input={}){
 const players=Array.isArray(input.players)?input.players:[];const assessed=players.map(scorePlayerReadiness);const eligible=assessed.filter(x=>x.eligible);const unavailable=assessed.filter(x=>x.blockers.includes('PLAYER_UNAVAILABLE'));
 const avg=eligible.length?eligible.reduce((a,b)=>a+b.score,0)/eligible.length:0;const keyAbsences=unavailable.filter(x=>Math.max(x.profile.metrics.attackingImpact||0,x.profile.metrics.defensiveImpact||0,x.profile.metrics.setPieceRole||0)>=0.7);
 const blockers=[];if(players.length<11)blockers.push('SQUAD_SAMPLE_BELOW_11');if(eligible.length<7)blockers.push('INSUFFICIENT_AVAILABLE_CORE');
 return {ok:blockers.length===0,teamId:text(input.teamId),averageReadiness:Math.round(avg),eligibleCount:eligible.length,unavailableCount:unavailable.length,keyAbsences:keyAbsences.map(x=>({playerId:x.profile.playerId,position:x.profile.position,blockers:x.blockers})),assessed,blockers,safety:SAFE};
}
export default {normalizePlayerSnapshot,scorePlayerReadiness,buildSquadImpact};
