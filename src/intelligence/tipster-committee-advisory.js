const SAFE=Object.freeze({advisoryOnly:true,canApprovePick:false,canPublish:false,canBet:false,humanReviewRequired:true});
function text(v){return String(v??'').trim();}
export function assessTipsterCommitteeAdvisory(input={}){
  const consensus=input.consensus&&typeof input.consensus==='object'?input.consensus:null;
  const explanation=text(input.committeeExplanation);
  const blockers=[];
  let verdict='NO_EXTERNAL_CONSENSUS';
  let requiresExplanation=false;
  if(consensus){
    verdict=text(consensus.verdict)||'EXTERNAL_CONSENSUS_MIXED';
    if(consensus.ok!==true) blockers.push('TIPSTER_CONSENSUS_NOT_CERTIFIED');
    if(consensus?.safety?.canApprovePick!==false||consensus?.independence?.externalConsensusCannotApprove!==true){
      blockers.push('TIPSTER_INDEPENDENCE_INVARIANT_FAILED');
    }
    if(verdict==='EXTERNAL_CONSENSUS_OPPOSE'){
      requiresExplanation=true;
      if(explanation.length<40) blockers.push('EXTERNAL_OPPOSITION_EXPLANATION_REQUIRED');
    }
  }
  return {
    ok:blockers.length===0,
    verdict,
    requiresExplanation,
    committeeExplanation:explanation||null,
    blockers,
    effect:verdict==='EXTERNAL_CONSENSUS_SUPPORT'?'ADVISORY_SUPPORT_ONLY':verdict==='EXTERNAL_CONSENSUS_OPPOSE'?'CHALLENGE_REQUIRED':'NO_APPROVAL_EFFECT',
    safety:SAFE
  };
}
export default {assessTipsterCommitteeAdvisory};
