const MAX_NEWS_AGE_MS = 36 * 60 * 60 * 1000;
const MAX_LINEUP_AGE_MS = 6 * 60 * 60 * 1000;
const MAX_RUMOUR_AGE_MS = 12 * 60 * 60 * 1000;

const SOURCE_TIERS = Object.freeze({
  official: 1,
  governing_body: 1,
  club: 1,
  player_verified: 1,
  major_wire: 2,
  established_sports_media: 2,
  local_beat_reporter: 3,
  aggregator: 4,
  social_unverified: 5,
  anonymous: 5
});

const TYPE_RULES = Object.freeze({
  official_lineup: { maxAgeMs: MAX_LINEUP_AGE_MS, minSources: 1, maxTier: 1, canAffectDecision: true },
  confirmed_injury: { maxAgeMs: MAX_NEWS_AGE_MS, minSources: 1, maxTier: 2, canAffectDecision: true },
  suspension: { maxAgeMs: MAX_NEWS_AGE_MS, minSources: 1, maxTier: 2, canAffectDecision: true },
  managerial_change: { maxAgeMs: 7 * 24 * 60 * 60 * 1000, minSources: 1, maxTier: 2, canAffectDecision: true },
  player_conflict: { maxAgeMs: MAX_NEWS_AGE_MS, minSources: 2, maxTier: 3, canAffectDecision: false },
  dressing_room_conflict: { maxAgeMs: MAX_NEWS_AGE_MS, minSources: 2, maxTier: 3, canAffectDecision: false },
  transfer_rumour: { maxAgeMs: MAX_RUMOUR_AGE_MS, minSources: 2, maxTier: 3, canAffectDecision: false },
  rivalry: { maxAgeMs: Infinity, minSources: 1, maxTier: 2, canAffectDecision: false },
  historical_grievance: { maxAgeMs: Infinity, minSources: 1, maxTier: 2, canAffectDecision: false },
  travel_disruption: { maxAgeMs: MAX_NEWS_AGE_MS, minSources: 1, maxTier: 2, canAffectDecision: true },
  crowd_or_security: { maxAgeMs: MAX_NEWS_AGE_MS, minSources: 1, maxTier: 2, canAffectDecision: false }
});

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function array(value){ return Array.isArray(value) ? value : []; }
function tier(value){ return SOURCE_TIERS[text(value).toLowerCase()] || 5; }
function timestamp(value){ const parsed=Date.parse(value || ''); return Number.isFinite(parsed) ? parsed : null; }
function uniqueSources(items=[]){
  const seen=new Map();
  for(const item of items){
    const key=text(item?.url || item?.publisher || item?.id).toLowerCase();
    if(key && !seen.has(key)) seen.set(key,item);
  }
  return [...seen.values()];
}
function sourceAssessment(sources=[],rule,nowMs){
  const unique=uniqueSources(sources);
  const eligible=unique.filter(source=>{
    const publishedAt=timestamp(source?.publishedAt || source?.timestamp);
    const ageMs=publishedAt===null ? Infinity : nowMs-publishedAt;
    return tier(source?.tier || source?.sourceTier)<=rule.maxTier && ageMs>=0 && ageMs<=rule.maxAgeMs;
  });
  return { total:unique.length, eligible:eligible.length, sources:eligible, sufficient:eligible.length>=rule.minSources };
}
function normalizeSignal(signal={},nowMs=Date.now()){
  const type=text(signal.type).toLowerCase();
  const rule=TYPE_RULES[type];
  if(!rule) return { accepted:false,type,status:'UNKNOWN_CONTEXT_SIGNAL',decisionImpact:'none',reasons:['UNKNOWN_SIGNAL_TYPE'] };
  const sources=sourceAssessment(array(signal.sources),rule,nowMs);
  const factualBasis=text(signal.factualBasis || signal.summary);
  const team=text(signal.team);
  const player=text(signal.player);
  const opponent=text(signal.opponent);
  const reasons=[];
  if(!factualBasis) reasons.push('MISSING_FACTUAL_BASIS');
  if(!team && !player) reasons.push('MISSING_SUBJECT');
  if(!sources.sufficient) reasons.push('INSUFFICIENT_RELIABLE_SOURCES');
  const accepted=reasons.length===0;
  const corroborated=accepted && sources.eligible>=Math.max(2,rule.minSources);
  const decisionImpact=accepted && rule.canAffectDecision ? 'evidence' : accepted ? 'context_only' : 'none';
  return {
    accepted,
    type,
    status:accepted?'CONTEXT_SIGNAL_VERIFIED':'CONTEXT_SIGNAL_REJECTED',
    decisionImpact,
    canApprovePick:false,
    factualBasis:factualBasis || null,
    team:team || null,
    player:player || null,
    opponent:opponent || null,
    corroborated,
    sourceCount:sources.eligible,
    sourceTiers:sources.sources.map(source=>tier(source?.tier || source?.sourceTier)),
    reasons
  };
}
function rivalryScore(signal){
  if(signal.type!=='rivalry' && signal.type!=='historical_grievance') return 0;
  const meetings=Math.max(0,Number(signal.meetings || 0));
  const decisiveMatches=Math.max(0,Number(signal.decisiveMatches || 0));
  const years=Math.max(0,Number(signal.historyYears || 0));
  return Math.min(100,Math.round(Math.min(35,meetings*2)+Math.min(35,decisiveMatches*7)+Math.min(30,years/2)));
}
function evaluateContextualIntelligence(input={},nowMs=Date.now()){
  const rawSignals=array(input.signals);
  const signals=rawSignals.map(signal=>({ ...normalizeSignal(signal,nowMs),rivalryScore:rivalryScore(signal) }));
  const verified=signals.filter(signal=>signal.accepted);
  const evidence=verified.filter(signal=>signal.decisionImpact==='evidence');
  const contextOnly=verified.filter(signal=>signal.decisionImpact==='context_only');
  const rumours=signals.filter(signal=>['transfer_rumour','player_conflict','dressing_room_conflict'].includes(signal.type));
  const blockers=[];
  if(rawSignals.length>0 && verified.length===0) blockers.push('NO_RELIABLE_CONTEXT_EVIDENCE');
  if(rumours.some(signal=>!signal.accepted)) blockers.push('UNVERIFIED_RUMOUR_PRESENT');
  return {
    ok:true,
    mode:'contextual-football-intelligence-v1',
    signals,
    verifiedSignals:verified,
    decisionEvidence:evidence,
    contextOnly,
    rumours,
    blockers,
    contextCertified:blockers.length===0,
    guarantees:{ rumoursCanApprovePick:false,rivalryCanApprovePick:false,contextCanOverrideBet365:false,contextCanOverrideLiveStatistics:false,humanReviewRequired:true },
    safety:{ publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true }
  };
}

module.exports={ MAX_NEWS_AGE_MS,MAX_LINEUP_AGE_MS,MAX_RUMOUR_AGE_MS,SOURCE_TIERS,TYPE_RULES,normalizeSignal,rivalryScore,evaluateContextualIntelligence };
