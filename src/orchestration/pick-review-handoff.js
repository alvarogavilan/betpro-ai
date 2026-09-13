const { canonicalMarketFamily } = require('../ingestion/prematch-market-taxonomy');
// Markets with no concept of a line at all -- unlike LINE_REQUIRED_FAMILIES (which
// would need every provider alias, e.g. "totals"/"h2h", mapped to stay accurate),
// this is intentionally a narrow, unambiguous allowlist so the check never
// false-positives on a real line-bearing market it doesn't recognize by name.
const NO_LINE_FAMILIES = new Set(['match_winner', 'h2h', 'double_chance', 'draw_no_bet', 'btts', 'both_teams_to_score']);
// P0 2026-09-10 (CTO directive, real Fenerbahce vs AS Roma incident): "final winner" markets
// (match_winner, h2h, plain "result"/"1x2" aliases not caught by canonicalMarketFamily's
// FAMILY_ALIASES) must stay ANALYSIS_ONLY forever -- kept in storage/history/model training,
// never delivered. They must never construct PENDING_HUMAN_REVIEW, persist as shadow pending,
// or reach Telegram/X, unless a future explicit CEO override flag is set. When only a
// match_winner-family candidate exists, the correct outcome is NO PICK, never a downgrade to a
// worse market.
const ANALYSIS_ONLY_DELIVERY_FAMILIES = new Set(['match_winner', 'h2h', 'result', '1x2']);
function ceoOverrideAnalysisOnlyDelivery(env = {}) {
  return enabled(env.BETPRO_CEO_OVERRIDE_MATCH_WINNER_DELIVERY_ENABLED);
}
// Tolerance covers only normal rounding of upstream percentages (e.g. 13.2% supplied vs a
// 13.19% recomputation); it must never absorb a real inconsistency like the Fenerbahce/Roma
// incident's supplied 0.1% vs a mathematically correct 13.2% (a 13.1pp gap).
const QUANTITATIVE_CONSISTENCY_TOLERANCE = 0.01;

function text(value){ return String(value ?? '').trim(); }
function finite(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function optionalLine(value){ if(value===null||value===undefined||text(value)==='')return null; const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function probability(value){ const parsed=finite(value); return parsed===null?null:Math.abs(parsed)>1?parsed/100:parsed; }
function object(value){ return value&&typeof value==='object'&&!Array.isArray(value)?value:null; }
function array(...values){ for(const value of values)if(Array.isArray(value))return value; return []; }
function hasEvidence(value){ return Boolean(object(value)&&Object.keys(value).length); }
function enabled(value){ return value===true||text(value).toLowerCase()==='true'; }
function nowIso(options={}){ return text(options.now)||new Date().toISOString(); }
function hasTelegramReceipt(value={}){ return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId)); }
function stableHash(value){ const input=JSON.stringify(value); let hash=2166136261; for(let index=0;index<input.length;index+=1){ hash^=input.charCodeAt(index); hash=Math.imul(hash,16777619); } return (hash>>>0).toString(16).padStart(8,'0'); }
function safeJson(value){ try{return JSON.parse(value);}catch{return null;} }
function isNoLineFamily(family){ return NO_LINE_FAMILIES.has(family); }
function upstreamBlockedSignal(...sources){
  for(const source of sources){
    const value=object(source); if(!value)continue;
    if(text(value.radarState).toUpperCase()==='BLOCKED')return true;
    if(text(value.ruleStatus).toUpperCase()==='BLOCKED')return true;
    if((Array.isArray(value.reasonCodes)&&value.reasonCodes.length)||(Array.isArray(value.blockedReasons)&&value.blockedReasons.length))return true;
  }
  return false;
}
// Mandatory mathematical-consistency gate (2026-07-30 incident: a Gremio vs Club
// Bolivar match_winner/draw candidate reached PENDING_HUMAN_REVIEW with
// modelProbability=0, fairOdds<=0, expectedValue=-100%, edge=-19%, dataQuality=0%
// and an unrelated line=0 rendered onto a 1X2 selection, while confidence (92.56%)
// came from a correctly-wired field sitting right next to fields that were never
// populated. None of this is a threshold to relax: these are internal
// contradictions that must always hard-block, regardless of which upstream stage
// produced them.
function impossibleMetricsBlockers({family,line,quantitative,upstreamBlocked,suppliedEdge,recomputedEdge,suppliedExpectedValue,recomputedExpectedValue}){
  const blockers=[];
  const {modelProbability,impliedProbability,edge,expectedValue,fairOdds,dataQuality,confidence}=quantitative;
  if(upstreamBlocked)blockers.push('UPSTREAM_MODEL_BLOCKED_SIGNAL_IGNORED');
  if(modelProbability===null||modelProbability<=0)blockers.push('OWN_PROBABILITY_NOT_POSITIVE');
  if(fairOdds===null||!Number.isFinite(fairOdds)||fairOdds<=1)blockers.push('FAIR_ODDS_INVALID');
  if(expectedValue===null||expectedValue<=0)blockers.push('EXPECTED_VALUE_NOT_POSITIVE');
  if(edge===null||edge<=0)blockers.push('EDGE_NOT_POSITIVE');
  if(dataQuality===null||dataQuality<=0)blockers.push('DATA_QUALITY_NOT_POSITIVE');
  if(isNoLineFamily(family)&&line!==null&&line!==undefined&&text(line)!=='')blockers.push('LINE_NOT_APPLICABLE_TO_SELECTION');
  // P0 2026-09-10 (Fenerbahce vs AS Roma incident): a genuinely supplied upstream value must
  // never be silently overwritten by a recomputation without comparison -- these hard-block
  // whenever the two mathematically disagree beyond normal rounding, instead of the previous
  // tautological check (which compared `edge` against the same formula that had already
  // produced it, so it could never fire).
  if(recomputedEdge!==null&&suppliedEdge!==null&&Math.abs(recomputedEdge-suppliedEdge)>QUANTITATIVE_CONSISTENCY_TOLERANCE)blockers.push('EDGE_INCONSISTENT_WITH_PROBABILITY_AND_ODDS');
  if(recomputedExpectedValue!==null&&suppliedExpectedValue!==null&&Math.abs(recomputedExpectedValue-suppliedExpectedValue)>QUANTITATIVE_CONSISTENCY_TOLERANCE)blockers.push('EXPECTED_VALUE_INCONSISTENT_WITH_PROBABILITY_AND_ODDS');
  if(confidence!==null&&confidence>=70&&(dataQuality===null||dataQuality<=20||(expectedValue!==null&&expectedValue<=0)))blockers.push('CONFIDENCE_INCONSISTENT_WITH_DIAGNOSTICS');
  return blockers;
}

const LATEST_SHADOW_POINTER_KEY='betpro:shadow:picks:latest';
const DEFAULT_LIVE_PENDING_MAX_AGE_SECONDS=60;
const MIN_LIVE_REVIEW_ODDS=1.40;
const MAX_PREMATCH_WINDOW_MS=24*60*60*1000;

function liveReviewMaxAgeSeconds(env={}){
  const configured=Math.floor(finite(env.BETPRO_LIVE_REVIEW_MAX_AGE_SECONDS)??DEFAULT_LIVE_PENDING_MAX_AGE_SECONDS);
  return Math.max(1,Math.min(DEFAULT_LIVE_PENDING_MAX_AGE_SECONDS,configured));
}

function proposalFromCanonicalPick(pick={},options={}){
  const source=object(pick?.source?.opportunity)||{};
  const dossier=object(pick.dossier)||object(pick?.source?.matchDossier)||{};
  const committee=object(pick.committee)||object(dossier.committee)||{};
  const evidence=object(dossier.evidence)||{};
  const fixture=object(pick.fixture)||{};
  const odds=object(pick.odds)||{};
  const intelligence=object(pick.intelligence)||{};
  const grounded=object(pick?.explanation?.grounded)||{};
  const fixtureId=text(pick.eventId||dossier.eventId||source.eventId);
  const market=text(pick?.market?.name||source.market||dossier.market);
  const family=canonicalMarketFamily(pick?.market?.family||source.family||market);
  const selection=text(source.selection||dossier.selection||pick?.market?.selection);
  const line=optionalLine(pick?.market?.line??source.line??dossier.line);
  const observedAt=text(odds.referenceBookmakerOddTimestamp||source.quoteTimestamp||pick.generatedAt||nowIso(options));
  const referenceOdd=finite(odds.referenceBookmakerOdd??odds.price);
  const sportsThesis=text(committee.thesis||source.sportingThesis||grounded.summary||grounded.thesis);
  const historical=object(evidence.historical)||object(source.historicalContext)||object(source.history);
  const sporting=object(evidence.sporting)||object(source.sportingAnalysis)||object(source.sportingContext);
  const marketEvidence=object(evidence.market)||object(source.marketAnalysis)||object(source.marketContext)||{};
  const currentTeamNews=object(evidence.currentTeamNews)||object(evidence.news)||object(dossier.currentTeamNewsEvidence)||object(source.currentTeamNewsEvidence)||object(source.newsIntelligence)||object(source.newsContext)||{};
  const risks=array(committee.risks,grounded.risks,source.risks);
  const strengths=array(committee.strengths,grounded.strengths,source.strengths,pick.strengths);
  const modelProbability=probability(intelligence.modelProbability??intelligence.probability??pick.modelProbability??pick.probability??source.modelProbability??marketEvidence.modelProbability);
  const impliedProbability=referenceOdd!==null&&referenceOdd>1?1/referenceOdd:null;
  // P0 2026-09-10 (Fenerbahce vs AS Roma incident, real pick: Bet365 @3.30, modelProbability
  // 34.3%, suppliedExpectedValue 0.1% vs a mathematically correct ~13.2%): the recomputation
  // must never silently discard a genuinely supplied upstream value. Both are kept distinct so
  // impossibleMetricsBlockers can hard-block on disagreement instead of masking it.
  const suppliedEdge=probability(intelligence.edge??pick.edge??source.edge??marketEvidence.edge);
  const recomputedEdge=modelProbability!==null&&impliedProbability!==null?modelProbability-impliedProbability:null;
  const edge=recomputedEdge??suppliedEdge;
  const suppliedExpectedValue=probability(intelligence.expectedValue??pick.expectedValue??source.expectedValue??marketEvidence.expectedValue);
  // 2026-09-13 (real production evidence, P0): the independent/hybrid sporting model
  // (sporting-probability-model-base.js) correctly computes expectedValue as
  // decisiveMass*(modelProbability*referenceOdd-1), where decisiveMass=1-pushProbability -- a
  // genuine push (asian-handicap quarter line, whole-number total) returns the stake either way,
  // so it dampens both the upside and the downside of the bet, never just cancels out. This
  // recomputation must match that exact formula or a perfectly correct supplied expectedValue for
  // any real push-bearing market would disagree with a naive p*odd-1 recompute by more than the
  // gate's tolerance and hard-block a genuinely good pick. pushProbabilityPct is real, already
  // computed by the model itself (never fabricated here) and defaults to 0 (decisiveMass=1) when
  // absent, which reduces to the exact original formula -- a zero-push market (e.g. the original
  // Fenerbahce/AS Roma incident) is completely unaffected and still hard-blocks exactly as before.
  const pushProbability=probability(intelligence.pushProbabilityPct??pick.pushProbabilityPct??source.pushProbabilityPct??marketEvidence.pushProbabilityPct)??0;
  const decisiveMass=Math.max(0,Math.min(1,1-pushProbability));
  const recomputedExpectedValue=modelProbability!==null&&referenceOdd!==null?decisiveMass*(modelProbability*referenceOdd-1):null;
  const expectedValue=recomputedExpectedValue??suppliedExpectedValue;
  const fairOdds=finite(intelligence.fairOdds??intelligence.fairOdd??pick.fairOdds??pick.fairOdd??source.fairOdds??marketEvidence.fairOdds)??(modelProbability!==null&&modelProbability>0?1/modelProbability:null);
  const minimumAcceptableOdd=finite(intelligence.minimumAcceptableOdd??intelligence.entryOddFloor??pick.minimumAcceptableOdd??pick.entryOddFloor??source.minimumAcceptableOdd??marketEvidence.minimumAcceptableOdd);
  const confidence=finite(intelligence.confidencePct??intelligence.confidence??pick.confidence??source.confidence);
  const risk=finite(intelligence.riskPct??intelligence.risk??pick.risk??source.risk);
  const riskLevel=text(intelligence.riskLevel||pick.riskLevel||source.riskLevel);
  const dataQuality=finite(intelligence.dataQualityPct??intelligence.dataQuality??pick.dataQuality??dossier.dataQuality??marketEvidence.dataQuality);
  const availableOdds=array(pick.availableOdds,source.availableOdds,marketEvidence.availableOdds);
  const consensusTrace=object(pick.consensusTrace)||object(source.consensusTrace)||object(marketEvidence.consensusTrace)||{};
  const marketComparison=object(pick.marketComparison)||object(source.marketComparison)||object(marketEvidence.marketComparison)||{};
  const marketSelectionReason=text(pick.marketSelectionReason||source.marketSelectionReason||marketEvidence.marketSelectionReason);
  const discardedMarkets=array(pick.discardedMarkets,pick?.marketIntelligence?.discardedMarkets,source.discardedMarkets,marketEvidence.discardedMarkets);
  const entryCondition=text(pick.entryCondition||source.entryCondition||dossier.entryCondition);
  const invalidationCondition=text(pick.invalidationCondition||source.invalidationCondition||dossier.invalidationCondition);
  const live=fixture.live===true||text(fixture.status).toLowerCase().includes('live');
  const blockers=[];
  if(!fixtureId)blockers.push('FIXTURE_ID_REQUIRED');
  if(!text(fixture.home)||!text(fixture.away))blockers.push('TEAMS_REQUIRED');
  if(!live&&(!text(fixture.kickoff)||Number.isNaN(Date.parse(fixture.kickoff))))blockers.push('KICKOFF_REQUIRED');
  if(!market||!selection)blockers.push('MARKET_SELECTION_REQUIRED');
  if(referenceOdd===null||referenceOdd<=1)blockers.push('VALID_BET365_ODD_REQUIRED');
  if(live&&referenceOdd!==null&&referenceOdd<MIN_LIVE_REVIEW_ODDS)blockers.push('MINIMUM_ODDS_1_40_REQUIRED');
  if(text(odds.referenceBookmaker).toLowerCase()!=='bet365'||odds.referenceBookmakerVerified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(committee.approved!==true||Array.isArray(committee.vetoes)&&committee.vetoes.length)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!hasEvidence(historical))blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  if(!hasEvidence(sporting))blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!hasEvidence(marketEvidence))blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(sportsThesis.length<80)blockers.push('SUBSTANTIVE_SPORTS_THESIS_REQUIRED');
  if(!risks.length)blockers.push('MATERIAL_RISKS_REQUIRED');
  const observedMs=Date.parse(observedAt),currentMs=Date.parse(nowIso(options));
  if(!observedAt||!Number.isFinite(observedMs))blockers.push('OBSERVED_AT_REQUIRED');
  if(live&&Number.isFinite(observedMs)&&Number.isFinite(currentMs)){
    const ageMs=currentMs-observedMs;
    if(ageMs<0||ageMs>DEFAULT_LIVE_PENDING_MAX_AGE_SECONDS*1000)blockers.push('LIVE_PENDING_REVIEW_EXPIRED');
  }
  if(ANALYSIS_ONLY_DELIVERY_FAMILIES.has(family)&&!ceoOverrideAnalysisOnlyDelivery(options.env))blockers.push('MATCH_WINNER_ANALYSIS_ONLY_POLICY');
  const quantitative={modelProbability,impliedProbability,edge,expectedValue,fairOdds,minimumAcceptableOdd,confidence,risk,riskLevel,dataQuality};
  const upstreamBlocked=upstreamBlockedSignal(pick,source,dossier);
  blockers.push(...impossibleMetricsBlockers({family,line,quantitative,upstreamBlocked,suppliedEdge,recomputedEdge,suppliedExpectedValue,recomputedExpectedValue}));
  if(blockers.length)return{ok:false,blockers:[...new Set(blockers)],proposal:null,evidenceHash:null};
  const candidate={
    fixtureId,homeTeam:text(fixture.home),awayTeam:text(fixture.away),competition:text(pick.competition||dossier.competition),division:text(pick.division||dossier.division),kickoff:text(fixture.kickoff),
    market,selection,line:pick?.market?.line??source.line??dossier.line??'',odds:referenceOdd,bookmaker:'Bet365',observedAt:new Date(observedAt).toISOString(),bet365Verified:true,
    bestAvailableOdds:finite(odds.bestAvailableOdd),bestAvailableBookmaker:text(odds.bestAvailableBookmaker),availableOdds,consensusTrace,
    ...quantitative,sportsThesis,strengths,risks,marketComparison,marketSelectionReason,discardedMarkets,entryCondition,invalidationCondition,
    historicalEvidence:historical,sportingEvidence:sporting,marketEvidence,currentTeamNewsEvidence:currentTeamNews,
    live,status:text(fixture.status||'PRE_MATCH'),minute:finite(fixture.minute),score:text(fixture.scoreline||fixture.score)
  };
  const proposal={
    status:'PENDING_HUMAN_REVIEW',candidate,sportsThesis,strengths,risks,committee,
    evidence:{historical,sporting,market:marketEvidence,currentTeamNews},historicalEvidence:historical,sportingEvidence:sporting,marketEvidence,currentTeamNewsEvidence:currentTeamNews,
    ...quantitative,availableOdds,consensusTrace,marketComparison,marketSelectionReason,discardedMarkets,entryCondition,invalidationCondition,
    evidenceReference:text(source.intelligenceEvidence?.evidenceReference||source.evidenceReference||pick.id),
    safety:{humanReviewRequired:true,automaticApproval:false,publish:false,x:false,betting:false,payments:false}
  };
  return{ok:true,blockers:[],proposal,evidenceHash:stableHash({fixtureId,market,selection,observedAt,historical,sporting,marketEvidence,currentTeamNews,committee,quantitative,marketComparison,marketSelectionReason})};
}

async function defaultDependencies(){
  const [{persistShadowPickRecord},{sendPendingReviewTelegram}]=await Promise.all([
    import('../operations/shadow-pick-ledger-exact.js'),
    import('../operations/private-review-telegram-sender.js')
  ]);
  return{persistShadowPickRecord,sendPendingReviewTelegram};
}

function pendingReviewFreshness(record={},env={},options={}){
  const publication=object(record.publication)||{};
  const nowMs=Date.parse(nowIso(options));
  if(!Number.isFinite(nowMs))return{ok:false,blockers:['CURRENT_TIME_REQUIRED']};
  const live=publication.live===true||text(publication.status).toLowerCase().includes('live');
  if(live){
    const observedMs=Date.parse(text(record.observedAt));
    const maxAgeSeconds=liveReviewMaxAgeSeconds(env);
    const ageMs=nowMs-observedMs;
    if(!Number.isFinite(observedMs))return{ok:false,blockers:['LIVE_OBSERVED_AT_REQUIRED']};
    if(ageMs<0||ageMs>maxAgeSeconds*1000)return{ok:false,blockers:['LIVE_PENDING_REVIEW_EXPIRED'],ageSeconds:Math.floor(ageMs/1000),maxAgeSeconds};
    return{ok:true,live:true,ageSeconds:Math.floor(ageMs/1000),maxAgeSeconds};
  }
  const kickoffMs=Date.parse(text(publication.kickoff));
  const remainingMs=kickoffMs-nowMs;
  if(!Number.isFinite(kickoffMs))return{ok:false,blockers:['KICKOFF_REQUIRED']};
  if(remainingMs<=0)return{ok:false,blockers:['PREMATCH_EVENT_ALREADY_STARTED']};
  if(remainingMs>MAX_PREMATCH_WINDOW_MS)return{ok:false,blockers:['PREMATCH_OUTSIDE_24H_WINDOW']};
  return{ok:true,live:false,remainingMs};
}

async function readLatestShadowRecord(env={}){
  if(!env?.LIVE_KV?.get)return null;
  const pointer=safeJson(await env.LIVE_KV.get(LATEST_SHADOW_POINTER_KEY));
  const key=text(pointer?.key);
  if(!key)return null;
  const record=safeJson(await env.LIVE_KV.get(key));
  return record?{key,record}:null;
}

// Telegram delivery is a transport attempt layered on top of an already-persisted
// SHADOW_PENDING_HUMAN_REVIEW record (see persistShadowPickRecord, called before this
// function ever runs). A failure here must never delete, downgrade, or hide that
// persisted state -- it only records a notificationStatus on the same record so the
// candidate remains visible and retryable. record.state is intentionally left untouched
// on every failure branch below.
// sendPendingReviewTelegram already captures Telegram's own httpStatus/errorCode/description
// (see private-telegram-pick-admin.js's sendPrivateTelegram) -- previously only the generic
// error code (e.g. "TELEGRAM_SEND_FAILED") reached this point and got persisted, so a real
// send failure (bad token, wrong chat, bot blocked) was indistinguishable from any other
// failure in both the readiness output and the persisted record. diagnostics carries that
// real detail through so it survives in the ledger for the next readiness check to read.
function notificationFailureDiagnostics(sent={}){
  return{code:text(sent?.error||'TELEGRAM_REVIEW_SEND_FAILED'),httpStatus:Number.isFinite(sent?.httpStatus)?sent.httpStatus:null,errorCode:Number.isFinite(sent?.errorCode)?sent.errorCode:null,description:text(sent?.detail).slice(0,200)||null};
}
async function markNotificationFailed({env={},record,key,options={},error,diagnostics=null}={}){
  if(!env?.LIVE_KV?.put)return;
  const at=nowIso(options),summary=diagnostics||notificationFailureDiagnostics({error});
  const updated={...record,telegram:{...(record.telegram||{}),notificationStatus:'NOTIFICATION_FAILED',lastNotificationError:summary.code,lastNotificationErrorDetail:summary,lastNotificationAttemptAt:at},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'PRIVATE_REVIEW_NOTIFICATION_FAILED',at,error:summary.code,httpStatus:summary.httpStatus,errorCode:summary.errorCode}]};
  try{await env.LIVE_KV.put(key,JSON.stringify(updated));}catch{}
}

// 2026-09-13 (explicit CEO order: "los picks live... no los apruebo yo, envíalos directamente
// al grupo premium"): live-direct-publication-policy.js's runDirectLivePublication() already
// auto-publishes any SHADOW_PENDING_HUMAN_REVIEW record with publication.live===true straight to
// premium (and free/X when it qualifies) once BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED is true --
// it reads the exact same shadow KV record this function persists. Without this check, a LIVE
// record would ALSO get the manual "please approve" Telegram ping below, duplicating (and
// contradicting) the auto-publication that already handles it. The record is still persisted
// (persistShadowPickRecord runs before this function, see handoffBestPickToPrivateReview) so
// runDirectLivePublication can find it -- only the manual-review notification is skipped.
function liveDirectPublicationHandlesDelivery(record={},env={}){
  const live=record?.publication?.live===true||String(record?.publication?.status||'').toLowerCase().includes('live');
  return live&&enabled(env.BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED);
}
async function deliverPendingRecord({env={},record,key,options={},loaded,safety,persisted=false,recovery=false}={}){
  if(record?.state!=='SHADOW_PENDING_HUMAN_REVIEW')return{ok:true,attempted:recovery,persisted,idempotent:true,skipped:'shadow_record_already_processed',recordId:record?.recordId||null,reviewRequested:false,notificationStatus:record?.telegram?.notificationStatus||null,recoveredPendingReview:recovery,safety};
  if(liveDirectPublicationHandlesDelivery(record,env))return{ok:true,attempted:false,persisted,skipped:'live_direct_publication_handles_delivery',recordId:record?.recordId||null,reviewRequested:false,recoveredPendingReview:recovery,safety};
  const freshness=pendingReviewFreshness(record,env,options);
  if(!freshness.ok)return{ok:true,attempted:false,persisted,skipped:'pending_review_not_fresh',recordId:record?.recordId||null,blockers:freshness.blockers,reviewRequested:false,recoveredPendingReview:recovery,safety};
  const storedReceipt={messageId:record?.telegram?.reviewMessageId??null,chatId:record?.telegram?.reviewChatId??null};
  if(record?.telegram?.reviewRequested===true&&hasTelegramReceipt(storedReceipt))return{ok:true,attempted:true,persisted,idempotent:true,recordId:record.recordId,reviewRequested:true,...storedReceipt,notificationStatus:'NOTIFICATION_RECEIPT_VERIFIED',recoveredPendingReview:recovery,safety};
  const sent=await loaded.sendPendingReviewTelegram(env,record,key);
  if(!sent?.ok){
    const diagnostics=notificationFailureDiagnostics(sent);
    await markNotificationFailed({env,record,key,options,error:diagnostics.code,diagnostics});
    return{ok:false,attempted:true,stage:'private_telegram_review',persisted,recordId:record.recordId,reviewRequested:false,error:diagnostics.code,errorDetail:diagnostics,blockers:sent?.blockers||[],notificationStatus:'NOTIFICATION_FAILED',recoveredPendingReview:recovery,safety};
  }
  const receipt={messageId:sent.messageId??null,chatId:sent.chatId??null};
  if(!hasTelegramReceipt(receipt)){
    // A duplicate-suppressed send with no receipt is genuinely ambiguous -- the original
    // attempt this is deduped against may have succeeded, so the ledger is left exactly as
    // it was rather than speculatively recorded as failed. Only a real, non-duplicate
    // failure to obtain a receipt is marked.
    if(sent.duplicate!==true)await markNotificationFailed({env,record,key,options,error:'PRIVATE_REVIEW_RECEIPT_REQUIRED'});
    return{ok:false,attempted:true,stage:'private_telegram_review',persisted,recordId:record.recordId,reviewRequested:false,error:'PRIVATE_REVIEW_RECEIPT_REQUIRED',duplicate:sent.duplicate===true,blockers:['TELEGRAM_MESSAGE_ID_REQUIRED','TELEGRAM_CHAT_ID_REQUIRED'],notificationStatus:sent.duplicate===true?(record?.telegram?.notificationStatus||null):'NOTIFICATION_FAILED',recoveredPendingReview:recovery,safety};
  }
  const at=nowIso(options),auditEvent=sent.duplicate===true?'PRIVATE_REVIEW_RECEIPT_RECONCILED':recovery?'PRIVATE_REVIEW_RETRIED_FROM_PENDING':'PRIVATE_REVIEW_REQUESTED';
  const updated={...record,telegram:{...(record.telegram||{}),sent:false,reviewRequested:true,reviewRequestedAt:record?.telegram?.reviewRequestedAt||at,reviewMessageId:receipt.messageId,reviewChatId:receipt.chatId,reviewId:sent.reviewId??record?.telegram?.reviewId??null,notificationStatus:'NOTIFICATION_RECEIPT_VERIFIED',lastNotificationError:null},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:auditEvent,at,messageId:receipt.messageId,chatId:receipt.chatId}]};
  if(env?.LIVE_KV?.put){
    await env.LIVE_KV.put(key,JSON.stringify(updated));
    await env.LIVE_KV.put(LATEST_SHADOW_POINTER_KEY,JSON.stringify({key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state}));
  }
  return{ok:true,attempted:true,persisted,idempotent:sent.duplicate===true,duplicate:sent.duplicate===true,recordId:updated.recordId,reviewRequested:true,...receipt,notificationStatus:'NOTIFICATION_RECEIPT_VERIFIED',recoveredPendingReview:recovery,safety};
}

async function reconcileLatestPendingReview({env={},options={},dependencies=null,safety={humanReviewRequired:true,automaticApproval:false,publicTelegram:false,x:false,betting:false,payments:false}}={} ){
  const latest=await readLatestShadowRecord(env);
  if(!latest)return{ok:true,attempted:false,skipped:'no_best_pick',reviewRequested:false,recoveredPendingReview:false,safety};
  if(latest.record?.state!=='SHADOW_PENDING_HUMAN_REVIEW')return{ok:true,attempted:false,skipped:'latest_shadow_record_not_pending',recordId:latest.record?.recordId||null,reviewRequested:false,recoveredPendingReview:false,safety};
  const freshness=pendingReviewFreshness(latest.record,env,options);
  if(!freshness.ok)return{ok:true,attempted:false,skipped:'pending_review_not_fresh',recordId:latest.record?.recordId||null,blockers:freshness.blockers,reviewRequested:false,recoveredPendingReview:false,safety};
  const loaded=dependencies||await defaultDependencies();
  return deliverPendingRecord({env,record:latest.record,key:latest.key,options,loaded,safety,persisted:false,recovery:true});
}

async function handoffBestPickToPrivateReview({env={},bestPick=null,options={},dependencies=null}={}){
  const safety={humanReviewRequired:true,automaticApproval:false,publicTelegram:false,x:false,betting:false,payments:false};
  if(!enabled(env.BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED))return{ok:true,attempted:false,skipped:'private_review_automation_disabled',safety};
  if(!bestPick)return reconcileLatestPendingReview({env,options,dependencies,safety});
  const built=proposalFromCanonicalPick(bestPick,{...options,env});
  if(!built.ok)return{ok:false,attempted:true,stage:'validation',blockers:built.blockers,persisted:false,reviewRequested:false,safety};
  const loaded=dependencies||await defaultDependencies();
  const persisted=await loaded.persistShadowPickRecord(env,{proposal:built.proposal,evidenceHash:built.evidenceHash,now:nowIso(options)});
  const duplicate=Array.isArray(persisted?.blockers)&&persisted.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
  if(!persisted?.persisted&&!duplicate)return{ok:false,attempted:true,stage:'shadow_ledger',blockers:persisted?.blockers||['SHADOW_PICK_PERSIST_FAILED'],persisted:false,reviewRequested:false,safety};
  return deliverPendingRecord({env,record:persisted.record,key:persisted.key,options,loaded,safety,persisted:!duplicate,recovery:false});
}

module.exports={proposalFromCanonicalPick,handoffBestPickToPrivateReview,reconcileLatestPendingReview,pendingReviewFreshness,readLatestShadowRecord,deliverPendingRecord,liveDirectPublicationHandlesDelivery,stableHash,probability,hasTelegramReceipt,LATEST_SHADOW_POINTER_KEY,DEFAULT_LIVE_PENDING_MAX_AGE_SECONDS,MIN_LIVE_REVIEW_ODDS,liveReviewMaxAgeSeconds,ANALYSIS_ONLY_DELIVERY_FAMILIES,QUANTITATIVE_CONSISTENCY_TOLERANCE};