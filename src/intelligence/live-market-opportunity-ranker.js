const MARKET_FAMILIES = Object.freeze({
  next_goal:'goals',
  team_to_score:'goals',
  total_goals_live:'goals',
  btts_live:'goals',
  corners_live:'corners',
  cards_live:'cards',
  shots_live:'shots',
  asian_handicap_live:'handicap'
});

function finite(value){
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:null;
}

function evidenceBreadth(candidate={}){
  const evidence=candidate?.evidence&&typeof candidate.evidence==='object'?candidate.evidence:{};
  return Object.values(evidence).filter(value=>value!==null&&value!==undefined&&value!=='').length;
}

function opportunityScore(candidate={}){
  const evidence=candidate?.evidence||{};
  const momentum=finite(evidence.score)??50;
  const signalCount=finite(evidence.signalCount)??0;
  const breadth=evidenceBreadth(candidate);
  const quote=finite(candidate?.bet365Quote?.price??candidate?.odds);
  const quoteQuality=quote&&quote>1?Math.min(8,Math.max(0,(quote-1)*3)):0;
  const family=MARKET_FAMILIES[candidate.market]||'other';
  const familyEvidenceBonus={corners:5,cards:5,shots:5,goals:3,handicap:2,other:0}[family]||0;
  return Math.max(0,Math.min(100,Math.round(momentum*0.55+signalCount*4+breadth*3+quoteQuality+familyEvidenceBonus)));
}

function rankVerifiedMarketOpportunities(candidates=[]){
  return candidates
    .filter(candidate=>candidate?.bet365Verified===true)
    .map(candidate=>({
      ...candidate,
      marketFamily:MARKET_FAMILIES[candidate.market]||'other',
      opportunityScore:opportunityScore(candidate)
    }))
    .sort((left,right)=>right.opportunityScore-left.opportunityScore||String(left.market).localeCompare(String(right.market)))
    .map((candidate,index)=>({...candidate,opportunityRank:index+1}));
}

module.exports={MARKET_FAMILIES,evidenceBreadth,opportunityScore,rankVerifiedMarketOpportunities};
