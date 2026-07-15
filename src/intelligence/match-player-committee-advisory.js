const SAFE=Object.freeze({advisoryOnly:true,canApprovePick:false,canPublish:false,canBet:false,humanReviewRequired:true});
function list(value){return Array.isArray(value)?value:[];}
export function buildMatchPlayerCommitteeAdvisory(input={}){
 const matchDna=input.matchDna&&typeof input.matchDna==='object'?input.matchDna:null;
 const homeSquad=input.homeSquad&&typeof input.homeSquad==='object'?input.homeSquad:null;
 const awaySquad=input.awaySquad&&typeof input.awaySquad==='object'?input.awaySquad:null;
 const blockers=[];
 if(!matchDna||matchDna.ok!==true)blockers.push('MATCH_DNA_EVIDENCE_REQUIRED');
 if(!homeSquad||homeSquad.ok!==true)blockers.push('HOME_PLAYER_EVIDENCE_REQUIRED');
 if(!awaySquad||awaySquad.ok!==true)blockers.push('AWAY_PLAYER_EVIDENCE_REQUIRED');
 for(const evidence of [matchDna,homeSquad,awaySquad]){
  if(evidence?.safety?.canApprovePick!==false)blockers.push('ADVISORY_INDEPENDENCE_VIOLATION');
  if(evidence?.safety?.humanReviewRequired!==true)blockers.push('HUMAN_REVIEW_INVARIANT_REQUIRED');
 }
 const keyAbsences=[...list(homeSquad?.keyAbsences).map(x=>({...x,side:'HOME'})),...list(awaySquad?.keyAbsences).map(x=>({...x,side:'AWAY'}))];
 const concerns=[];
 if((homeSquad?.averageReadiness??100)<60)concerns.push('HOME_SQUAD_LOW_READINESS');
 if((awaySquad?.averageReadiness??100)<60)concerns.push('AWAY_SQUAD_LOW_READINESS');
 if(keyAbsences.length>0)concerns.push('KEY_ABSENCES_REQUIRE_THESIS_EXPLANATION');
 return {ok:blockers.length===0,blockers,concerns,keyAbsences,matchSignals:list(matchDna?.signals),committeeRequirement:concerns.length?'EXPLICIT_SPORTING_EXPLANATION_REQUIRED':'ADVISORY_EVIDENCE_AVAILABLE',safety:SAFE};
}
export default {buildMatchPlayerCommitteeAdvisory};