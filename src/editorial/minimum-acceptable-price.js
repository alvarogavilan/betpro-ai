// Derives a real minimum acceptable decimal odd instead of ever letting an absent upstream
// field render as "0" (a floor of zero silently claims Bet365's own price can never be too
// low to bet, which is false). The margin above fair odds widens with model uncertainty
// (lower data quality) and quantified risk; a decimal odd floor <= 1 is never meaningful and
// is treated the same as "not computed".
function clamp(value,min,max){ return Math.min(max,Math.max(min,value)); }
function number(value){ if(value===null||value===undefined||value==='')return null; const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }

export function computeMinimumAcceptableOdd({fairOdds,dataQuality=null,risk=null,baseMargin=0.05,maxMargin=0.35}={}){
  const fair=number(fairOdds);
  if(fair===null||fair<=1)return null;
  const qualityPenalty=(dataQuality===null||dataQuality===undefined?0.75:clamp((100-Number(dataQuality))/100,0,1))*0.15;
  const riskPenalty=(risk===null||risk===undefined?0.5:clamp(Number(risk)/100,0,1))*0.10;
  const margin=clamp(baseMargin+qualityPenalty+riskPenalty,baseMargin,maxMargin);
  return Number((fair*(1+margin)).toFixed(4));
}

export function hasSufficientMargin(actualOdd,minimumAcceptableOdd){
  const odd=number(actualOdd),floor=number(minimumAcceptableOdd);
  if(odd===null||floor===null)return null;
  return odd>=floor;
}

export default {computeMinimumAcceptableOdd,hasSufficientMargin};
