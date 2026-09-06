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

const QUOTE_MARKET_BY_CANDIDATE=Object.freeze({
  total_goals_live:'total_goals',
  first_half_total_goals_live:'total_goals',
  corners_live:'total_corners',
  cards_live:'total_cards',
  shots_live:'total_shots',
  asian_handicap_live:'asian_handicap'
});
const LINE_BEARING_CANDIDATE_MARKETS=new Set(Object.keys(QUOTE_MARKET_BY_CANDIDATE));

function normalizedSelection(value){ return String(value??'').trim().toLowerCase(); }
function normalizedPeriod(value){
  const raw=String(value??'').trim().toLowerCase();
  if(['1h','first_half','first half','ht'].includes(raw)) return '1h';
  if(['2h','second_half','second half'].includes(raw)) return '2h';
  if(['live','full_match','full match','match','ft'].includes(raw)) return raw==='full_match'||raw==='full match'?'full_match':'live';
  return raw;
}
function quoteMarketForCandidate(candidate={}){ return QUOTE_MARKET_BY_CANDIDATE[candidate?.market]||candidate?.market||null; }
function quoteMatchesCandidate(candidate={},quote={}){
  if(!quote||String(quote.bookmaker||'').toLowerCase()!=='bet365') return false;
  if(quote.market!==quoteMarketForCandidate(candidate)) return false;
  if(normalizedSelection(quote.selection)!==normalizedSelection(candidate.selection)) return false;
  const requestedPeriod=normalizedPeriod(liveCandidatePeriod(candidate));
  const quotePeriod=normalizedPeriod(quote.period);
  return !requestedPeriod||requestedPeriod===quotePeriod;
}

// Kept as a compatibility helper, but synthetic score/stat-derived LIVE lines are deliberately
// forbidden. The only legal source for a missing line is a fresh exact Bet365 quote passed to
// expandLiveMarketCandidates/expandCandidate.
function projectedLines(){ return []; }

function quotedLinesForCandidate(candidate={},quotes=[]){
  return unique((Array.isArray(quotes)?quotes:[])
    .filter(quote=>quoteMatchesCandidate(candidate,quote))
    .map(quote=>finite(quote.line)));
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

function expandCandidate(candidate={},quotes=[]){
  const normalizedCandidate={...candidate,period:liveCandidatePeriod(candidate)};
  if(Number.isFinite(Number(normalizedCandidate.line))) return [normalizedCandidate];
  if(!LINE_BEARING_CANDIDATE_MARKETS.has(normalizedCandidate.market)) return [normalizedCandidate];

  const lines=quotedLinesForCandidate(normalizedCandidate,quotes);
  if(!lines.length){
    return [{...normalizedCandidate,probabilityBlocker:normalizedCandidate.probabilityBlocker||'BET365_LIVE_EXACT_LINE_REQUIRED'}];
  }

  return lines.map(line=>{
    const upstream=upstreamProbabilityForLine(normalizedCandidate,line);
    const probability=upstream!==null?upstream:probabilityModel.probabilityForExactLine(normalizedCandidate,line);
    const expanded={
      ...normalizedCandidate,
      line,
      lineGeneration:'EXACT_FRESH_BET365_QUOTE'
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

function expandLiveMarketCandidates(candidates=[],quotes=[]){
  return (Array.isArray(candidates)?candidates:[]).flatMap(candidate=>expandCandidate(candidate,quotes));
}

module.exports={finite,halfLine,unique,lineKey,liveCandidatePeriod,QUOTE_MARKET_BY_CANDIDATE,LINE_BEARING_CANDIDATE_MARKETS,quoteMarketForCandidate,quoteMatchesCandidate,projectedLines,quotedLinesForCandidate,upstreamProbabilityForLine,probabilityForLine,expandCandidate,expandLiveMarketCandidates};
