const SIGNAL_TYPES = new Set([
  'INJURY', 'SUSPENSION', 'LINEUP', 'TACTICAL_CHANGE', 'COACH_CHANGE',
  'TRAVEL', 'WEATHER', 'PITCH', 'OFFICIAL_ANNOUNCEMENT', 'PLAYER_STATUS'
]);
const MAX_AGE_MS = Object.freeze({
  LINEUP:8 * 60 * 60 * 1000,
  INJURY:72 * 60 * 60 * 1000,
  SUSPENSION:7 * 24 * 60 * 60 * 1000,
  PLAYER_STATUS:72 * 60 * 60 * 1000,
  TACTICAL_CHANGE:24 * 60 * 60 * 1000,
  COACH_CHANGE:7 * 24 * 60 * 60 * 1000,
  TRAVEL:24 * 60 * 60 * 1000,
  WEATHER:24 * 60 * 60 * 1000,
  PITCH:24 * 60 * 60 * 1000,
  OFFICIAL_ANNOUNCEMENT:48 * 60 * 60 * 1000,
  DEFAULT:24 * 60 * 60 * 1000
});

function text(value){ return String(value ?? '').trim(); }
function list(value){ return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value){ return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function finite(value){ const parsed=Number(value); return Number.isFinite(parsed) ? parsed : null; }
function upper(value){ return text(value).toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,''); }
function iso(value){ const timestamp=Date.parse(value || ''); return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null; }

function signalType(signal={}){
  const raw=upper(signal.type || signal.category || signal.kind || signal.topic);
  if(SIGNAL_TYPES.has(raw)) return raw;
  if(raw.includes('LINEUP')) return 'LINEUP';
  if(raw.includes('INJUR')) return 'INJURY';
  if(raw.includes('SUSPEN')) return 'SUSPENSION';
  if(raw.includes('WEATHER')) return 'WEATHER';
  if(raw.includes('TRAVEL')) return 'TRAVEL';
  return raw || 'OFFICIAL_ANNOUNCEMENT';
}
function sourceDescriptor(signal={}){
  const source=object(signal.source);
  const name=text(source.name || source.provider || source.publisher || signal.sourceName || (typeof signal.source==='string' ? signal.source : ''));
  const url=text(source.url || signal.sourceUrl);
  const official=source.official===true || signal.officialSource===true;
  const verified=source.verified===true || signal.sourceVerified===true || official;
  return { name:name || null,url:url || null,official,verified,present:Boolean(name || url) };
}
function verificationStatus(signal={},source={}){
  const raw=upper(signal.verificationStatus || signal.status || signal.verification);
  if(signal.disputed===true || signal.contradicted===true || raw==='DISPUTED' || raw==='CONTRADICTED') return 'DISPUTED';
  if(signal.verified===true || source.verified || ['VERIFIED','CONFIRMED','OFFICIAL'].includes(raw)) return 'VERIFIED';
  return 'UNVERIFIED';
}
function confidence(signal={},source={}){
  const explicit=finite(signal.confidence ?? signal.confidenceScore);
  if(explicit!==null) return explicit>1 ? Math.max(0,Math.min(1,explicit/100)) : Math.max(0,Math.min(1,explicit));
  return source.official && source.verified ? 1 : null;
}
function maximumAge(type){ return MAX_AGE_MS[type] || MAX_AGE_MS.DEFAULT; }
function material(signal={}){
  const severity=upper(signal.severity || signal.materiality);
  return signal.material===true || signal.critical===true || ['HIGH','CRITICAL','MATERIAL'].includes(severity);
}
function adverse(signal={}){
  const impact=upper(signal.impact || signal.selectionImpact || signal.direction);
  return signal.adverse===true || ['ADVERSE','NEGATIVE','AGAINST_SELECTION'].includes(impact);
}
function requiresReevaluation(signal={}){
  return signal.requiresReevaluation===true || signal.recalculateCandidate===true || signal.materialChange===true;
}
function invalidatesCandidate(signal={}){
  return signal.invalidatesCandidate===true || signal.veto===true || upper(signal.action)==='INVALIDATE';
}
function signalIdentity(signal={},index=0){
  return text(signal.id || signal.signalId || signal.externalId) || `last-minute-signal-${index+1}`;
}

function normalizeLastMinuteSignal(signal={},index=0,nowMs=Date.now()){
  const source=sourceDescriptor(signal);
  const type=signalType(signal);
  const observedAt=iso(signal.observedAt || signal.fetchedAt || signal.publishedAt || signal.timestamp);
  const eventAt=iso(signal.eventAt || signal.effectiveAt || signal.occurredAt);
  const observedMs=Date.parse(observedAt || '');
  const ageMs=Number.isFinite(observedMs) ? nowMs-observedMs : null;
  const status=verificationStatus(signal,source);
  const confidenceScore=confidence(signal,source);
  const quarantineReasons=[];
  if(status!=='VERIFIED') quarantineReasons.push(status==='DISPUTED'?'SIGNAL_DISPUTED':'SIGNAL_UNVERIFIED');
  if(!source.present) quarantineReasons.push('SOURCE_IDENTITY_REQUIRED');
  if(!source.verified) quarantineReasons.push('SOURCE_VERIFICATION_REQUIRED');
  if(!observedAt) quarantineReasons.push('OBSERVED_AT_REQUIRED');
  if(ageMs!==null && ageMs<0) quarantineReasons.push('FUTURE_OBSERVATION_INVALID');
  if(ageMs!==null && ageMs>maximumAge(type)) quarantineReasons.push('SIGNAL_STALE');
  if(confidenceScore===null || confidenceScore<0.7) quarantineReasons.push('CONFIDENCE_BELOW_VERIFIED_THRESHOLD');
  return {
    id:signalIdentity(signal,index),
    type,
    subjectId:text(signal.subjectId || signal.playerId || signal.teamId) || null,
    subjectName:text(signal.subjectName || signal.playerName || signal.teamName) || null,
    summary:text(signal.summary || signal.headline || signal.description) || null,
    status,
    source,
    confidence:confidenceScore,
    observedAt,
    eventAt,
    ageMs,
    fresh:quarantineReasons.includes('SIGNAL_STALE')===false && quarantineReasons.includes('FUTURE_OBSERVATION_INVALID')===false,
    verified:quarantineReasons.length===0,
    material:material(signal),
    adverse:adverse(signal),
    requiresReevaluation:requiresReevaluation(signal),
    invalidatesCandidate:invalidatesCandidate(signal),
    quarantineReasons
  };
}

function inputSignals(event={}){
  const news=object(event.newsIntelligence || event.newsContext || event.lastMinuteIntelligence);
  return list(news.signals || news.items || news.events || event.lastMinuteSignals);
}
function reassessedAt(event={}){
  const news=object(event.newsIntelligence || event.newsContext || event.lastMinuteIntelligence);
  return iso(news.reassessedAt || news.candidateReassessedAt || event.lastMinuteReassessedAt);
}

function evaluateLastMinuteIntelligence(event={},nowMs=Date.now()){
  const signals=inputSignals(event).map((signal,index)=>normalizeLastMinuteSignal(signal,index,nowMs));
  const verified=signals.filter(signal=>signal.verified);
  const quarantined=signals.filter(signal=>!signal.verified);
  const reassessment=reassessedAt(event);
  const reassessmentMs=Date.parse(reassessment || '');
  const unresolvedMaterial=verified.filter(signal=>{
    if(signal.invalidatesCandidate) return true;
    if(!signal.material || !signal.requiresReevaluation) return false;
    const observedMs=Date.parse(signal.observedAt || '');
    return !Number.isFinite(reassessmentMs) || (Number.isFinite(observedMs) && observedMs>reassessmentMs);
  });
  const disputed=signals.filter(signal=>signal.status==='DISPUTED');
  const blockers=[];
  if(disputed.length) blockers.push('LAST_MINUTE_SIGNAL_DISPUTED');
  if(unresolvedMaterial.some(signal=>signal.invalidatesCandidate)) blockers.push('VERIFIED_LAST_MINUTE_INVALIDATION');
  if(unresolvedMaterial.some(signal=>!signal.invalidatesCandidate)) blockers.push('LAST_MINUTE_REEVALUATION_REQUIRED');
  return {
    model:'last-minute-intelligence-v1',
    signals,
    verified,
    quarantined,
    unresolvedMaterial,
    reassessedAt:reassessment,
    ready:blockers.length===0,
    blockers,
    generatedAt:new Date(nowMs).toISOString(),
    policy:{rumoursQuarantined:true,sourceRequired:true,verificationRequired:true,freshnessRequired:true,confidenceThreshold:0.7}
  };
}

module.exports={
  SIGNAL_TYPES:[...SIGNAL_TYPES],
  MAX_AGE_MS,
  signalType,
  sourceDescriptor,
  normalizeLastMinuteSignal,
  evaluateLastMinuteIntelligence
};