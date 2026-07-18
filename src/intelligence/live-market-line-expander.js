function finite(value){
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:null;
}

function clamp(value,min=0.01,max=0.99){ return Math.max(min,Math.min(max,value)); }
function halfLine(value){ return Math.floor(Math.max(0,value))+0.5; }
function unique(values=[]){ return [...new Set(values.filter(value=>Number.isFinite(value)))]; }

function evidenceProbability(candidate={}){
  const evidence=candidate?.evidence||{};
  const score=finite(evidence.score);
  const signalCount=finite(evidence.signalCount)??0;
  const base=score===null?0.54:score/100;
  return clamp(base+(Math.min(6,signalCount)*0.012),0.51,0.82);
}

function projectedLines(candidate={}){
  const evidence=candidate?.evidence||{};
  if(candidate.market==='total_goals_live'){
    const current=finite(evidence.scoreline?.total)??0;
    return unique([halfLine(current),halfLine(current+1),halfLine(current+2)]);
  }
  if(candidate.market==='corners_live'){
    const current=finite(evidence.totalCorners);
    return current===null?[]:unique([halfLine(current),halfLine(current+1),halfLine(current+2),halfLine(current+3)]);
  }
  if(candidate.market==='cards_live'){
    const current=finite(evidence.totalCards);
    return current===null?[]:unique([halfLine(current),halfLine(current+1),halfLine(current+2)]);
  }
  if(candidate.market==='shots_live'){
    const current=finite(evidence.totalShots);
    return current===null?[]:unique([halfLine(current),halfLine(current+2),halfLine(current+4)]);
  }
  if(candidate.market==='asian_handicap_live') return [-0.25,-0.5,-0.75];
  return [];
}

function probabilityForLine(candidate,line,index,total){
  const base=evidenceProbability(candidate);
  if(candidate.selection==='over') return clamp(base-(index*Math.max(0.025,0.12/Math.max(1,total-1))),0.51,0.82);
  if(candidate.market==='asian_handicap_live') return clamp(base-(index*0.035),0.51,0.78);
  return base;
}

function expandCandidate(candidate={}){
  if(Number.isFinite(Number(candidate.line))) return [{...candidate,modelProbability:evidenceProbability(candidate),probabilitySource:'LIVE_EVIDENCE_SCREENING_MODEL_V1'}];
  const lines=projectedLines(candidate);
  if(!lines.length) return [{...candidate,modelProbability:evidenceProbability(candidate),probabilitySource:'LIVE_EVIDENCE_SCREENING_MODEL_V1'}];
  return lines.map((line,index)=>({
    ...candidate,
    line,
    modelProbability:probabilityForLine(candidate,line,index,lines.length),
    probabilitySource:'LIVE_EVIDENCE_SCREENING_MODEL_V1',
    lineGeneration:'OBSERVED_LIVE_TOTAL_PLUS_BOUNDED_STEPS'
  }));
}

function expandLiveMarketCandidates(candidates=[]){
  return (Array.isArray(candidates)?candidates:[]).flatMap(expandCandidate);
}

module.exports={finite,halfLine,evidenceProbability,projectedLines,probabilityForLine,expandCandidate,expandLiveMarketCandidates};
