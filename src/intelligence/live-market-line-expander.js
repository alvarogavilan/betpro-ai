const probabilityModel = require('./live-market-probability-model');

function finite(value){
  if(value===null||value===undefined||value==='') return null;
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:null;
}

function halfLine(value){ return Math.floor(Math.max(0,value))+0.5; }
function unique(values=[]){ return [...new Set(values.filter(value=>Number.isFinite(value)))]; }
function lineKey(line){ return String(Number(line)); }
function liveCandidatePeriod(candidate={}){
  const explicit=String(candidate?.period??'').trim();
  if(explicit) return explicit;
  return candidate?.market==='first_half_total_goals_live'?'1h':'live';
}

function projectedLines(candidate={}){
  const evidence=candidate?.evidence||{};
  if(candidate.market==='total_goals_live'||candidate.market==='first_half_total_goals_live'){
    const current=finite(evidence.scoreline?.total);
    if(current===null)return[];
    // CEO LIVE policy: for OVER goals, default to the next half-line only. Example: at 1-0,
    // Over 1.5 needs exactly one additional goal; Over 2.5 would need two and is not a
    // default "safer" candidate. UNDER keeps bounded alternatives because its risk geometry differs.
    if(String(candidate?.selection||'').trim().toLowerCase()==='over')return[halfLine(current)];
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
  // Quarter-ball Asian handicap lines (-0.25/-0.75, etc.) have half-win/half-loss settlement.
  // The generic binary EV path cannot price those correctly, so never synthesize them here.
  // Keep only a half-goal line until a settlement-aware margin distribution model is validated.
  if(candidate.market==='asian_handicap_live') return [-0.5];
  return [];
}

function upstreamProbabilityForLine(candidate={},line){
  const probabilities=candidate?.lineProbabilities;
  if(!probabilities||typeof probabilities!=='object') return null;
  const raw=Array.isArray(probabilities)
    ? probabilities.find(item=>finite(item?.line)===finite(line))?.probability
    : probabilities[lineKey(line)]??probabilities[String(line)];
  const parsed=finite(raw);
  if(parsed===null) return null;
  const normalized=parsed>1?parsed/100:parsed;
  return normalized>=0&&normalized<=1?normalized:null;
}

function probabilityForLine(candidate={},line){
  const upstream=upstreamProbabilityForLine(candidate,line);
  return upstream!==null?upstream:probabilityModel.probabilityForExactLine(candidate,line);
}

function expandCandidate(candidate={}){
  const normalizedCandidate={...candidate,period:liveCandidatePeriod(candidate)};
  if(Number.isFinite(Number(normalizedCandidate.line))) return [normalizedCandidate];
  const lines=projectedLines(normalizedCandidate);
  if(!lines.length) return [normalizedCandidate];
  return lines.map(line=>{
    const upstream=upstreamProbabilityForLine(normalizedCandidate,line);
    const probability=upstream!==null?upstream:probabilityModel.probabilityForExactLine(normalizedCandidate,line);
    const expanded={
      ...normalizedCandidate,
      line,
      lineGeneration:String(normalizedCandidate?.selection||'').trim().toLowerCase()==='over'&&(normalizedCandidate.market==='total_goals_live'||normalizedCandidate.market==='first_half_total_goals_live')
        ?'ONE_MORE_GOAL_HALF_LINE'
        :'OBSERVED_LIVE_TOTAL_PLUS_BOUNDED_STEPS'
    };
    delete expanded.lineProbabilities;
    if(probability!==null){
      expanded.modelProbability=probability;
      expanded.probabilitySource=upstream!==null
        ? normalizedCandidate.lineProbabilitySource||normalizedCandidate.probabilitySource||'UPSTREAM_LINE_SPECIFIC_MODEL'
        : 'CONSERVATIVE_OBSERVED_PACE_MODEL_V1';
      delete expanded.probabilityBlocker;
    }else{
      delete expanded.modelProbability;
      delete expanded.probabilitySource;
      expanded.probabilityBlocker='MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE';
    }
    return expanded;
  });
}

function expandLiveMarketCandidates(candidates=[]){
  return (Array.isArray(candidates)?candidates:[]).flatMap(expandCandidate);
}

module.exports={finite,halfLine,unique,lineKey,liveCandidatePeriod,projectedLines,upstreamProbabilityForLine,probabilityForLine,expandCandidate,expandLiveMarketCandidates};
