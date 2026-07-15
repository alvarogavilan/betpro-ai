function list(value){ return Array.isArray(value)?value:[]; }
function text(value){ return String(value??'').trim(); }

export function diagnoseFirstPickRun(input={}){
  const readiness=input.readiness&&typeof input.readiness==='object'?input.readiness:null;
  const scan=input.verifiedScan&&typeof input.verifiedScan==='object'?input.verifiedScan:null;
  const proposal=input.contextualProposal&&typeof input.contextualProposal==='object'?input.contextualProposal:null;
  const ledger=input.shadowLedger&&typeof input.shadowLedger==='object'?input.shadowLedger:null;
  const stages=[];

  if(!readiness) stages.push({stage:'READINESS',state:'MISSING',blockers:['READINESS_ARTIFACT_MISSING']});
  else if(readiness.ready!==true||list(readiness.blockers).length) stages.push({stage:'READINESS',state:'BLOCKED',blockers:list(readiness.blockers).length?list(readiness.blockers):['READINESS_NOT_READY']});
  else stages.push({stage:'READINESS',state:'PASSED',blockers:[]});

  if(stages.at(-1).state==='PASSED'){
    if(!scan) stages.push({stage:'BET365_VERIFIED_RADAR',state:'MISSING',blockers:['VERIFIED_SCAN_ARTIFACT_MISSING']});
    else if(scan.ok!==true||list(scan.verifiedCandidates).length===0) stages.push({stage:'BET365_VERIFIED_RADAR',state:'BLOCKED',blockers:list(scan.blockers).length?list(scan.blockers):['NO_BET365_VERIFIED_CANDIDATE']});
    else stages.push({stage:'BET365_VERIFIED_RADAR',state:'PASSED',blockers:[]});
  }

  if(stages.at(-1).state==='PASSED'&&stages.at(-1).stage==='BET365_VERIFIED_RADAR'){
    if(!proposal) stages.push({stage:'CONTEXTUAL_COMMITTEE',state:'MISSING',blockers:['CONTEXTUAL_PROPOSAL_ARTIFACT_MISSING']});
    else if(proposal.ok!==true||proposal?.proposal?.status!=='PENDING_HUMAN_REVIEW'){
      const blockers=[...list(proposal.blockers),...list(proposal?.proposal?.blockers),...list(proposal?.committee?.blockers)].map(text).filter(Boolean);
      stages.push({stage:'CONTEXTUAL_COMMITTEE',state:'BLOCKED',blockers:blockers.length?blockers:['PROPOSAL_NOT_PENDING_HUMAN_REVIEW']});
    } else stages.push({stage:'CONTEXTUAL_COMMITTEE',state:'PASSED',blockers:[]});
  }

  if(stages.at(-1).state==='PASSED'&&stages.at(-1).stage==='CONTEXTUAL_COMMITTEE'){
    if(!ledger) stages.push({stage:'SHADOW_LEDGER',state:'MISSING',blockers:['SHADOW_LEDGER_ARTIFACT_MISSING']});
    else if(ledger.ok!==true||ledger.persisted!==true||ledger?.record?.state!=='SHADOW_PENDING_HUMAN_REVIEW') stages.push({stage:'SHADOW_LEDGER',state:'BLOCKED',blockers:list(ledger.blockers).length?list(ledger.blockers):['SHADOW_RECORD_NOT_PERSISTED']});
    else stages.push({stage:'SHADOW_LEDGER',state:'PASSED',blockers:[]});
  }

  const failed=stages.find(stage=>stage.state!=='PASSED')||null;
  const complete=!failed&&stages.some(stage=>stage.stage==='SHADOW_LEDGER'&&stage.state==='PASSED');
  return {
    version:'first-pick-stage-diagnostics-v1',
    complete,
    firstBlockingStage:failed?.stage??null,
    blockers:failed?.blockers??[],
    stages,
    nextAction:complete?'HUMAN_REVIEW_REQUIRED':failed?`RESOLVE_${failed.stage}`:'RUN_PRODUCTION_FIRST_PICK',
    safety:{publish:false,telegram:false,x:false,betting:false,payments:false,humanReviewRequired:true}
  };
}

export default { diagnoseFirstPickRun };
